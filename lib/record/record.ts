// spec 2026-11-24-arch-restructure I4, D6: one task record as its projections. Loaders (lib/node/tasks.ts, lib/io.ts)
// hand this out; pane, floor, tick, stagefile, the hooks and the CLI read its fields and never the event array.
// The array stays inside the closures below. Pure: no node built-ins, so the mod can import it.

import type { TaskEvent, TaskView } from './fold.ts'
import { foldRecord, isAuto, lastSession, parseEvents, wasBound } from './fold.ts'
import { hasPrOrSuccess, touched } from './delivery.ts'
import { sinceLastStart } from './progress.ts'
import { runTotals, runsOn, startedCount, startedSince, tokensOn } from './activity.ts'
import type { RunTotals } from './activity.ts'
import { computeStatus } from './status.ts'
import type { StatusInput, StatusResult } from './status.ts'

export interface TaskRecord {
  id: string
  // foldRecord's view of every line.
  view: TaskView
  // The last line did not parse (§8).
  brokenLast: boolean
  // Lines that parsed.
  lineCount: number
  // D57: made by the stage hooks for a project skill run.
  auto: boolean
  // D45: a session bound it at some point; without a `bound` line it is an unattended run.
  bound: boolean
  // The session of the last `started` line (the runner's), or null.
  lastSession: string | null
  // D57 letGo: pushed, opened a PR or ended.
  touched: boolean
  // tick's PR lookup: pushed, a PR, or a run that exited 0 (lib/record/delivery.ts).
  hasPrOrSuccess: boolean
  // D26, D31: the run stopped for a person after its last `started` line.
  stopped: boolean
  // Every `started` line.
  startedCount: number
  // §8.1: a `started` line at or after `at`.
  startedSince(at: number): boolean
  // D28: new runs that started on `day` (`YYYY-MM-DD`, UTC).
  runsOn(day: string): number
  // D28: tokens the runs that exited on `day` reported.
  tokensOn(day: string): number
  // F3 metrics: run time, tokens, PRs and the first verify result from `since` on.
  runTotals(since: number): RunTotals
  // SPEC §8.1: computeStatus with this record's lines.
  status(input: Omit<StatusInput, 'events'>): StatusResult
}

export function projectRecord(id: string, events: TaskEvent[], brokenLast = false): TaskRecord {
  return {
    id,
    view: foldRecord(id, events),
    brokenLast,
    lineCount: events.length,
    auto: isAuto(events),
    bound: wasBound(events),
    lastSession: lastSession(events),
    touched: touched(events),
    hasPrOrSuccess: hasPrOrSuccess(events),
    stopped: sinceLastStart(events).stopped,
    startedCount: startedCount(events),
    startedSince: (at) => startedSince(events, at),
    runsOn: (day) => runsOn(events, day),
    tokensOn: (day) => tokensOn(events, day),
    runTotals: (since) => runTotals(events, since),
    status: (input) => computeStatus({ ...input, events }),
  }
}

// A parsed events.jsonl before it is tied to a task id: what the mtime caches keep, since a cache entry knows its
// path and not its task.
export interface ParsedRecord {
  brokenLast: boolean
  lineCount: number
  forTask(id: string): TaskRecord
}

export function parseRecord(text: string): ParsedRecord {
  const { events, brokenLast } = parseEvents(text)
  return { brokenLast, lineCount: events.length, forTask: (id) => projectRecord(id, events, brokenLast) }
}

// A task with no readable record: no lines.
export function emptyRecord(id: string): TaskRecord {
  return projectRecord(id, [])
}
