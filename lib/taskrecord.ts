// Task record (D45): folds tasks/<task-id>/events.jsonl into what the hooks, the mod and the factory floor use.
// Pure: no node built-ins, so the mod can import it. Lines missing their fields are ignored.

import type { TaskEvent } from './status.ts'
import { emptyState, isStageId } from './types.ts'
import type { Rework, StageState } from './types.ts'

export interface TaskView {
  id: string
  title: string | null
  mode: 'interactive' | 'unattended'
  // The last `stage` line, or null when there is none.
  state: StageState | null
  // The holding session: the last `bound` session, unless that session unbound after it.
  holder: string | null
  specId: string | null
  // spec 2026-11-24-pane-workflow-docs D3: the worktree root the last `spec` line was written in; null on lines
  // from before it. foldRecord always sets it; optional only so views built by hand stay valid.
  repo?: string | null
  // D68: the last `artifact` line of each kind: a project skill's spec path and tasks folder.
  specPath: string | null
  tasksDir: string | null
  // D53: the last branch pushed and pull request opened, from `pushed`, `pr` or `ended` lines.
  branch: string | null
  pr: string | null
  ended: { reason: 'pr' | 'abandoned'; pr?: string } | null
  // `task-files` lines: `total` from the last line, `done` every finished name once. Null when there is none.
  taskFiles: { total: number; done: string[] } | null
  // `at` of the last line, 0 when there is none.
  updatedAt: number
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0

function reworkOf(v: unknown): Rework | null {
  const r = v as Rework | null
  if (!r || typeof r !== 'object' || (r.kind !== 'rework' && r.kind !== 'route') || !isStageId(r.from) || typeof r.round !== 'number') return null
  return { kind: r.kind, from: r.from, round: r.round, ...(typeof r.max === 'number' ? { max: r.max } : {}), ...(isText(r.route) ? { route: r.route } : {}) }
}

function roundsOf(v: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (v && typeof v === 'object') for (const [k, n] of Object.entries(v)) if (typeof n === 'number') out[k] = n
  return out
}

export function foldRecord(id: string, events: TaskEvent[]): TaskView {
  const view: TaskView = { id, title: null, mode: 'unattended', state: null, holder: null, specId: null, repo: null, specPath: null, tasksDir: null, branch: null, pr: null, ended: null, taskFiles: null, updatedAt: 0 }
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
          rework: reworkOf(e.rework),
          rounds: roundsOf(e.rounds),
          blocked: isText(e.blocked) ? e.blocked : null,
        }
        break
      case 'pushed':
        if (isText(e.branch)) view.branch = e.branch
        break
      case 'pr':
        if (isText(e.url)) view.pr = e.url
        break
      case 'spec':
        if (!isText(e.spec_id)) break
        view.specId = e.spec_id
        view.repo = isText(e.repo) ? e.repo : null
        break
      case 'artifact':
        if (!isText(e.path)) break
        if (e.kind === 'spec') view.specPath = e.path
        else if (e.kind === 'tasks') view.tasksDir = e.path
        break
      case 'task-files': {
        if (typeof e.total !== 'number') break
        const done = view.taskFiles?.done ?? []
        if (isText(e.done) && !done.includes(e.done)) done.push(e.done)
        view.taskFiles = { total: e.total, done }
        break
      }
      case 'ended':
        if (e.reason === 'pr' || e.reason === 'abandoned') view.ended = isText(e.pr) ? { reason: e.reason, pr: e.pr } : { reason: e.reason }
        if (isText(e.branch)) view.branch = e.branch
        if (isText(e.pr)) view.pr = e.pr
        break
    }
  }
  if (view.state && !view.state.project) view.state.project = project
  return view
}

// Open: no `ended` line. The open check does not look at time (결정10); only the cleanup flag does
// (`needsCleanup`, D71). Archiving removes the folder instead.
// D105: one task row for the factory floor and `bake tasks`. `listed` is false for what is not a task (no
// request and no `created` line), an ended task, and a merged one.
export function taskListRow(
  id: string,
  v: TaskView,
  statusFile: { status?: string } | null,
  req: { title?: unknown } | null,
): { status: string; title: string; listed: boolean } {
  const status = statusFile?.status ?? (v.mode === 'interactive' ? 'manual' : 'pending')
  const title = typeof req?.title === 'string' && req.title ? req.title : (v.title ?? id)
  const isTask = Boolean(req) || v.updatedAt > 0
  return { status, title, listed: isTask && isOpen(v) && status !== 'merged' }
}

export function isOpen(v: TaskView): boolean {
  return v.ended === null
}

// D71: 12 hours without a new line.
export const STALE_MS = 12 * 60 * 60_000

// D71: a left-behind task. Open, never pushed and no pull request, and its last line is older than
// `staleMs`. The stage is not looked at.
export function needsCleanup(v: TaskView, now: number, staleMs: number = STALE_MS): boolean {
  return isOpen(v) && v.branch === null && v.pr === null && now - v.updatedAt > staleMs
}

// The receiving session's state when it binds: the record's last stage, not waiting and not stopped (the
// question or the stop was in the session that handed over).
export function seedState(v: TaskView, sessionId: string, project: string, now: number): StageState {
  if (!v.state) return emptyState(sessionId, project, now)
  return { ...v.state, done: [...v.state.done], rounds: { ...(v.state.rounds ?? {}) }, session_id: sessionId, project, waiting: false, blocked: null, entered_at: null, updated_at: now }
}
