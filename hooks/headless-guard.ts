// headless.guard (PreToolUse, only in sessions run-task starts: BAKE_HEADLESS=1, BAKE_TASK_ID set).
// D26, D31: AskUserQuestion and tools outside headless.allowed_tools never run unattended. The guard writes
// an inbox item, appends `asked` (a /bake gate) or `needs_interactive` (the project skill asked, or a tool
// is outside the list) to the task's events, and stops the session (continue: false). After that event,
// every later tool call in the session is denied until the next `started`.

import { isEditableIn, isInside } from '../lib/node/paths.ts'
import { parseInput, readStdin } from '../lib/node/hookio.ts'
import type { HookInput } from '../lib/node/hookio.ts'
import { resolveProjectByKey, resolveProject } from '../lib/node/project.ts'
import { appendEvent, readEvents } from '../lib/node/tasks.ts'
import { createItem } from '../lib/node/inbox.ts'
import path from 'node:path'
import { BAKE_ROOT, bakeHome, homeWritable, taskDir } from '../lib/node/home.ts'
import { readJson } from '../lib/node/fsx.ts'
import { effectiveAllowed, explain, privilegedBake, protectedBranches } from '../lib/headless.ts'
import { layoutRoots } from '../lib/speclayout.ts'
import { unattendedKey } from '../lib/context.ts'
import { envFacts } from '../lib/node/probe.ts'
import { specRepo } from '../lib/node/specs.ts'
import { spawnSync } from 'node:child_process'
import type { TaskEvent } from '../lib/status.ts'
import { loadState } from '../lib/io.ts'
import { nodeReader } from '../lib/node/reader.ts'

function stop(reason: string): string {
  return JSON.stringify({
    continue: false,
    stopReason: reason,
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
  })
}

function stoppedSinceStart(events: TaskEvent[]): boolean {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    if (e.type === 'started') return false
    if (e.type === 'asked' || e.type === 'needs_interactive') return true
  }
  return false
}

// Unlike the other hooks, the guard fails closed: any error stops the session (D26, D31).
async function main(): Promise<void> {
  if (process.env.BAKE_HEADLESS !== '1') process.exit(0)
  let out: string | void
  try {
    const input = parseInput(readStdin())
    if (!input) out = stop('bake: unreadable hook input; stopping the unattended session')
    else if (!homeWritable()) out = stop(`bake: ${bakeHome()} is not writable; stopping the unattended session`)
    else out = await guard(input)
  } catch (e) {
    out = stop(`bake: headless.guard failed (${String((e as Error).message).slice(0, 200)}); stopping the unattended session`)
  }
  if (out) process.stdout.write(out)
  process.exit(0)
}

// File edits by an unattended run: only inside the task worktree, never its .git, never bake's own data
// or code (D10, D41). Paths are compared as real, case-insensitive paths.
// The runner's env is fixed before the worktree exists, so the first run reads worktree.json.
function taskWorktree(): string | undefined {
  if (process.env.BAKE_WORKTREE) return process.env.BAKE_WORKTREE
  const id = process.env.BAKE_TASK_ID
  const project = unattendedKey(envFacts())
  if (!id || !project) return undefined
  return readJson<{ path: string }>(path.join(taskDir(project, id), 'worktree.json'))?.path
}

function editProblem(tool: string, ti: Record<string, unknown>, cwd: string): string | null {
  if (!/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) return null
  const f = String(ti.file_path ?? ti.notebook_path ?? '')
  if (!f) return 'an edit without a path'
  const wtRoot = taskWorktree()
  if (wtRoot && isInside(f, `${wtRoot}/.claude`, cwd)) return 'edits Claude Code configuration (.claude/) in the worktree'
  // /bake writes its spec, task and research files to the folders the layout names (§4.7, spec 2026-11-12 D9).
  if (specRoots().some((r) => isInside(f, r, cwd))) return null
  if (isInside(f, bakeHome(), cwd) || isInside(f, BAKE_ROOT, cwd)) return 'writes into bake data or code'
  const wt = taskWorktree()
  if (wt && !isEditableIn(f, wt, cwd)) return 'edits outside the task worktree'
  return null
}

function specRoots(): string[] {
  const project = unattendedKey(envFacts())
  if (!project) return []
  const p = resolveProjectByKey(project)
  if (!p) return []
  // spec 2026-11-24-arch-restructure D5: the repo root by repoFor.
  return layoutRoots(p.adapter, { repo: specRepo(p) ?? p.cwd, homeSpecs: p.dirs.specs })
}

async function guard(input: HookInput): Promise<string | void> {
  const taskId = process.env.BAKE_TASK_ID
  // spec 2026-11-24-arch-restructure I2: BAKE_PROJECT is read by the probe.
  const projectKey = unattendedKey(envFacts())
  if (!taskId || !projectKey) return stop('bake: headless session without a task id; stopping')
  const p = resolveProjectByKey(projectKey) ?? resolveProject(input.cwd ?? process.cwd())
  const tool = String(input.tool_name ?? '')
  const ti = (input.tool_input ?? {}) as Record<string, unknown>
  const { events } = await readEvents(projectKey, taskId)
  if (stoppedSinceStart(events)) return stop('bake: this task is waiting for a person; no more tool calls in this session')

  const now = Date.now()
  if (tool === 'AskUserQuestion') {
    const questions = Array.isArray(ti.questions)
      ? (ti.questions as { question?: string; header?: string; multiSelect?: boolean; options?: { label?: string }[] }[]).map((q) => ({
          question: String(q.question ?? ''),
          header: q.header,
          multiSelect: q.multiSelect,
          options: (q.options ?? []).map((o) => String(o.label ?? '')),
        }))
      : []
    const title = questions[0]?.question || 'A question is waiting'
    if (!p.adapter.skill) {
      // /bake gate: answered through `bake answer`, then the same session resumes.
      const session = input.session_id ?? null
      const stage = session ? ((await loadState<{ stage: string | null }>(nodeReader, path.join(p.dirs.state, `${session}.json`)))?.stage ?? null) : null
      const item = createItem(projectKey, { kind: 'gate', task_id: taskId, title, body: questions.map((q) => `${q.question}\n  - ${q.options.join('\n  - ')}`).join('\n\n'), questions, gate: { stage, session_id: session }, created_by: 'headless.guard' })
      appendEvent(projectKey, taskId, { type: 'asked', at: now, item_id: item?.id ?? `gate-${now}` })
      return stop('bake: gate question sent to the inbox; the session ends here and resumes with the answer')
    }
    // The project's own skill asked: hand the task over to an interactive session.
    const item = createItem(projectKey, { kind: 'interactive', task_id: taskId, title: `${p.adapter.skill} asked: ${title}`, body: `Continue with: bake open ${taskId}`, questions, created_by: 'headless.guard' })
    appendEvent(projectKey, taskId, { type: 'needs_interactive', at: now, item_id: item?.id ?? `interactive-${now}`, tool })
    return stop(`bake: ${p.adapter.skill} needs a person; handed over as an interactive task`)
  }

  // `bake ask` and `bake handoff` write bake data and push, and `bake spec evidence <spec>` reads review records,
  // which the sandbox forbids; the guard runs them
  // here, outside it, from an argv array (no shell). The tool call itself does not run (D41).
  if (tool === 'Bash') {
    const priv = privilegedBake(String(ti.command ?? ''))
    if (priv) {
      // Well under the hook's own 900 s limit, so a slow push never leaves the hook cut off midway.
      const argv = priv.sub === 'spec-evidence' ? ['spec', 'evidence', ...priv.args] : [priv.sub, ...priv.args]
      const r = spawnSync(process.execPath, [path.join(BAKE_ROOT, 'bin', 'bake.ts'), ...argv], { cwd: input.cwd ?? process.cwd(), encoding: 'utf8', env: process.env, timeout: 12 * 60_000 })
      const said = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().slice(0, 1500)
      if (priv.sub === 'ask') {
        // Only a question that reached the inbox ends the session; a malformed one is the model's to fix.
        if (r.status !== 0) return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `bake ask failed: ${said}` } })
        return stop(`bake ask: ${said || 'question sent'}. The session ends here; the answer resumes it.`)
      }
      const name = priv.sub === 'spec-evidence' ? 'bake spec evidence' : 'bake handoff'
      return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `${name} ran outside the sandbox (exit ${r.status}): ${said}` } })
    }
    if (/(^|[\s;&|(])bake\s+(ask|handoff)\b/.test(String(ti.command ?? ''))) return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'Run bake ask or bake handoff alone, with plain quotes (no $, backticks or pipes).' } })
  }

  const allowed = effectiveAllowed(p.adapter.headless?.allowed_tools)
  const cwd = input.cwd ?? process.cwd()
  const wt = taskWorktree()
  const problem = editProblem(tool, ti, cwd)
  const verdict = problem
    ? { ok: false, reason: problem }
    : explain(allowed, tool, ti, { protected: protectedBranches(p.adapter.git), worktree: wt, inside: (x: string) => !wt || isInside(x, wt, cwd) })
  if (!verdict.ok) {
    const what = (tool === 'Bash' ? `Bash: ${String(ti.command ?? '').slice(0, 120)}` : tool) + ` (${verdict.reason})`
    const item = createItem(projectKey, { kind: 'interactive', task_id: taskId, title: `needs a tool outside headless.allowed_tools: ${what}`, body: `Continue with: bake open ${taskId}`, created_by: 'headless.guard' })
    appendEvent(projectKey, taskId, { type: 'needs_interactive', at: now, item_id: item?.id ?? `interactive-${now}`, tool })
    return stop(`bake: ${what} is not allowed unattended (D31); handed over as an interactive task`)
  }
}

await main()
