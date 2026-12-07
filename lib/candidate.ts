// Correction candidates (D55): the lines hook candidate.record writes and retro triages. Pure.

import type { GateRecord } from './gates.ts'
import { sanitize } from './mask.ts'
import type { Verdict } from './review.ts'
import type { Correction, CorrectionStatus, StageId, StageState } from './types.ts'

export type CandidateSource = 'gate' | 'rework' | 'review' | 'interrupt' | 'prompt' | 'verify' | 'revert'

// Where the event happened: from the session's state file (read only) and BAKE_TASK_ID.
export interface CandidateContext {
  session_id: string
  task_id: string | null
  stage: StageId | null
  uncertain: boolean
}

// What a source check produces. The hook fills the context fields it did not set;
// appendCandidates adds id, at and project.
export interface CandidateDraft extends Partial<CandidateContext> {
  source: CandidateSource
  // prompt only: the name of the pattern that matched.
  signal?: string
  key: string
  summary: string
  text: string
  // review only: the reviewer's agent_id.
  run_id?: string
  refs: string[]
}

export interface Candidate extends CandidateContext {
  id: string
  at: string
  project: string
  source: CandidateSource
  signal?: string
  key: string
  summary: string
  text: string
  run_id?: string
  refs: string[]
}

export interface TriageLine {
  at: string
  candidate_id: string
  outcome: 'noted' | 'dropped'
  correction_id?: string
}

export const TEXT_MAX = 200
export const SUMMARY_MAX = 120

// Words that mark the person correcting or turning the agent. The first match names the signal.
// "아니" and "no" count only at the start: "에러가 아니라 경고야" is not a correction.
export const PROMPT_SIGNALS: readonly { name: string; re: RegExp }[] = [
  { name: '그게 아니', re: /그게\s*아니/ },
  { name: '아니', re: /^\s*아니/ },
  { name: '말고', re: /말고/ },
  { name: '하지 마', re: /하지\s*마/ },
  { name: '잘못', re: /잘못/ },
  { name: '틀렸', re: /틀[렸린]/ },
  { name: '다시 해', re: /다시\s*해/ },
  { name: '되돌려', re: /되돌려/ },
  { name: '멈춰', re: /멈춰/ },
  { name: '그만', re: /그만(?!큼)/ },
  { name: 'no', re: /^\s*no\b/i },
  { name: "don't", re: /\bdon['’]?t\b/i },
  { name: 'do not', re: /\bdo\s+not\b/i },
  { name: 'stop', re: /\bstop\b/i },
  { name: 'wrong', re: /\bwrong\b/i },
  { name: 'instead', re: /\binstead\b/i },
  { name: 'revert', re: /\brevert\b/i },
  { name: 'undo', re: /\bundo\b/i },
  { name: 'not what i', re: /\bnot\s+what\s+i\b/i },
]

export function promptSignal(text: string): string | null {
  return PROMPT_SIGNALS.find((p) => p.re.test(text))?.name ?? null
}

// D118: text Claude Code puts in the prompt itself: background task results, system notices, other sessions' messages.
const INJECTED_PREFIXES = ['<task-notification', '<system-reminder', '<cross-session-message', '[SYSTEM NOTIFICATION', 'Another Claude session sent a message:']

function injected(text: string): boolean {
  return INJECTED_PREFIXES.some((p) => text.startsWith(p))
}

// Prompts that are not the person's own words: bake commands, answers bake passes back, headless runs (결정5, 결정6),
// and text Claude Code injects (D118).
export function skipPrompt(text: string, headless: boolean): boolean {
  if (headless) return true
  const t = text.trimStart()
  return t.startsWith('/bake') || t.startsWith('Answer to your question') || injected(t)
}

// D118: a session nobody types into. bake's own unattended runs, and SDK entrypoints such as `claude -p`
// (`CLAUDE_CODE_ENTRYPOINT=sdk-cli`; an interactive terminal session is `cli`).
export function unattendedSession(env: Record<string, string | undefined>): boolean {
  return env.BAKE_HEADLESS === '1' || (env.CLAUDE_CODE_ENTRYPOINT ?? '').startsWith('sdk-')
}

// D123: the exit code of a failed `bake verify` call, from its output line; null when it passed or is not one.
export function verifyFailure(command: string, output: string): number | null {
  if (!/(^|[\s/;&|])bake\s+verify(\s|$)/.test(command)) return null
  const m = /verify: exit (\d+), \d+ test\(s\) ran at /.exec(output)
  return m && Number(m[1]) !== 0 ? Number(m[1]) : null
}

// D123: a `git revert` that makes a revert, not one that only steers a revert in progress.
export function revertCommand(command: string): boolean {
  if (!/(^|[\s;&|(])git\s+revert(\s|$)/.test(command)) return false
  return !/\bgit\s+revert\s+--(abort|quit|continue|skip)\b/.test(command)
}

// D123: with the adapter's `candidates.prompt_signals` off, retro does not show `prompt` candidates.
export function shownSources(c: Candidate[], promptSignals: boolean): Candidate[] {
  return promptSignals ? c : c.filter((x) => x.source !== 'prompt')
}

function promptText(content: unknown): string | null {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return null
  if (content.some((c) => c?.type === 'tool_result')) return null
  const parts = content.filter((c) => c?.type === 'text' && typeof c.text === 'string').map((c) => c.text as string)
  return parts.length ? parts.join('\n') : null
}

// D118: the newest prompt a person typed in the main session, from transcript JSONL text. Lines with `origin` count
// only when `origin.kind` is `human`; older lines without it count when they are not meta and not injected text.
export function lastHumanPrompt(jsonl: string): string | null {
  const lines = jsonl.split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    let e: { type?: string; isMeta?: boolean; isSidechain?: boolean; origin?: { kind?: string }; message?: { content?: unknown } }
    try {
      e = JSON.parse(lines[i])
    } catch {
      continue
    }
    if (e?.type !== 'user' || e.isSidechain || e.isMeta) continue
    if (e.origin && e.origin.kind !== 'human') continue
    const text = promptText(e.message?.content)
    if (text === null || !text.trim()) continue
    if (!e.origin && injected(text.trimStart())) continue
    return text
  }
  return null
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// sanitize -> HOME as ~ -> one space -> at most `max` characters (결정9).
export function shortText(text: string, home: string | null, max = TEXT_MAX): string {
  let out = sanitize(text).text
  const h = home ? home.replace(/\/+$/, '') : ''
  if (h) out = out.replace(new RegExp(`${escapeRe(h)}(?=/|$|[^\\w.-])`, 'g'), '~')
  out = out.replace(/\s+/g, ' ').trim()
  const chars = [...out]
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : out
}

// The facts each summary sentence needs (결정16).
export type CandidateFacts =
  | { source: 'gate'; stage: StageId | null; recommended: string; answer: string }
  | { source: 'rework'; from: string; to: string; round: number; prompt?: string | null }
  | { source: 'review'; verdict: string; evidence: string | null }
  | { source: 'interrupt'; stage: StageId | null; tool: string }
  | { source: 'prompt'; stage: StageId | null; signal: string }
  | { source: 'verify'; stage: StageId | null; code: number }
  | { source: 'revert'; stage: StageId | null }

const RECOMMENDED_MARK = /\s*\((?:recommended|추천)\)\s*/gi

// One sentence a person reads to know what went wrong, masked and shortened like `text`.
export function describeCandidate(f: CandidateFacts, home: string | null = null): string {
  let s: string
  if (f.source === 'gate') {
    const rec = f.recommended.replace(RECOMMENDED_MARK, ' ').trim()
    s = `${f.stage ? `${f.stage} ` : ''}gate에서 추천 "${rec}" 대신 "${f.answer}"을 골랐다`
  } else if (f.source === 'rework') {
    s = `${f.from}에서 ${f.to}로 되돌아갔다(${f.round}회째)${f.prompt ? `. 직전 요청: "${f.prompt}"` : ''}`
  } else if (f.source === 'review') {
    s = `reviewer가 결과를 받아들이지 않았다(${f.verdict}${f.evidence ? `, 수용 근거 ${f.evidence}` : ''})`
  } else if (f.source === 'interrupt') {
    s = `사람이 ${f.stage ? `${f.stage}에서 ` : ''}${f.tool} 실행을 멈췄다`
  } else if (f.source === 'verify') {
    s = `${f.stage ? `${f.stage}에서 ` : ''}bake verify가 실패했다(exit ${f.code})`
  } else if (f.source === 'revert') {
    s = `${f.stage ? `${f.stage}에서 ` : ''}commit을 git revert로 되돌렸다`
  } else {
    s = `사람이 ${f.stage ? `${f.stage}에서 ` : ''}방향을 바꿨다("${f.signal}")`
  }
  return shortText(s, home, SUMMARY_MAX)
}

// 결정8: questions with a recommendation whose answer differs from it, typed answers included.
export function gateCandidates(records: GateRecord[], toolUseId: string): CandidateDraft[] {
  const out: CandidateDraft[] = []
  records.forEach((r, i) => {
    if (r.recommended === null || r.answer === null || r.answer === r.recommended) return
    out.push({
      source: 'gate',
      key: `gate:${toolUseId}:${i + 1}`,
      summary: describeCandidate({ source: 'gate', stage: r.stage, recommended: r.recommended, answer: r.answer }),
      text: shortText(`Q: ${r.question} / recommended: ${r.recommended} / answer: ${r.answer}`, null),
      refs: [],
      session_id: r.session_id,
      stage: r.stage,
    })
  })
  return out
}

// 결정4: one candidate per round in `rounds` not written yet (`seen` holds the keys already in the log).
// D118: `prompt` is the person's last prompt before the turn ended, so retro can tell a rework from a new request.
export function reworkCandidates(state: StageState, sessionId: string, taskId: string | null, seen: Set<string>, prompt: string | null = null, home: string | null = null): CandidateDraft[] {
  const out: CandidateDraft[] = []
  for (const [move, count] of Object.entries(state.rounds ?? {})) {
    const [from, to] = move.split('>')
    if (!from || !to) continue
    for (let n = 1; n <= count; n++) {
      const key = `rework:${sessionId}:${taskId ?? '-'}:${move}:${n}`
      if (seen.has(key)) continue
      const cur = state.rework
      const max = cur?.kind === 'rework' && cur.from === from && cur.round === n ? cur.max : undefined
      out.push({
        source: 'rework',
        key,
        summary: describeCandidate({ source: 'rework', from, to, round: n, prompt }, home),
        text: shortText(`rework ${from} -> ${to}, round ${n}${max ? ` of ${max}` : ''}${prompt ? ` / prompt: ${prompt}` : ''}`, home),
        refs: [],
        session_id: sessionId,
        task_id: taskId,
        stage: state.stage,
        uncertain: state.uncertain,
      })
    }
  }
  return out
}

// 결정7: any verdict that is not ready is the reviewer not accepting the result.
export function reviewCandidate(verdict: Verdict, agentId: string): CandidateDraft | null {
  if (verdict.ready || !agentId) return null
  const evidence = verdict.lines.find((l) => l.startsWith('수용 근거: '))?.slice('수용 근거: '.length) ?? null
  return {
    source: 'review',
    key: `review:${agentId}`,
    summary: describeCandidate({ source: 'review', verdict: verdict.verdict, evidence }),
    text: shortText(verdict.lines.join('; '), null),
    run_id: agentId,
    refs: [],
  }
}

// Candidates without a triage line, first line per key only, newest first.
export function openCandidates(c: Candidate[], t: TriageLine[]): Candidate[] {
  const closed = new Set(t.map((l) => l.candidate_id))
  const keys = new Set<string>()
  const out: { c: Candidate; i: number }[] = []
  c.forEach((x, i) => {
    if (keys.has(x.key)) return
    keys.add(x.key)
    if (!closed.has(x.id)) out.push({ c: x, i })
  })
  return out.sort((a, b) => b.c.at.localeCompare(a.c.at) || b.i - a.i).map((x) => x.c)
}

export interface ChainLink {
  candidate_id: string
  summary: string
  noted_at: string
  correction_id: string
  correction_status: CorrectionStatus | 'missing'
  promoted_to?: string
}

// 결정17: problem -> correction -> promotion for the latest noted candidates. Reads corrections only.
export function improvementChain(c: Candidate[], t: TriageLine[], corrections: Correction[], limit = 10): ChainLink[] {
  const byId = new Map(c.map((x) => [x.id, x]))
  const corr = new Map(corrections.map((x) => [x.id, x]))
  const seen = new Set<string>()
  const out: ChainLink[] = []
  const noted = t
    .map((l, i) => ({ l, i }))
    .filter((x) => x.l.outcome === 'noted' && x.l.correction_id)
    .sort((a, b) => b.l.at.localeCompare(a.l.at) || b.i - a.i)
  for (const { l } of noted) {
    if (out.length >= limit) break
    const cand = byId.get(l.candidate_id)
    if (!cand || seen.has(l.candidate_id)) continue
    seen.add(l.candidate_id)
    const k = corr.get(l.correction_id!)
    out.push({
      candidate_id: l.candidate_id,
      summary: cand.summary,
      noted_at: l.at,
      correction_id: l.correction_id!,
      correction_status: k ? k.status : 'missing',
      ...(k?.promoted_to ? { promoted_to: k.promoted_to } : {}),
    })
  }
  return out
}
