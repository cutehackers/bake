// spec 2026-11-24-arch-restructure D6: how far an unattended run got since its last `started` line. computeStatus
// and headless.guard read the same answer. The result holds single lines and ids, never the event array (I4).
// Pure: no node built-ins, so the mod can import it.

import type { TaskEvent, TaskView } from './fold.ts'
import { emptyState } from '../types.ts'
import type { StageId, StageState } from '../types.ts'

type Started = Extract<TaskEvent, { type: 'started' }>
type Exited = Extract<TaskEvent, { type: 'exited' }>
type Asked = Extract<TaskEvent, { type: 'asked' }>
type NeedsInteractive = Extract<TaskEvent, { type: 'needs_interactive' }>

export interface RunSinceStart {
  // The last `started` line, or null when the run never started.
  started: Started | null
  // The first `needs_interactive` line after it.
  interactive: NeedsInteractive | null
  // The last `asked` line after it.
  asked: Asked | null
  // The first `exited` line after it.
  exited: Exited | null
  // D26, D31: the run stopped for a person (`asked` or `needs_interactive`) and has not started again.
  stopped: boolean
}

// The lines after the last `started`. With no `started` line every line is read, so a question written before
// any start still counts as stopped; computeStatus only looks at the result when `started` is set.
export function sinceLastStart(events: TaskEvent[]): RunSinceStart {
  const i = events.findLastIndex((e) => e?.type === 'started')
  const started = i >= 0 ? (events[i] as Started) : null
  let interactive: NeedsInteractive | null = null
  let asked: Asked | null = null
  let exited: Exited | null = null
  for (const e of events.slice(i + 1)) {
    if (e?.type === 'needs_interactive' && interactive === null) interactive = e
    else if (e?.type === 'asked') asked = e
    else if (e?.type === 'exited' && exited === null) exited = e
  }
  return { started, interactive, asked, exited, stopped: interactive !== null || asked !== null }
}

// spec 2026-11-24-arch-restructure D8: the stage and whether it is a guess (the hooks were not sure). Each output
// draws the guess its own way: `bake task list` as `implement?`, the pane as `Implementation ?`.
export interface StageFact {
  stage: StageId | null
  uncertain: boolean
}

export function stageFact(state: StageState | null): StageFact {
  const stage = state?.stage ?? null
  return { stage, uncertain: stage !== null && state?.uncertain === true }
}

// The floor's stage for a record with no `stage` line: the state file of `session`, the session that last started
// the task. `stateFile` is that file as read (null when there is none). A record with a `stage` line keeps its own.
export function restoredStage(
  view: TaskView,
  session: string | null,
  stateFile: Record<string, any> | null,
  project: string,
): { stage: string | null; waiting: boolean; view: TaskView } {
  if (view.state) return { stage: view.state.stage, waiting: view.state.waiting, view }
  const ss = stateFile
  const stage = (ss?.stage ?? null) as string | null
  const waiting = ss?.waiting === true
  if (!session || typeof ss?.stage !== 'string') return { stage, waiting, view }
  const state: StageState = {
    ...emptyState(session, project, 0),
    stage: ss.stage as StageId,
    route: typeof ss.route === 'string' ? ss.route : null,
    done: Array.isArray(ss.done) ? ss.done : [],
    waiting,
    uncertain: ss.uncertain === true,
    blocked: typeof ss.blocked === 'string' && ss.blocked ? ss.blocked : null,
  }
  return { stage, waiting, view: { ...view, state } }
}

// A run already resumed with this answer (`started.answer_id`).
export function answerUsed(events: TaskEvent[], itemId: string): boolean {
  return events.some((e) => e?.type === 'started' && Boolean(e.answer_id) && e.answer_id === itemId)
}
