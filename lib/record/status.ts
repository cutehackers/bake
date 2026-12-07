// Task status (SPEC §8.1). The table's row order is the rule: the first matching row decides.
// Pure: `bake tick` gathers the inputs and acts on the returned action.

import type { TaskEvent } from './fold.ts'
import { afterRetry, isAuto } from './fold.ts'
import { answerUsed, sinceLastStart } from './progress.ts'
import { startedSince } from './activity.ts'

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

// D126 (1): ask gh about a task's PR when the task pushed or opened one, or when an interactive task has been
// quiet for three days (a project skill run writes no pushed or pr line, and its PR may be merged already).
export function shouldAskPr(view: { mode: 'interactive' | 'unattended'; updatedAt: number }, hasPrOrSuccess: boolean, now: number): boolean {
  if (hasPrOrSuccess) return true
  return view.mode === 'interactive' && view.updatedAt > 0 && now - view.updatedAt > IDLE_MS
}

export function idleItemId(taskId: string, lastAt: number): string {
  return `idle-${taskId}-${new Date(lastAt).toISOString().slice(0, 10)}`
}

export function computeStatus(input: StatusInput): StatusResult {
  const { now } = input
  // Below the interactive rows, only the attempt after the last `retry` decides.
  const events = afterRetry(input.events)

  if (input.pr === 'merged') return { status: 'merged', action: { kind: 'archive' } }

  // D45: an interactive task belongs to a person's session. tick never launches, resumes or fails it;
  // it only archives it after the merge above or `ended abandoned`. Read before `retry` slicing.
  if (input.events.some((e) => e.type === 'created' && e.mode === 'interactive')) {
    if (input.events.some((e) => e.type === 'ended' && e.reason === 'abandoned')) return { status: 'manual', action: { kind: 'archive' } }
    // D57: no one ends an auto task by hand, so a closed (unmerged) PR closes it too.
    if (input.pr === 'closed' && isAuto(input.events)) return { status: 'manual', action: { kind: 'archive' } }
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
      // D126 (1): a closed PR of a quiet task needs no question (a merged one is archived above).
      if (input.pr === 'closed') return { status: 'manual', action: { kind: 'archive' } }
      const itemId = idleItemId(input.taskId, last)
      if (input.answers.has(itemId)) return { status: 'manual', action: input.answerChoices?.[itemId] === IDLE_FINISHED ? { kind: 'archive' } : { kind: 'none' } }
      return { status: 'manual', action: { kind: 'ensure-idle-item', item_id: itemId } }
    }
    return { status: 'manual', action: { kind: 'none' } }
  }

  const sf = input.statusFile
  if (sf?.status === 'launching') {
    const launchedAt = sf.launched_at ?? 0
    if (!startedSince(events, launchedAt)) {
      const attempts = sf.launch_attempts ?? 1
      if (now - launchedAt < LAUNCH_TIMEOUT_MS) return { status: 'launching', action: { kind: 'wait' } }
      if (attempts < 2) return { status: 'launching', action: { kind: 'relaunch', attempts: attempts + 1, reason: sf.reason ?? 'new', answer_id: sf.answer_id } }
      return { status: 'failed', action: { kind: 'fail-launch', reason: 'runner did not start twice (no started event within 2 minutes)' } }
    }
  }

  // A failed launch stays failed: the queue request alone must not relaunch it (§8).
  if (sf?.status === 'failed' && sf.launch_failed) {
    if (!startedSince(events, sf.launched_at ?? 0)) return { status: 'failed', action: { kind: 'none' } }
  }

  if (events.some((e) => e.type === 'opened')) return { status: 'manual', action: { kind: 'none' } }

  // The run since its last `started` line; with none, nothing below the queue row applies.
  const run = sinceLastStart(events)
  const started = run.started

  if (started && run.interactive) {
    return { status: 'interactive', action: { kind: 'ensure-interactive-item', item_id: run.interactive.item_id } }
  }

  if (started && run.asked) {
    const itemId = run.asked.item_id
    if (input.answers.has(itemId) && !answerUsed(events, itemId)) {
      return { status: 'resumable', action: { kind: 'resume', answer_id: itemId } }
    }
    return { status: 'waiting', action: { kind: 'wait' } }
  }

  if (started) {
    const exited = run.exited
    if (!exited) {
      if (input.lockHeld) {
        const minutes = (now - started.at) / 60_000
        if (minutes > input.taskMinutes) return { status: 'running', action: { kind: 'over-time', minutes: Math.floor(minutes) } }
        return { status: 'running', action: { kind: 'none' } }
      }
      if (started.reason === 'dead') {
        return { status: 'failed', action: { kind: 'fail', reason: 'task died twice (no exited event, lock free)' } }
      }
      return { status: 'dead', action: { kind: 'resume-dead' } }
    }
    if (exited.code === 0) {
      if (input.pr === 'open') return { status: 'done', action: { kind: 'await-merge' } }
      return { status: 'failed', action: { kind: 'fail', reason: 'exited 0 without an open pull request' } }
    }
    return { status: 'failed', action: { kind: 'fail', reason: `exited with code ${exited.code}` } }
  }

  if (input.queued) return { status: 'pending', action: { kind: 'launch' } }
  return { status: 'failed', action: { kind: 'fail', reason: 'no queue request and no events' } }
}
