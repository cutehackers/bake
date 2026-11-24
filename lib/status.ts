// Task status (SPEC §8.1). The table's row order is the rule: the first matching row decides.
// Pure: `bake tick` gathers the inputs and acts on the returned action.

import type { Rework, StageId } from './types.ts'

export type TaskStatus =
  | 'merged'
  | 'launching'
  | 'manual'
  | 'interactive'
  | 'resumable'
  | 'waiting'
  | 'running'
  | 'dead'
  | 'done'
  | 'failed'
  | 'pending'

export type TaskEvent =
  | { type: 'started'; at: number; session_id: string; answer_id?: string; reason?: 'new' | 'answer' | 'dead' }
  | { type: 'exited'; at: number; code: number; tokens?: number }
  | { type: 'asked'; at: number; item_id: string }
  | { type: 'needs_interactive'; at: number; item_id: string; tool?: string }
  | { type: 'opened'; at: number }
  | { type: 'pushed'; at: number; branch: string }
  | { type: 'pr'; at: number; url: string }
  | { type: 'blocked'; at: number; item_id: string; reason: string }
  | { type: 'verify'; at: number; code: number; tests: number }
  | { type: 'note'; at: number; text: string }
  // `bake retry` (the person): everything before it no longer decides the status.
  | { type: 'retry'; at: number }
  // Task record lines (D45). `computeStatus` does not read them.
  | { type: 'created'; at: number; mode: 'interactive'; title: string; project: string; auto?: true }
  | { type: 'bound'; at: number; session_id: string }
  | { type: 'unbound'; at: number; session_id: string; reason: 'unbind' | 'reset' }
  | {
      type: 'stage'
      at: number
      session_id: string
      stage: StageId | null
      route: string | null
      done: StageId[]
      waiting: boolean
      uncertain: boolean
      actor: string | null
      // D52; absent on lines written before it.
      rework?: Rework | null
      rounds?: Record<string, number>
      blocked?: string | null
    }
  // spec 2026-11-24-pane-workflow-docs D3: `repo` is the worktree root the line was written in; absent on old lines.
  | { type: 'spec'; at: number; spec_id: string; repo?: string }
  // D68: a project skill's spec file or tasks folder this task wrote (repo-relative path).
  | { type: 'artifact'; at: number; kind: 'spec' | 'tasks'; path: string }
  // `bake task files`: the task file count in the spec's tasks folder and, with `--done`, one finished file name.
  | { type: 'task-files'; at: number; total: number; done?: string }
  | { type: 'ended'; at: number; reason: 'pr' | 'abandoned'; branch?: string; pr?: string }

export interface StatusFile {
  status: TaskStatus
  launched_at?: number
  launch_attempts?: number
  // What the launch was for, so a 2-minute relaunch repeats it (an answer resume stays an answer resume).
  reason?: 'new' | 'answer' | 'dead'
  answer_id?: string
  // Set when a launch never produced `started` twice: the failure stays until the person acts (§8).
  launch_failed?: boolean
  updated_at?: number
}

export interface StatusInput {
  now: number
  statusFile: StatusFile | null
  events: TaskEvent[]
  // A non-blocking try of run.lock failed, so someone holds it.
  lockHeld: boolean
  // Item ids that have an answer file in answers/.
  answers: Set<string>
  pr: 'open' | 'merged' | 'closed' | 'none'
  // D106: the task's id, for the idle question's item id, and the chosen label of each answered item.
  taskId?: string
  answerChoices?: Record<string, string>
  // queue/<task-id>.json exists.
  queued: boolean
  taskMinutes: number
}

export type TaskAction =
  | { kind: 'archive' }
  | { kind: 'wait' }
  | { kind: 'relaunch'; attempts: number; reason: 'new' | 'answer' | 'dead'; answer_id?: string }
  | { kind: 'fail'; reason: string }
  | { kind: 'fail-launch'; reason: string }
  | { kind: 'none' }
  | { kind: 'ensure-interactive-item'; item_id: string }
  | { kind: 'ensure-idle-item'; item_id: string }
  | { kind: 'resume'; answer_id: string }
  | { kind: 'over-time'; minutes: number }
  | { kind: 'resume-dead' }
  | { kind: 'await-merge' }
  | { kind: 'launch' }

export interface StatusResult {
  status: TaskStatus
  action: TaskAction
}

export const LAUNCH_TIMEOUT_MS = 2 * 60_000

// D106: an open interactive task this long without a line is asked about.
export const IDLE_MS = 3 * 24 * 60 * 60_000
export const IDLE_FINISHED = 'Finished'
export const IDLE_KEEP = 'Keep open'

export function idleItemId(taskId: string, lastAt: number): string {
  return `idle-${taskId}-${new Date(lastAt).toISOString().slice(0, 10)}`
}

function lastIndex<T>(list: T[], pred: (x: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (pred(list[i])) return i
  return -1
}

export function computeStatus(input: StatusInput): StatusResult {
  const { now } = input
  const lr = lastIndex(input.events, (e) => e.type === 'retry')
  const events = lr >= 0 ? input.events.slice(lr + 1) : input.events

  if (input.pr === 'merged') return { status: 'merged', action: { kind: 'archive' } }

  // D45: an interactive task belongs to a person's session. tick never launches, resumes or fails it;
  // it only archives it after the merge above or `ended abandoned`. Read before `retry` slicing.
  if (input.events.some((e) => e.type === 'created' && e.mode === 'interactive')) {
    if (input.events.some((e) => e.type === 'ended' && e.reason === 'abandoned')) return { status: 'manual', action: { kind: 'archive' } }
    // D57: no one ends an auto task by hand, so a closed (unmerged) PR closes it too.
    if (input.pr === 'closed' && input.events.some((e) => e.type === 'created' && e.auto === true)) return { status: 'manual', action: { kind: 'archive' } }
    // D106 (1): ended for a PR that has no address and that gh does not know: no merge to wait for.
    const ended = input.events.findLast((e) => e.type === 'ended')
    if (ended?.type === 'ended') {
      const hasPr = Boolean(ended.pr) || input.events.some((e) => e.type === 'pr')
      if (ended.reason === 'pr' && !hasPr && input.pr === 'none') return { status: 'manual', action: { kind: 'archive' } }
      return { status: 'manual', action: { kind: 'none' } }
    }
    // D106 (2): three days without a line: ask the person once per quiet spell.
    const last = Math.max(0, ...input.events.map((e) => (typeof e.at === 'number' ? e.at : 0)))
    if (input.taskId && last > 0 && input.now - last > IDLE_MS) {
      const itemId = idleItemId(input.taskId, last)
      if (input.answers.has(itemId)) return { status: 'manual', action: input.answerChoices?.[itemId] === IDLE_FINISHED ? { kind: 'archive' } : { kind: 'none' } }
      return { status: 'manual', action: { kind: 'ensure-idle-item', item_id: itemId } }
    }
    return { status: 'manual', action: { kind: 'none' } }
  }

  const sf = input.statusFile
  if (sf?.status === 'launching') {
    const launchedAt = sf.launched_at ?? 0
    const startedAfter = events.some((e) => e.type === 'started' && e.at >= launchedAt)
    if (!startedAfter) {
      const attempts = sf.launch_attempts ?? 1
      if (now - launchedAt < LAUNCH_TIMEOUT_MS) return { status: 'launching', action: { kind: 'wait' } }
      if (attempts < 2) return { status: 'launching', action: { kind: 'relaunch', attempts: attempts + 1, reason: sf.reason ?? 'new', answer_id: sf.answer_id } }
      return { status: 'failed', action: { kind: 'fail-launch', reason: 'runner did not start twice (no started event within 2 minutes)' } }
    }
  }

  // A failed launch stays failed: the queue request alone must not relaunch it (§8).
  if (sf?.status === 'failed' && sf.launch_failed) {
    const startedAfter = events.some((e) => e.type === 'started' && e.at >= (sf.launched_at ?? 0))
    if (!startedAfter) return { status: 'failed', action: { kind: 'none' } }
  }

  if (events.some((e) => e.type === 'opened')) return { status: 'manual', action: { kind: 'none' } }

  const ls = lastIndex(events, (e) => e.type === 'started')
  const after = ls >= 0 ? events.slice(ls + 1) : []

  const interactive = after.find((e) => e.type === 'needs_interactive')
  if (interactive && interactive.type === 'needs_interactive') {
    return { status: 'interactive', action: { kind: 'ensure-interactive-item', item_id: interactive.item_id } }
  }

  const asked = [...after].reverse().find((e) => e.type === 'asked')
  if (asked && asked.type === 'asked') {
    const used = new Set(events.flatMap((e) => (e.type === 'started' && e.answer_id ? [e.answer_id] : [])))
    if (input.answers.has(asked.item_id) && !used.has(asked.item_id)) {
      return { status: 'resumable', action: { kind: 'resume', answer_id: asked.item_id } }
    }
    return { status: 'waiting', action: { kind: 'wait' } }
  }

  if (ls >= 0) {
    const exited = after.find((e) => e.type === 'exited')
    if (!exited) {
      if (input.lockHeld) {
        const started = events[ls]
        const minutes = (now - started.at) / 60_000
        if (minutes > input.taskMinutes) return { status: 'running', action: { kind: 'over-time', minutes: Math.floor(minutes) } }
        return { status: 'running', action: { kind: 'none' } }
      }
      const s = events[ls]
      if (s.type === 'started' && s.reason === 'dead') {
        return { status: 'failed', action: { kind: 'fail', reason: 'task died twice (no exited event, lock free)' } }
      }
      return { status: 'dead', action: { kind: 'resume-dead' } }
    }
    if (exited.type === 'exited' && exited.code === 0) {
      if (input.pr === 'open') return { status: 'done', action: { kind: 'await-merge' } }
      return { status: 'failed', action: { kind: 'fail', reason: 'exited 0 without an open pull request' } }
    }
    if (exited.type === 'exited') {
      return { status: 'failed', action: { kind: 'fail', reason: `exited with code ${exited.code}` } }
    }
  }

  if (input.queued) return { status: 'pending', action: { kind: 'launch' } }
  return { status: 'failed', action: { kind: 'fail', reason: 'no queue request and no events' } }
}

// Parses an events.jsonl text. Lines that do not parse are skipped; a broken last line is reported (§8).
export function parseEvents(text: string): { events: TaskEvent[]; brokenLast: boolean } {
  const lines = text.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  const events: TaskEvent[] = []
  let brokenLast = false
  lines.forEach((line, i) => {
    try {
      const v = JSON.parse(line) as TaskEvent
      if (v && typeof v === 'object' && typeof v.type === 'string') events.push(v)
      else if (i === lines.length - 1) brokenLast = true
    } catch {
      if (i === lines.length - 1) brokenLast = true
    }
  })
  return { events, brokenLast }
}
