// spec 2026-11-24-arch-restructure D6: run counts, tokens and "did the launch start" from a task's lines, for
// the launch limits (D28), tick and the metrics (F3). Each answer is a number or a flag, never the event array (I4).
// Pure: no node built-ins, so the mod can import it.

import type { TaskEvent } from './fold.ts'

// `YYYY-MM-DD` of a time in UTC, the day the limits count by.
const dayOf = (at: number): string => new Date(at).toISOString().slice(0, 10)

// §8.1: a `started` line at or after the launch time: the runner of this launch (or a later one) started.
export function startedSince(events: TaskEvent[], launchedAt: number): boolean {
  return events.some((e) => e?.type === 'started' && e.at >= launchedAt)
}

// Every `started` line: tick's suffix for one item per run.
export function startedCount(events: TaskEvent[]): number {
  return events.filter((e) => e?.type === 'started').length
}

// D28 daily limit: new runs that started on `day` (an answer resume or a dead-run resume is not a new run).
export function runsOn(events: TaskEvent[], day: string): number {
  return events.filter((e) => e?.type === 'started' && e.reason !== 'answer' && e.reason !== 'dead' && dayOf(e.at) === day).length
}

// D28 token cap: tokens the runs that exited on `day` reported.
export function tokensOn(events: TaskEvent[], day: string): number {
  let n = 0
  for (const e of events) if (e?.type === 'exited' && dayOf(e.at) === day) n += e.tokens ?? 0
  return n
}

export interface RunTotals {
  // Time from each `started` to the next `exited`.
  taskMs: number
  tokens: number
  // `pr` lines.
  prs: number
  // The first `verify` line passed (code 0 with tests), or null when there is none.
  firstVerifyPass: boolean | null
}

// F3 metrics: one task's totals from its lines at or after `since`.
export function runTotals(events: TaskEvent[], since: number): RunTotals {
  const t: RunTotals = { taskMs: 0, tokens: 0, prs: 0, firstVerifyPass: null }
  let open: number | null = null
  for (const e of events) {
    if (e.at < since) continue
    if (e.type === 'started') open = e.at
    if (e.type === 'exited') {
      if (open !== null) t.taskMs += e.at - open
      open = null
      t.tokens += e.tokens ?? 0
    }
    if (e.type === 'pr') t.prs += 1
    if (e.type === 'verify' && t.firstVerifyPass === null) t.firstVerifyPass = e.code === 0 && e.tests > 0
  }
  return t
}
