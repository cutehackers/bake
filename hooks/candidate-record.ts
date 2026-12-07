// candidate.record (UserPromptSubmit, PostToolUse(AskUserQuestion, Bash), PostToolUseFailure, PreToolUse(SubagentHandback),
// SubagentStop, Stop): correction candidates to candidates.jsonl (D55). It is the only writer of that file.
// It reads no other hook's record (gates.jsonl, reviews/, stage-log.jsonl); it judges the same event with the same
// pure functions. The session's state file is read only: for stage and task on every event, for rounds on Stop.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describeCandidate, gateCandidates, lastHumanPrompt, promptSignal, reviewCandidate, revertCommand, reworkCandidates, shortText, skipPrompt, unattendedSession, verifyFailure } from '../lib/candidate.ts'
import type { CandidateContext, CandidateDraft } from '../lib/candidate.ts'
import { gateRecords } from '../lib/gates.ts'
import { isReviewerAgent, parseVerdict } from '../lib/review.ts'
import { appendCandidates } from '../lib/node/candidates.ts'
import type { HookInput } from '../lib/node/hookio.ts'
import { runHook } from '../lib/node/hookio.ts'
import { resolveProject } from '../lib/node/project.ts'
import type { Project } from '../lib/node/project.ts'
import type { StateFile } from '../lib/node/stagefile.ts'
import { loadState } from '../lib/io.ts'
import { nodeReader } from '../lib/node/reader.ts'

function realpath(p: string): string {
  try {
    return fs.realpathSync(p)
  } catch {
    return p
  }
}

// The file a stopped call worked on, relative to the repository, when it is inside cwd.
function repoRef(p: Project, cwd: string, file: unknown): string[] {
  if (typeof file !== 'string' || !file) return []
  const inCwd = path.relative(cwd, path.resolve(cwd, file))
  if (!inCwd || inCwd.startsWith('..') || path.isAbsolute(inCwd)) return []
  const rel = path.relative(realpath(p.repoRoot ?? cwd), path.join(realpath(cwd), inCwd))
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? [rel] : []
}

// The transcript's last 1 MiB is enough for the prompt that started this turn.
const TRANSCRIPT_TAIL = 1 << 20

function lastPrompt(transcriptPath: string | undefined): string | null {
  if (!transcriptPath) return null
  try {
    const fd = fs.openSync(transcriptPath, 'r')
    try {
      const size = fs.fstatSync(fd).size
      const len = Math.min(size, TRANSCRIPT_TAIL)
      const buf = Buffer.alloc(len)
      fs.readSync(fd, buf, 0, len, size - len)
      return lastHumanPrompt(buf.toString('utf8'))
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return null
  }
}

function drafts(input: HookInput, p: Project, cwd: string, ctx: CandidateContext, state: StateFile | null, now: number, home: string): CandidateDraft[] {
  const ev = input.hook_event_name
  const sid = ctx.session_id
  if (ev === 'UserPromptSubmit') {
    const text = String(input.prompt ?? '')
    // D123: the keyword source is off unless the adapter turns it on.
    if (p.selected?.candidates?.prompt_signals !== true) return []
    if (skipPrompt(text, unattendedSession(process.env))) return []
    const signal = promptSignal(text)
    if (!signal) return []
    return [{ ...ctx, source: 'prompt', signal, key: `prompt:${sid}:${now}`, summary: describeCandidate({ source: 'prompt', stage: ctx.stage, signal }, home), text: shortText(text, home), refs: [] }]
  }
  if ((ev === 'PostToolUse' || ev === 'PostToolUseFailure') && input.tool_name === 'Bash' && input.tool_use_id) {
    const d = bashCandidate(input, ctx, home)
    if (d || ev === 'PostToolUse') return d ? [d] : []
  }
  if (ev === 'PostToolUse' && input.tool_name === 'AskUserQuestion') {
    // Same rule as the gate record in stage.detect: the main session's questions only.
    if (input.agent_id || !input.tool_use_id) return []
    const recs = gateRecords((input.tool_input ?? {}) as Parameters<typeof gateRecords>[0], { at: now, project: p.key, session_id: sid, stage: ctx.stage, waited_ms: 0 })
    return gateCandidates(recs, input.tool_use_id).map((d) => ({ ...ctx, ...d }))
  }
  if (ev === 'PostToolUseFailure') {
    if (input.is_interrupt !== true || !input.tool_use_id) return []
    const tool = String(input.tool_name ?? '')
    const ti = (input.tool_input ?? {}) as Record<string, unknown>
    const what = [ti.command, ti.file_path, ti.description].find((x) => typeof x === 'string' && x)
    return [{ ...ctx, source: 'interrupt', key: `interrupt:${input.tool_use_id}`, summary: describeCandidate({ source: 'interrupt', stage: ctx.stage, tool }, home), text: shortText(`${tool}: ${what ?? ''}`, home), refs: repoRef(p, cwd, ti.file_path) }]
  }
  const reviewMessage =
    ev === 'SubagentStop' ? input.last_assistant_message : ev === 'PreToolUse' && input.tool_name === 'SubagentHandback' ? (input.tool_input as { message?: string } | undefined)?.message : undefined
  if (reviewMessage !== undefined) {
    if (!isReviewerAgent(input.agent_type) || !input.agent_id) return []
    const verdict = parseVerdict(reviewMessage)
    const d = verdict ? reviewCandidate(verdict, input.agent_id) : null
    return d ? [{ ...ctx, ...d }] : []
  }
  if (ev === 'Stop') {
    // appendCandidates skips rounds already in the log.
    // D118: the person's last prompt goes with each new round. Read only when a round exists.
    if (!state || !Object.keys(state.rounds ?? {}).length) return []
    return reworkCandidates(state, sid, ctx.task_id, new Set(), lastPrompt(input.transcript_path), home)
  }
  return []
}

// D123: a failed `bake verify` or a `git revert` that went through, from the main session or a subagent.
function bashCandidate(input: HookInput, ctx: CandidateContext, home: string): CandidateDraft | null {
  const command = String((input.tool_input as { command?: unknown } | undefined)?.command ?? '')
  const resp = input.tool_response as { stdout?: unknown; stderr?: unknown } | undefined
  const output = input.hook_event_name === 'PostToolUseFailure' ? String(input.error ?? '') : `${String(resp?.stdout ?? '')}\n${String(resp?.stderr ?? '')}`
  const code = verifyFailure(command, output)
  if (code !== null) {
    return { ...ctx, source: 'verify', key: `verify:${input.tool_use_id}`, summary: describeCandidate({ source: 'verify', stage: ctx.stage, code }, home), text: shortText(`${command} / ${output.trim()}`, home), refs: [] }
  }
  if (input.hook_event_name === 'PostToolUse' && revertCommand(command)) {
    return { ...ctx, source: 'revert', key: `revert:${input.tool_use_id}`, summary: describeCandidate({ source: 'revert', stage: ctx.stage }, home), text: shortText(command, home), refs: [] }
  }
  return null
}

// Cheap checks before resolveProject, which starts git: most prompts and tool failures give no candidate.
function mayGiveCandidate(input: HookInput): boolean {
  const ev = input.hook_event_name
  if (ev === 'UserPromptSubmit') {
    const text = String(input.prompt ?? '')
    return !skipPrompt(text, unattendedSession(process.env)) && promptSignal(text) !== null
  }
  if (ev === 'PostToolUseFailure' || ev === 'PostToolUse') {
    if (input.tool_name === 'Bash') {
      const command = String((input.tool_input as { command?: unknown } | undefined)?.command ?? '')
      if (/bake\s+verify|git\s+revert/.test(command)) return true
    }
  }
  if (ev === 'PostToolUseFailure') return input.is_interrupt === true
  if (ev === 'PostToolUse') return input.tool_name === 'AskUserQuestion' && !input.agent_id
  if (ev === 'SubagentStop' || ev === 'PreToolUse') return isReviewerAgent(input.agent_type)
  return ev === 'Stop'
}

await runHook(async (input) => {
  if (!input.session_id || !mayGiveCandidate(input)) return
  const cwd = input.cwd ?? process.cwd()
  const p = resolveProject(cwd)
  // D123: a folder no adapter matches gets no candidates, and no $BAKE_HOME/<key>/ folder.
  if (!p.selected) return
  const state = await loadState<StateFile>(nodeReader, path.join(p.dirs.state, `${input.session_id}.json`))
  const ctx: CandidateContext = {
    session_id: input.session_id,
    task_id: state?.task_id || process.env.BAKE_TASK_ID || null,
    stage: state?.stage ?? null,
    uncertain: state?.uncertain === true,
  }
  const now = Date.now()
  const list = drafts(input, p, cwd, ctx, state, now, os.homedir())
  if (list.length) appendCandidates(p, list, now)
})
