// spec 2026-11-24-arch-restructure D7: "was it delivered" answers. The branch and PR themselves come from
// foldRecord (`TaskView.branch`, `TaskView.pr`, the `ended` line included, O3). The three questions below mean
// different things, so each has its own name. They read the lines they are given: a caller that asks about the
// attempt after a `retry` passes `afterRetry(events)`.
// Pure: no node built-ins, so the mod can import it.

import type { TaskEvent, TaskView } from './fold.ts'

const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0

// D57 letGo: someone pushed, opened a PR or ended the task. An auto task with none of these is abandoned
// when its session moves on.
export function touched(events: TaskEvent[]): boolean {
  return events.some((e) => e?.type === 'pushed' || e?.type === 'pr' || e?.type === 'ended')
}

// tick's PR lookup: a branch was pushed or a PR opened (on its own line or on the `ended` line, O3), or a run
// exited 0. Without one, gh is not asked.
export function hasPrOrSuccess(events: TaskEvent[]): boolean {
  return events.some(
    (e) =>
      e?.type === 'pushed' ||
      e?.type === 'pr' ||
      (e?.type === 'exited' && e.code === 0) ||
      (e?.type === 'ended' && (isText(e.branch) || isText(e.pr))),
  )
}

// D71: 12 hours without a new line.
export const STALE_MS = 12 * 60 * 60_000

// D71: a left-behind task. Open, never pushed and no pull request, and its last line is older than
// `staleMs`. The stage is not looked at.
export function needsCleanup(v: TaskView, now: number, staleMs: number = STALE_MS): boolean {
  return v.ended === null && v.branch === null && v.pr === null && now - v.updatedAt > staleMs
}
