// spec 2026-12-16-pane-activity D2: one task's stages as spans in time, from the `stage` lines and the lines that
// belong to a stage (verify, pushed, pr, blocked). The pane's Activity reads this, never the event array (I4).
// Pure: no node built-ins, so the mod can import it.

import { isStageId } from '../types.ts'
import type { StageId } from '../types.ts'
import type { TaskEvent } from './fold.ts'

// A line that belongs to the stage it came in: a check result, a push, a pull request, a stop.
export interface SpanNote {
  at: number
  kind: 'verify' | 'pushed' | 'pr' | 'blocked'
  // verify: the checks passed. Absent for the other kinds.
  ok?: boolean
  text: string
}

// One stay in one stage. A stage entered again after rework is a new span (`pass` counts them).
export interface StageSpan {
  stage: StageId
  start: number
  // When the next stage began or the task ended; null while it runs.
  end: number | null
  // Why the task ended in this span (an `ended` line), else null.
  endedAs: 'pr' | 'abandoned' | null
  // Time this span waited for the person, up to `end` (a wait still open is `waitSince`).
  waitedMs: number
  waitSince: number | null
  waiting: boolean
  // 1 for the first stay in this stage, 2 for the second, …
  pass: number
  // The stage the work came back from, when this span began as rework (D52).
  backFrom: StageId | null
  notes: SpanNote[]
}

export function buildTimeline(events: TaskEvent[]): StageSpan[] {
  const spans: StageSpan[] = []
  let cur: StageSpan | null = null
  const settle = (at: number): void => {
    if (cur && cur.waitSince !== null) cur.waitedMs += Math.max(0, at - cur.waitSince)
    if (cur) cur.waitSince = null
  }
  for (const e of events) {
    if (!e || typeof e !== 'object' || typeof e.at !== 'number') continue
    switch (e.type) {
      case 'stage': {
        if (!isStageId(e.stage)) break
        if (!cur || cur.stage !== e.stage) {
          if (cur) {
            settle(e.at)
            cur.end = e.at
            cur.waiting = false
          }
          const same = spans.filter((s) => s.stage === e.stage).length
          const back = e.rework && e.rework.kind === 'rework' && isStageId(e.rework.from) ? e.rework.from : null
          cur = { stage: e.stage, start: e.at, end: null, endedAs: null, waitedMs: 0, waitSince: null, waiting: false, pass: same + 1, backFrom: back, notes: [] }
          spans.push(cur)
        }
        if (e.waiting === true) {
          if (cur.waitSince === null) cur.waitSince = e.at
          cur.waiting = true
          if (typeof e.blocked === 'string' && e.blocked && cur.notes[cur.notes.length - 1]?.text !== e.blocked) cur.notes.push({ at: e.at, kind: 'blocked', text: e.blocked })
        } else {
          settle(e.at)
          cur.waiting = false
        }
        break
      }
      case 'verify': {
        if (!cur) break
        // Only a non-zero exit is a failure; a run with no tests is said so and not marked.
        const ok = e.code === 0
        cur.notes.push({ at: e.at, kind: 'verify', ok, text: !ok ? `Checks failed (exit ${e.code})` : e.tests > 0 ? `Checks passed · ${e.tests} tests` : 'Checks ran no tests' })
        break
      }
      case 'pushed':
        if (cur && typeof e.branch === 'string' && e.branch) cur.notes.push({ at: e.at, kind: 'pushed', text: `Pushed ${e.branch}` })
        break
      case 'pr':
        if (cur) cur.notes.push({ at: e.at, kind: 'pr', text: 'Pull request opened' })
        break
      case 'ended':
        if (cur) {
          settle(e.at)
          cur.end = e.at
          cur.endedAs = e.reason === 'abandoned' ? 'abandoned' : 'pr'
          cur.waiting = false
        }
        break
    }
  }
  return spans
}
