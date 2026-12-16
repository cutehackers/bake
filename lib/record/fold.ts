// Task record (D45): folds tasks/<task-id>/events.jsonl into what the hooks, the mod and the factory floor use.
// Pure: no node built-ins, so the mod can import it. Lines missing their fields are ignored.

import { emptyState, isStageId } from '../types.ts'
import type { Rework, StageId, StageState } from '../types.ts'
import { buildTimeline } from './timeline.ts'
import type { StageSpan } from './timeline.ts'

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
  specs?: { id: string; repo: string | null }[]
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
  // spec 2026-12-16-pane-activity D2: the stages as spans in time. Optional so views built by hand stay valid.
  timeline?: StageSpan[]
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
  const specs: { id: string; repo: string | null }[] = []
  const view: TaskView = { id, title: null, mode: 'unattended', state: null, holder: null, specId: null, repo: null, specs, specPath: null, tasksDir: null, branch: null, pr: null, ended: null, taskFiles: null, updatedAt: 0 }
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
        specs.push({ id: e.spec_id, repo: view.repo })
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
  view.timeline = buildTimeline(events)
  return view
}

// The lines after the last `retry` (`bake retry`, the person), or every line when there is none. A caller that
// asks about the current attempt only passes this window to the projections.
export function afterRetry(events: TaskEvent[]): TaskEvent[] {
  const i = events.findLastIndex((e) => e?.type === 'retry')
  return i >= 0 ? events.slice(i + 1) : events
}

// D57: the task was made by the stage hooks for a project skill run (`created.auto`).
export function isAuto(events: TaskEvent[]): boolean {
  return events.some((e) => e?.type === 'created' && e.auto === true)
}

// D45: a session bound the task at some point. A record with no `bound` line is an unattended run.
export function wasBound(events: TaskEvent[]): boolean {
  return events.some((e) => e?.type === 'bound')
}

// The session of the last `started` line (the runner's), or null. A line without a session id is skipped.
export function lastSession(events: TaskEvent[]): string | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    if (e?.type === 'started' && typeof e.session_id === 'string') return e.session_id
  }
  return null
}

// spec 2026-11-24-arch-restructure D8 (O4): a task's title, for the pane, the floor, `bake tasks` and `bake task
// list`. The first non-empty of: the spec title, the spec id, the record's title, the queue request's title, the id.
export interface TitleFacts {
  id: string
  // The first heading of the task's spec file, when it was read.
  specTitle?: string | null
  specId?: string | null
  // The `created` line's title (TaskView.title).
  recordTitle?: string | null
  // queue/<task-id>.json `title`, unchecked.
  requestTitle?: unknown
}

export function titleOf(f: TitleFacts): string {
  const request = typeof f.requestTitle === 'string' ? f.requestTitle : null
  return f.specTitle || f.specId || f.recordTitle || request || f.id
}

// Open: no `ended` line. The open check does not look at time (결정10); only the cleanup flag does
// (`needsCleanup`, D71). Archiving removes the folder instead.
// D105: one task row for the factory floor and `bake tasks`. `listed` is false for what is not a task (no
// request and no `created` line), an ended task, and a merged one. The title is titleOf's.
export function taskListRow(
  id: string,
  v: TaskView,
  statusFile: { status?: string } | null,
  req: { title?: unknown } | null,
  specTitle: string | null = null,
): { status: string; title: string; listed: boolean } {
  const status = statusFile?.status ?? (v.mode === 'interactive' ? 'manual' : 'pending')
  const title = titleOf({ id, specTitle, specId: v.specId, recordTitle: v.title, requestTitle: req?.title })
  const isTask = Boolean(req) || v.updatedAt > 0
  return { status, title, listed: isTask && isOpen(v) && status !== 'merged' }
}

export function isOpen(v: TaskView): boolean {
  return v.ended === null
}

// D71: the cleanup answer lives with the other delivery answers (spec 2026-11-24-arch-restructure D7).
export { STALE_MS, needsCleanup } from './delivery.ts'

// The receiving session's state when it binds: the record's last stage, not waiting and not stopped (the
// question or the stop was in the session that handed over).
export function seedState(v: TaskView, sessionId: string, project: string, now: number): StageState {
  if (!v.state) return emptyState(sessionId, project, now)
  return { ...v.state, done: [...v.state.done], rounds: { ...(v.state.rounds ?? {}) }, session_id: sessionId, project, waiting: false, blocked: null, entered_at: null, updated_at: now }
}
