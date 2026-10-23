// Task record (D45): folds tasks/<task-id>/events.jsonl into what the hooks, the mod and the factory floor use.
// Pure: no node built-ins, so the mod can import it. Lines missing their fields are ignored.

import type { TaskEvent } from './status.ts'
import { emptyState, isStageId } from './types.ts'
import type { StageState } from './types.ts'

export interface TaskView {
  id: string
  title: string | null
  mode: 'interactive' | 'unattended'
  // The last `stage` line, or null when there is none.
  state: StageState | null
  // The holding session: the last `bound` session, unless that session unbound after it.
  holder: string | null
  specId: string | null
  ended: { reason: 'pr' | 'abandoned'; pr?: string } | null
  // `at` of the last line, 0 when there is none.
  updatedAt: number
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0

export function foldRecord(id: string, events: TaskEvent[]): TaskView {
  const view: TaskView = { id, title: null, mode: 'unattended', state: null, holder: null, specId: null, ended: null, updatedAt: 0 }
  let project = ''
  for (const e of events) {
    if (!e || typeof e !== 'object') continue
    if (typeof e.at === 'number' && e.at > view.updatedAt) view.updatedAt = e.at
    switch (e.type) {
      case 'created':
        if (e.mode === 'interactive') view.mode = 'interactive'
        if (typeof e.title === 'string') view.title = e.title
        if (typeof e.project === 'string') project = e.project
        break
      case 'bound':
        if (isText(e.session_id)) view.holder = e.session_id
        break
      case 'unbound':
        if (isText(e.session_id) && e.session_id === view.holder) view.holder = null
        break
      case 'stage':
        if (!isText(e.session_id) || !(e.stage === null || isStageId(e.stage))) break
        view.state = {
          v: 1,
          session_id: e.session_id,
          project,
          stage: e.stage,
          route: typeof e.route === 'string' ? e.route : null,
          done: Array.isArray(e.done) ? e.done.filter(isStageId) : [],
          waiting: e.waiting === true,
          uncertain: e.uncertain === true,
          actor: typeof e.actor === 'string' ? e.actor : null,
          entered_at: null,
          updated_at: typeof e.at === 'number' ? e.at : 0,
        }
        break
      case 'spec':
        if (isText(e.spec_id)) view.specId = e.spec_id
        break
      case 'ended':
        if (e.reason === 'pr' || e.reason === 'abandoned') view.ended = isText(e.pr) ? { reason: e.reason, pr: e.pr } : { reason: e.reason }
        break
    }
  }
  if (view.state && !view.state.project) view.state.project = project
  return view
}

// Open: no `ended` line. Time is not looked at (결정10); archiving removes the folder instead.
export function isOpen(v: TaskView): boolean {
  return v.ended === null
}

// The receiving session's state when it binds: the record's last stage, not waiting (the question was asked
// in the session that handed over).
export function seedState(v: TaskView, sessionId: string, project: string, now: number): StageState {
  if (!v.state) return emptyState(sessionId, project, now)
  return { ...v.state, done: [...v.state.done], session_id: sessionId, project, waiting: false, entered_at: null, updated_at: now }
}
