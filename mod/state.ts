// spec 2026-11-24-arch-restructure I6, D11, D12, F3: everything the pane changes is one State value, and
// reduce(state, msg) gives the next State and the effects to run. reduce reads nothing and draws nothing: a read,
// a stat, a process or a UI call is an Effect value; mod's effects side runs it and sends its result back as a Msg.
//
// The order register.ts keeps (D16, D45, D57, D73): an own event first reads the adapters again, then detects the
// stage, then follows the own state file, the bound task's record, its Files, its spec title and the picked task,
// and draws once at the end. That order is a Pass: each effect carries `cont` (the pass and the step it belongs to),
// its result Msg echoes it, and reduce goes on from the next step. One pass runs at a time; a msg that starts a pass
// while another runs waits in `queue`, so passes apply in the order their msgs came. A result for a task the session
// no longer points at is dropped.
//
// D16: reduce asks for reads only on this session's own events (and on floor rounds while the floor is open, D27).
// It never starts a timer: the floor's 10 s timer runs while `view` is 'floor' and the effects side owns it.
// F3: a `failed` Msg leaves the State as it was and the pass goes on from the next step (a floor round stops).
// Pure: this file imports lib/ modules only (no node built-ins, no `$`), so test/mod-state.spec.ts runs it.

import { detect, taskBinding } from '../lib/stage.ts'
import { effectiveAdapter } from '../lib/adapter.ts'
import { repoFor, resolveContext } from '../lib/context.ts'
import type { Context, EnvFacts, GitFacts, ProjectMeta } from '../lib/context.ts'
import type { LoadedAdapter } from '../lib/io.ts'
import { paneTaskContext } from '../lib/view/pane.ts'
import type { PaneInboxFacts, PaneSpecFacts, PaneTaskContext } from '../lib/view/pane.ts'
import { copyNotice } from '../lib/view/files.ts'
import type { PaneResource } from '../lib/view/files.ts'
import { sortSummaries } from '../lib/view/summary.ts'
import type { ProgressSummary } from '../lib/view/summary.ts'
import { floorItemKey, waitingItems } from '../lib/view/floor.ts'
import type { FloorItem, FloorModel } from '../lib/view/floor.ts'
import { liveLine } from '../lib/view/activity.ts'
import type { LiveLine } from '../lib/view/activity.ts'
import { seedState } from '../lib/record/fold.ts'
import type { TaskView } from '../lib/record/fold.ts'
import type { StageSpan } from '../lib/record/timeline.ts'
import { recordPath, taskFolder } from '../lib/record/files.ts'
import type { ParsedRecord } from '../lib/record/record.ts'
import { specLocation } from '../lib/speclayout.ts'
import { answerArgs } from '../lib/inboxplan.ts'
import { emptyState } from '../lib/types.ts'
import type { Adapter, BakeEvent, StageState } from '../lib/types.ts'

export const PANE = 'bake'
export const FLOOR_MS = 10_000
// The render log keeps this many lines (render.log gets the last ones).
const LOG_LINES = 200
// spec 2026-12-16-pane-activity D3: the in-memory activity ring keeps this many lines per stage of a task, and this
// many in all, so a busy stage does not push an earlier stage's lines out.
const LIVE_PER_STAGE = 30
const LIVE_MAX = 300

// spec 2026-11-24-arch-restructure I1, D3, D4: what mod's probe (mod/io.ts) gathered at start. `key` is set for an
// unattended session (BAKE_PROJECT); `cwdGit` is probed only when the context is looked up by folder.
export interface SessionFacts {
  cwd: string
  env: EnvFacts
  key: string | null
  project: { meta: ProjectMeta | null; repoPresent: boolean } | null
  keyGit: GitFacts | null
  cwdGit?: GitFacts | null
}

// spec 2026-11-24-pane-workflow-docs D7, I2, I7: a task's Files list, the repository root it was computed from and
// what the last stat found per path. `key` is `<id>@<record mtime>`: the list is made again when it moves.
export interface Docs {
  key: string
  id: string
  repo: string | null
  list: PaneResource[]
  exists: Record<string, boolean>
  taskFiles: TaskView['taskFiles']
}

// D73: the task picked from the /bake-pane list or the floor, drawn view only.
export interface Picked {
  id: string
  project: string
  view: TaskView | null
  archived: boolean
  spec: string | null
}

export interface State {
  // --- context: what the session runs in (register.ts adapter, home and skillName come from ctx) ---
  facts: SessionFacts | null
  ctx: Context | null
  // Every valid adapter, so the floor draws each project with its own graph; adapterGen moves when it changes.
  adapters: LoadedAdapter[]
  adapterGen: number
  sessionId: string
  // HOME, for `~` in copy notices (D54).
  userHome: string
  // An unattended session (BAKE_TASK_ID) stays bound through a new /bake, as in the hook.
  unattended: boolean
  // Render log lines while $BAKE_HOME/.debug-render exists, else null.
  renderLog: string[] | null
  // --- this session's stage ---
  stage: StageState
  // --- the bound task (D45, D52, D57) ---
  taskId: string | null
  // The record's mtime when it was last read (-2: not yet).
  taskMtime: number
  task: TaskView | null
  taskArchived: boolean
  // A receiving session continues from the record's last stage once it is read.
  seed: boolean
  // D57: a project skill run with no task yet waits for the hook to name it in the own state file.
  awaitTask: boolean
  // D52: this session moved on after its task ended, so the pane draws this session.
  ownAfterEnd: boolean
  // --- D54: the bound task's spec.md and its title ---
  specPath: string
  specText: string | null
  // D128 D7: what the bound task's spec file says (open decisions, criteria, problems), or null.
  specFacts: PaneSpecFacts | null
  // --- D121: the session folder's current branch, from its git HEAD file ---
  branch: string | null
  // --- D128 D8: this project's inbox items not answered yet, read on own events (InboxFiles) ---
  inbox: FloorItem[]
  // --- Files ---
  ownDocs: Docs | null
  pickedDocs: Docs | null
  // --- D73: the pick list (null before /bake-pane), when it was read, and the picked task ---
  pickList: ProgressSummary[] | null
  pickReadAt: number
  picked: Picked | null
  // --- the floor (D27, D109, D110); its timer runs while view is 'floor' ---
  view: 'session' | 'floor'
  floor: FloorModel
  floorSig: string
  floorOpen: string | null
  floorChoices: Record<string, string>
  floorConfirm: { key: string; label: string; args: string[] } | null
  // --- spec 2026-12-16-pane-activity D3, D4: what this session did (memory only) and the finished rows the person opened ---
  live: LiveLine[]
  activityOpen: string[]
  // --- drawing ---
  placed: boolean
  drawnSig: string
  // Paths whose next read must not trust the mtime it read before (a new pointer, a new pick, a parse error).
  forget: string[]
  // --- passes: one runs at a time, the others wait in order (seq numbers them) ---
  busy: boolean
  queue: Pass[]
  seq: number
}

export function initialState(): State {
  return {
    facts: null,
    ctx: null,
    adapters: [],
    adapterGen: 0,
    sessionId: 'unknown',
    userHome: '',
    unattended: false,
    renderLog: null,
    stage: emptyState('unknown', 'unknown', 0),
    taskId: null,
    taskMtime: -2,
    task: null,
    taskArchived: false,
    seed: false,
    awaitTask: false,
    ownAfterEnd: false,
    specPath: '',
    specText: null,
    specFacts: null,
    branch: null,
    inbox: [],
    ownDocs: null,
    pickedDocs: null,
    pickList: null,
    pickReadAt: 0,
    picked: null,
    view: 'session',
    floor: { tasks: [], items: [] },
    floorSig: '',
    floorOpen: null,
    floorChoices: {},
    floorConfirm: null,
    live: [],
    activityOpen: [],
    placed: false,
    drawnSig: '',
    forget: [],
    busy: false,
    queue: [],
    seq: 0,
  }
}

// --- passes ---

// apply: an own event (or a start). pane: /bake-pane. floor: a floor round (end: what the round does after it).
// pick: a task picked, or back to this session. `seq` numbers the pass; `pass-done` names it when it ends.
export type PassKind =
  | { kind: 'apply'; ev: BakeEvent | null; now: number; start?: boolean }
  | { kind: 'pane'; now: number }
  | { kind: 'floor'; now: number; end: 'open' | 'invalidate' | null }
  | { kind: 'pick'; now: number }
export type Pass = PassKind & { seq: number }

export type Step =
  | 'project'
  | 'need-ctx'
  | 'pointer'
  | 'adapters'
  | 'detect'
  | 'await'
  | 'task'
  | 'own-docs'
  | 'spec'
  | 'branch'
  | 'picked'
  | 'pick-list'
  | 'pick-default'
  | 'inbox'
  | 'floor'
  | 'redraw'
  | 'open'
  | 'invalidate'

export interface Cont {
  pass: Pass
  step: Step
}

export function plan(p: Pass): Step[] {
  switch (p.kind) {
    case 'apply':
      return ['project', 'need-ctx', 'pointer', 'adapters', 'detect', 'await', 'task', 'own-docs', 'spec', 'branch', 'picked', 'inbox', 'redraw']
    case 'pane':
      return ['task', 'own-docs', 'spec', 'branch', 'pick-list', 'pick-default', 'inbox', 'open']
    case 'floor':
      return p.end ? ['adapters', 'floor', p.end] : ['adapters', 'floor']
    case 'pick':
      return ['picked', 'redraw']
  }
}

// --- effects: what the effects side runs. One with `cont` answers with the Msg named beside it (or `failed`) ---

export type Which = 'own' | 'picked'

export type Effect =
  // → project-loaded: probe the facts, load the adapters, resolve the context, the session id, HOME, BAKE_TASK_ID,
  // whether <home>/.debug-render exists and the surfaces.
  | { kind: 'load-project'; cont: Cont }
  // → adapters-loaded: the adapter folder again (AdapterFiles); when it changed, the context again with `facts`.
  | { kind: 'load-adapters'; cont: Cont; facts: SessionFacts }
  // → pointer-read: one read of the own state file, no cache (null when missing or not JSON).
  | { kind: 'read-pointer'; cont: Cont; path: string }
  // → own-state-read: the own state file through its MtimeCache. `forget`: drop the cached mtime first.
  | { kind: 'read-own-state'; cont: Cont; path: string; forget: boolean }
  // → record-read: a task record through the own or the picked MtimeCache.
  | { kind: 'read-record'; cont: Cont; which: Which; id: string; project: string; path: string; forget: boolean }
  // → folder-checked: whether the task folder is there (a throw counts as there).
  | { kind: 'folder-exists'; cont: Cont; which: Which; id: string; project: string; path: string }
  // → docs-made: the repo root (repoForStat), paneResources with the adapter layout, one stat per listed path.
  // An error answers docs: null, and reduce keeps the last list of the task (mod/effects.ts makeDocs).
  | {
      kind: 'make-docs'
      cont: Cont
      which: Which
      key: string
      id: string
      view: TaskView
      taskDir: string
      specsHome: string
      adapter: Adapter
      roots: Pick<Context, 'cwdTop' | 'mainRepo'>
    }
  // → head-read: the branch the git HEAD file names, through its MtimeCache (D121).
  | { kind: 'read-head'; cont: Cont; path: string }
  // → spec-title-read: the bound task's spec title through its MtimeCache.
  | { kind: 'read-spec-title'; cont: Cont; path: string; forget: boolean }
  // → inbox-loaded: the project's inbox items not answered yet (mod/io.ts InboxFiles; none when it cannot read).
  | { kind: 'load-inbox'; cont: Cont; root: string; project: string }
  // → title-read: one read of a spec title, null when it cannot be read (lib/io.ts loadSpecTitle).
  | { kind: 'read-title'; cont: Cont; id: string; path: string }
  // → pick-list-read: every other open task of this project as a progress summary (mod/effects.ts loadPickList).
  | {
      kind: 'load-pick-list'
      cont: Cont
      home: string
      project: string
      exclude: string | null
      adapter: Adapter
      skill: string
      roots: Pick<Context, 'cwdTop' | 'mainRepo'>
    }
  // → floor-loaded: one floor round (mod/effects.ts loadFloor) with the floor caches.
  | { kind: 'load-floor'; cont: Cont; home: string; project: string; ctx: Context | null; adapters: LoadedAdapter[]; adapterGen: number; facts: SessionFacts | null }
  // → pane-opened: opens the pane (mod/effects.ts). `log`: the open goes into the render log.
  | { kind: 'open-pane'; title: string; log: boolean }
  | { kind: 'invalidate' }
  // → bake-ran: `node <plugin root>/bin/bake.ts <args>` with a 120 s timeout.
  | { kind: 'run-bake'; args: string[] }
  | { kind: 'toast'; text: string }
  // → copied
  | { kind: 'copy'; resource: PaneResource; surface: unknown }
  // → file-opened: `open` (or `open -R` for reveal, `code` for vscode) on `target`; `label` names it in the toast.
  | { kind: 'open-file'; target: string; label: string; action: OpenAction }
  | { kind: 'write-file'; path: string; text: string }
  // A pass ended: a handler waiting for it (tool.call before next(e), a command's reply) goes on.
  | { kind: 'pass-done'; seq: number }

export type OpenAction = 'open' | 'reveal' | 'finder' | 'vscode'

export type ProcessResult = { exitCode: number; stdout?: string; stderr?: string } | { error: string }

// --- msgs: the events register.ts handles, then the effects' results ---

export type Msg =
  | { kind: 'start'; now: number }
  // prompt.submit (ev null when it is not typed in the composer), tool.call pre and post. agentId: a subagent's call.
  | { kind: 'event'; ev: BakeEvent | null; agentId?: string; now: number }
  | { kind: 'turn'; agentId?: string; now: number }
  | { kind: 'pane-command'; now: number }
  | { kind: 'floor-command'; now: number }
  | { kind: 'floor-tick'; now: number }
  | { kind: 'ui-close'; id: string }
  // button presses
  | { kind: 'pick'; id: string; project?: string; spec?: string | null; now: number }
  | { kind: 'unpick'; now: number }
  | { kind: 'floor-back' }
  | { kind: 'activity-toggle'; key: string }
  | { kind: 'floor-item'; key: string }
  | { kind: 'floor-choice'; item: FloorItem; question: string; option: string; questions: number; mobile: boolean }
  | { kind: 'floor-send'; item: FloorItem; mobile: boolean }
  | { kind: 'floor-action'; key: string; label: string; args: string[] | null; mobile: boolean }
  | { kind: 'floor-confirm'; args: string[] }
  | { kind: 'floor-cancel' }
  | { kind: 'copy'; resource: PaneResource; surface: unknown }
  | { kind: 'open-file'; target: string; label: string; action: OpenAction; mobile: boolean }
  | { kind: 'log'; entry: Record<string, unknown>; now: number }
  // effect results
  | {
      kind: 'project-loaded'
      cont: Cont
      facts: SessionFacts
      adapters: LoadedAdapter[]
      ctx: Context
      sessionId: string
      userHome: string
      unattended: boolean
      debug: boolean
      surfaces: unknown
      now: number
    }
  | { kind: 'adapters-loaded'; cont: Cont; changed: false }
  | { kind: 'adapters-loaded'; cont: Cont; changed: true; adapters: LoadedAdapter[]; ctx: Context; facts: SessionFacts; now: number }
  | { kind: 'pointer-read'; cont: Cont; path: string; value: unknown }
  | { kind: 'own-state-read'; cont: Cont; path: string; value: Record<string, unknown> | null; changed: boolean }
  | {
      kind: 'record-read'
      cont: Cont
      which: Which
      id: string
      project: string
      path: string
      mtime: number | null
      value: ParsedRecord | null
      changed: boolean
      now: number
    }
  | { kind: 'folder-checked'; cont: Cont; which: Which; id: string; project: string; exists: boolean }
  | { kind: 'docs-made'; cont: Cont; which: Which; id: string; key: string; taskDir: string; docs: Docs | null }
  | { kind: 'spec-title-read'; cont: Cont; path: string; value: string | null; facts: PaneSpecFacts | null }
  | { kind: 'inbox-loaded'; cont: Cont; items: FloorItem[] }
  | { kind: 'head-read'; cont: Cont; value: string | null }
  | { kind: 'title-read'; cont: Cont; id: string; value: string | null }
  | { kind: 'pick-list-read'; cont: Cont; list: ProgressSummary[]; now: number }
  | { kind: 'floor-loaded'; cont: Cont; model: FloorModel; sig: string }
  | { kind: 'pane-opened'; placed: boolean; reason?: string | null; log: boolean; now: number }
  | { kind: 'bake-ran'; result: ProcessResult; now: number }
  | { kind: 'copied'; resource: PaneResource; result: { isCopied: boolean; reason?: string } }
  | { kind: 'file-opened'; label: string; action: OpenAction; result: ProcessResult }
  // F3: an effect threw. The State stays; a pass goes on from the next step.
  | { kind: 'failed'; effect: Effect; error: string }

export interface Out {
  state: State
  effects: Effect[]
}

// --- pure helpers the view uses too ---

const NO_REPO = { cwdTop: null, mainRepo: null }

export function homeOf(s: State): string {
  return s.ctx?.home ?? ''
}

export function skillOf(s: State): string {
  return s.ctx?.adapter.skill ?? 'bake'
}

export function ownStatePath(s: State): string {
  return homeOf(s) + '/' + s.stage.project + '/state/' + s.sessionId + '.json'
}

function specsHome(s: State): string {
  return homeOf(s) + '/' + s.stage.project + '/specs'
}

// One spec's file under the given repository root: the adapter layout, or $BAKE_HOME/<project>/specs.
export function specFile(s: State, specId: string, repo: string | null): string | null {
  return s.ctx ? (specLocation(s.ctx.adapter, specId, { repo, homeSpecs: specsHome(s) })?.spec ?? null) : null
}

// Another project's context by its key (the floor, a task picked there): only its adapter is needed here.
export function adapterOf(s: State, key: string): Adapter {
  const cwd = s.facts?.cwd ?? ''
  const c = resolveContext({ cwd, base: cwd, env: s.facts?.env ?? {}, git: null, adapters: s.adapters, key, project: null })
  return c?.adapter ?? effectiveAdapter(null, key)
}

// D53: the drawn task's Files. An archived task's folder is gone, so it has none; another project's picked task too.
export function drawnDocs(s: State): Docs | null {
  if (s.picked) return s.picked.view && !s.picked.archived && s.picked.project === s.stage.project ? s.pickedDocs : null
  if (!s.task || !s.taskId || s.taskArchived) return null
  return s.ownDocs?.id === s.taskId ? s.ownDocs : null
}

// What the pane draws: the picked task, the task record while bound (or just archived), else the own stage.
// After the task ended, a stage this session moved to since is drawn instead of the frozen record (D52).
export function drawn(s: State): { state: StageState; ctx?: PaneTaskContext } {
  const p = s.picked
  if (p) {
    const v = p.view
    const ctx = paneTaskContext(p.id, v, { sessionId: null, archived: p.archived, specTitle: p.spec, picked: true })
    return { state: v?.state ? { ...v.state, project: p.project } : emptyState(s.sessionId, p.project, 0), ctx }
  }
  const task = s.task
  if (!task || (!s.taskId && !s.taskArchived)) return { state: s.stage }
  const ctx = paneTaskContext(task.id, task, { sessionId: s.sessionId, archived: s.taskArchived, specTitle: s.specText })
  if (task.ended && s.ownAfterEnd) return { state: s.stage, ctx }
  return { state: task.state ? { ...task.state, project: s.stage.project } : s.stage, ctx }
}

// D128 D7: the spec facts the pane draws: the bound task's, never a picked one's (its spec is not read).
export function drawnSpec(s: State): PaneSpecFacts | null {
  if (s.picked || !s.task || !s.taskId || s.taskArchived || !s.task.specId) return null
  return s.specFacts
}

// D128 D8: the inbox the pane draws under the card: this session's own view only, never a picked task's or the floor.
export function drawnInbox(s: State): PaneInboxFacts | null {
  if (s.picked || s.view === 'floor') return null
  const items = waitingItems(s.inbox)
  if (!items.length) return null
  return { count: items.length, key: floorItemKey(items[0]), title: items[0].title }
}

// The item a press on the inbox line opens: the first waiting one.
export function firstInboxItem(s: State): FloorItem | null {
  return waitingItems(s.inbox)[0] ?? null
}

// D121: the branch under the title: a picked task's recorded branch, else this session's current one.
export function drawnBranch(s: State): string | null {
  return s.picked ? (s.picked.view?.branch ?? null) : s.branch
}

// D122: the folder the VS Code button opens: a picked task's recorded repo, else this session's git top level or folder.
export function drawnFolder(s: State): string | null {
  if (s.picked) return s.picked.view?.repo || null
  return s.facts?.cwdGit?.topLevel || s.facts?.cwd || null
}

// spec 2026-12-16-pane-activity D2, D3: the stage spans the pane draws (a picked task's, the bound task's, none after
// the task ended and this session moved on) and the session's own lines, which a picked task has none of.
export function drawnTimeline(s: State): StageSpan[] {
  if (s.picked) return s.picked.view?.timeline ?? []
  if (!s.task || (!s.taskId && !s.taskArchived) || (s.task.ended && s.ownAfterEnd)) return []
  return s.task.timeline ?? []
}

export function drawnLive(s: State): LiveLine[] {
  return s.picked ? [] : s.live
}

// The session's own tool call, as a line for the ring. Nothing is read or written.
function withLive(s: State, ev: BakeEvent | null, now: number): State {
  const line = ev ? liveLine(ev, now, s.stage.stage, s.taskId) : null
  if (!line) return s
  const mine = (l: LiveLine) => l.task === line.task && l.stage === line.stage
  const drop = s.live.filter(mine).length + 1 - LIVE_PER_STAGE
  let skip = Math.max(0, drop)
  const kept = s.live.filter((l) => !(mine(l) && skip-- > 0))
  return { ...s, live: [...kept, line].slice(-LIVE_MAX) }
}

// What decides a redraw: the drawn stage, task facts, Files and the branch.
export function drawSig(s: State): string {
  const d = drawn(s)
  const st = d.state
  const docs = drawnDocs(s)
  return JSON.stringify([st.stage, st.route, st.done, st.waiting, st.uncertain, st.actor, st.project, st.rework ?? null, st.rounds ?? {}, st.blocked ?? null, d.ctx ?? null, docs?.list ?? [], docs?.exists ?? {}, drawnBranch(s), drawnSpec(s), drawnInbox(s), drawnTimeline(s).map((x) => [x.stage, x.start, x.end, x.waiting, x.waitedMs, x.notes.length]), drawnLive(s).length, drawnLive(s)[drawnLive(s).length - 1]?.at ?? 0, s.activityOpen])
}

// --- state changes ---

function forgetting(s: State, path: string): State {
  return s.forget.includes(path) ? s : { ...s, forget: [...s.forget, path] }
}

// Whether the next read of `path` drops its cached mtime, and the State without that mark.
function takeForget(s: State, path: string): [State, boolean] {
  if (!s.forget.includes(path)) return [s, false]
  return [{ ...s, forget: s.forget.filter((p) => p !== path) }, true]
}

// D45: point at a task (or at none). A new pointer reads its record even when the mtime is the one read before.
function point(s: State, id: string | null): State {
  const next: State = { ...s, activityOpen: [], seed: false, taskId: id, taskMtime: -2, task: null, taskArchived: false, ownAfterEnd: false }
  return id ? forgetting(next, recordPath(homeOf(s), s.stage.project, id)) : next
}

// At start (and when the key moved): task_id and pending_task of the own state file (D18, D57). A resumed project
// skill run with no task yet keeps waiting for it; a session with no state file may be a fork (D96).
function usePointer(s: State, st: unknown): State {
  const o = st && typeof st === 'object' ? (st as Record<string, unknown>) : null
  const id = typeof o?.task_id === 'string' && o.task_id ? o.task_id : null
  const next = point(s, id)
  return { ...next, awaitTask: !next.taskId && (!st || (typeof o?.pending_task === 'string' && o.pending_task !== '')) }
}

function logged(s: State, entry: Record<string, unknown>, now: number): Out {
  if (!s.renderLog) return { state: s, effects: [] }
  const lines = [...s.renderLog, JSON.stringify({ at: now, ...entry })].slice(-LOG_LINES)
  return { state: { ...s, renderLog: lines }, effects: [{ kind: 'write-file', path: homeOf(s) + '/render.log', text: lines.join('\n') + '\n' }] }
}

// The last list of the task, else the task record alone (mod/effects.ts makeDocs on an error).
function fallbackDocs(s: State, prev: Docs | null, key: string, id: string, taskDir: string): Docs {
  if (prev && prev.id === id) return { ...prev, key }
  const record: PaneResource = { label: 'Task record', kind: 'path', target: taskDir, group: 'task', role: 'record', pathKind: 'dir' }
  return { key, id, repo: repoFor(s.ctx ?? NO_REPO, null, null), list: [record], exists: {}, taskFiles: null }
}

function firstLine(text: string): string {
  return text.split('\n')[0]
}

function bakeText(r: ProcessResult): string {
  if ('error' in r) return `bake failed: ${firstLine(r.error)}`
  const out = String(r.stdout ?? '').trim() || String(r.stderr ?? '').trim()
  return (r.exitCode === 0 ? '' : 'bake failed: ') + (out.split('\n')[0] || (r.exitCode === 0 ? 'done' : `exit ${r.exitCode}`))
}

const OPEN_DONE: Record<OpenAction, (label: string) => string> = {
  open: (l) => `Opened ${l}`,
  reveal: (l) => `Showed ${l} in Finder`,
  finder: (l) => `Showed ${l} in Finder`,
  vscode: (l) => `Opened ${l} in VS Code`,
}

function openText(label: string, action: OpenAction, res: ProcessResult): string {
  if ('error' in res) return `Could not open ${label} (${firstLine(res.error)})`
  if (res.exitCode === 0) return OPEN_DONE[action](label)
  return `Could not open ${label} (${String(res.stderr || res.stdout || `exit ${res.exitCode}`).trim().split('\n')[0]})`
}

// --- running a pass ---

interface StepOut {
  state: State
  effects?: Effect[]
  // An effect of this step is out; its result goes on.
  wait?: boolean
  // The pass stops here.
  end?: boolean
}

// Runs a pass from step `from` until a step waits for its effect or the pass ends. An ended pass says so and
// starts the next waiting one, so passes run one after another in the order their msgs came (A8).
function run(s: State, pass: Pass, from: number, acc: Effect[]): Out {
  const steps = plan(pass)
  for (let i = from; i < steps.length; i++) {
    const r = enter(s, pass, steps[i])
    s = r.state
    if (r.effects) acc.push(...r.effects)
    if (r.wait) return { state: s, effects: acc }
    if (r.end) break
  }
  return finish(s, pass, acc)
}

function finish(s: State, pass: Pass, acc: Effect[]): Out {
  acc.push({ kind: 'pass-done', seq: pass.seq })
  const [next, ...rest] = s.queue
  if (!next) return { state: { ...s, busy: false }, effects: acc }
  return run({ ...s, queue: rest }, next, 0, acc)
}

// A new pass runs now, or after the one in flight.
function start(s: State, kind: PassKind, acc: Effect[] = []): Out {
  const pass: Pass = { ...kind, seq: s.seq + 1 }
  const n: State = { ...s, seq: pass.seq }
  if (n.busy) return { state: { ...n, queue: [...n.queue, pass] }, effects: acc }
  return run({ ...n, busy: true }, pass, 0, acc)
}

// After a step's result: stay when it waits again, else go on from the next step.
function resume(cont: Cont, r: StepOut): Out {
  const acc = r.effects ? [...r.effects] : []
  if (r.wait) return { state: r.state, effects: acc }
  if (r.end) return finish(r.state, cont.pass, acc)
  return run(r.state, cont.pass, plan(cont.pass).indexOf(cont.step) + 1, acc)
}

function enter(s: State, pass: Pass, step: Step): StepOut {
  const cont: Cont = { pass, step }
  switch (step) {
    case 'project':
      if (pass.kind === 'apply' && (pass.start || !s.ctx)) return { state: s, wait: true, effects: [{ kind: 'load-project', cont }] }
      return { state: s }
    case 'need-ctx':
      return s.ctx ? { state: s } : { state: s, end: true }
    case 'pointer':
      if (pass.kind === 'apply' && pass.start) return { state: s, wait: true, effects: [{ kind: 'read-pointer', cont, path: ownStatePath(s) }] }
      return { state: s }
    case 'adapters':
      if (!s.facts) return { state: s }
      return { state: s, wait: true, effects: [{ kind: 'load-adapters', cont, facts: s.facts }] }
    case 'detect':
      return { state: pass.kind === 'apply' && pass.ev ? detected(s, pass.ev, pass.now) : s }
    case 'await': {
      if (!s.awaitTask || s.taskId || s.unattended) return { state: s }
      const [n, forget] = takeForget(s, ownStatePath(s))
      return { state: n, wait: true, effects: [{ kind: 'read-own-state', cont, path: ownStatePath(s), forget }] }
    }
    case 'task': {
      if (!s.taskId) return { state: s }
      const path = recordPath(homeOf(s), s.stage.project, s.taskId)
      const [n, forget] = takeForget(s, path)
      return { state: n, wait: true, effects: [{ kind: 'read-record', cont, which: 'own', id: s.taskId, project: s.stage.project, path, forget }] }
    }
    case 'own-docs': {
      if (!s.task || !s.taskId || s.taskArchived || !s.ctx) return { state: s }
      const key = s.taskId + '@' + s.taskMtime
      // D7: the list follows the record's mtime; /bake-pane looks again.
      if (pass.kind !== 'pane' && s.ownDocs?.key === key) return { state: s }
      return { state: s, wait: true, effects: [docsEffect(s, cont, 'own', key, s.taskId, s.task)] }
    }
    case 'spec': {
      const t = s.task
      if (!t || !s.taskId || s.taskArchived || !t.specId || !s.ctx) return { state: s }
      const path = specFile(s, t.specId, s.ownDocs?.id === s.taskId ? s.ownDocs.repo : repoFor(s.ctx, null, null))
      if (!path) return { state: s }
      let n = s
      // Another task (or the first look): the last title is not this spec's, and this one is read again.
      if (path !== s.specPath) n = forgetting({ ...s, specPath: path, specText: null, specFacts: null }, path)
      const [m, forget] = takeForget(n, path)
      return { state: m, wait: true, effects: [{ kind: 'read-spec-title', cont, path, forget }] }
    }
    case 'branch': {
      // D121: only a session looked up by folder knows its git folder; HEAD is read when its mtime moves.
      const dir = s.facts?.cwdGit?.gitDir
      if (!dir) return { state: s }
      return { state: s, wait: true, effects: [{ kind: 'read-head', cont, path: dir + '/HEAD' }] }
    }
    case 'picked': {
      const p = s.picked
      if (!p || p.archived) return { state: s }
      const path = recordPath(homeOf(s), p.project, p.id)
      const [n, forget] = takeForget(s, path)
      return { state: n, wait: true, effects: [{ kind: 'read-record', cont, which: 'picked', id: p.id, project: p.project, path, forget }] }
    }
    case 'pick-list': {
      if (!s.ctx) return { state: s }
      const effect: Effect = { kind: 'load-pick-list', cont, home: homeOf(s), project: s.stage.project, exclude: s.taskId, adapter: s.ctx.adapter, skill: skillOf(s), roots: s.ctx }
      return { state: s, wait: true, effects: [effect] }
    }
    case 'pick-default':
      return { state: s.pickList === null ? { ...s, pickList: [], pickReadAt: pass.now } : s }
    case 'inbox':
      // D128 D8: an unattended session has no one at its pane to answer.
      if (!s.ctx || s.unattended) return { state: s }
      return { state: s, wait: true, effects: [{ kind: 'load-inbox', cont, root: homeOf(s) + '/' + s.stage.project, project: s.stage.project }] }
    case 'floor': {
      const effect: Effect = { kind: 'load-floor', cont, home: homeOf(s), project: s.stage.project, ctx: s.ctx, adapters: s.adapters, adapterGen: s.adapterGen, facts: s.facts }
      return { state: s, wait: true, effects: [effect] }
    }
    case 'redraw':
      return redraw(s)
    case 'open':
      return { state: s, effects: [{ kind: 'open-pane', title: pass.kind === 'floor' ? 'bake floor' : 'bake', log: false }, { kind: 'invalidate' }] }
    case 'invalidate':
      return { state: s, effects: [{ kind: 'invalidate' }] }
  }
}

function docsEffect(s: State, cont: Cont, which: Which, key: string, id: string, view: TaskView): Effect {
  const ctx = s.ctx!
  return { kind: 'make-docs', cont, which, key, id, view, taskDir: taskFolder(homeOf(s), s.stage.project, id), specsHome: specsHome(s), adapter: ctx.adapter, roots: { cwdTop: ctx.cwdTop, mainRepo: ctx.mainRepo } }
}

// Detection keeps running while bound, so this session's state is ready when the pointer goes. Same order as the
// hook (D45 §3.6): a new /bake entry lets go, then a `bake task` result binds or unbinds.
function detected(s: State, ev: BakeEvent, now: number): State {
  const adapter = s.ctx!.adapter
  const r = detect(adapter, s.stage, ev, now)
  let n = s
  if (r.changed) n = { ...n, stage: r.state }
  if (r.changed && n.task?.ended) n = { ...n, ownAfterEnd: true }
  if (r.rule?.reset && !n.unattended && (n.taskId || n.taskArchived)) n = point(n, null)
  else if (r.changed && n.taskArchived) n = point(n, null)
  if (r.rule?.reset && !n.unattended && adapter.skill) n = forgetting({ ...n, awaitTask: true }, ownStatePath(n))
  const bind = n.unattended ? undefined : taskBinding(ev)
  // D73: binding the picked task makes it this session's own; one task is not drawn in two views.
  if (bind !== undefined && n.picked && bind === n.picked.id) n = { ...n, picked: null }
  if (bind !== undefined) n = { ...point(n, bind), awaitTask: false, seed: bind !== null }
  return n
}

function redraw(s: State): StepOut {
  const sig = drawSig(s)
  if (sig === s.drawnSig) return { state: s }
  const effects: Effect[] = []
  if (!s.placed && drawn(s).state.stage) effects.push({ kind: 'open-pane', title: 'bake', log: true })
  effects.push({ kind: 'invalidate' })
  return { state: { ...s, drawnSig: sig }, effects }
}

// --- results ---

function onRecord(s: State, m: Extract<Msg, { kind: 'record-read' }>): StepOut {
  const home = homeOf(s)
  if (m.which === 'own') {
    // A result for a task this session no longer points at (or another project's) is dropped.
    if (!s.taskId || m.id !== s.taskId || m.path !== recordPath(home, s.stage.project, s.taskId)) return { state: s }
    if (m.mtime === null) {
      // Not there (or a read error with nothing read yet): a missing folder means archived.
      return { state: s, wait: true, effects: [{ kind: 'folder-exists', cont: m.cont, which: 'own', id: m.id, project: m.project, path: taskFolder(home, m.project, m.id) }] }
    }
    if (!m.changed || !m.value) return { state: s }
    // An older read that comes back after a newer one is dropped.
    if (s.taskMtime >= 0 && m.mtime < s.taskMtime) return { state: s }
    let task: TaskView
    try {
      task = m.value.forTask(m.id).view
    } catch {
      // try again on the next event
      return { state: forgetting(s, m.path) }
    }
    let n: State = { ...s, task, taskMtime: m.mtime }
    if (n.seed && task.state) n = { ...n, stage: seedState(task, n.sessionId, n.stage.project, m.now) }
    return { state: { ...n, seed: false } }
  }
  const p = s.picked
  if (!p || p.archived || m.id !== p.id || m.path !== recordPath(home, p.project, p.id)) return { state: s }
  if (m.mtime === null) {
    return { state: s, wait: true, effects: [{ kind: 'folder-exists', cont: m.cont, which: 'picked', id: m.id, project: m.project, path: taskFolder(home, m.project, m.id) }] }
  }
  if (!m.changed || !m.value) return { state: s }
  let view: TaskView
  try {
    view = m.value.forTask(p.id).view
  } catch {
    return { state: forgetting(s, m.path) }
  }
  const n: State = { ...s, picked: { ...p, view } }
  // D7: the record moved, so its Files list and their stats are made again (this project only).
  if (p.project !== s.stage.project || !s.ctx) return { state: n }
  return { state: n, wait: true, effects: [docsEffect(n, m.cont, 'picked', p.id + '@' + m.mtime, p.id, view)] }
}

function onFolder(s: State, m: Extract<Msg, { kind: 'folder-checked' }>): StepOut {
  if (m.exists) return { state: s }
  if (m.which === 'own') return { state: s.taskId === m.id ? { ...s, taskArchived: true, taskId: null } : s }
  const p = s.picked
  return { state: p && p.id === m.id && p.project === m.project ? { ...s, picked: { ...p, archived: true } } : s }
}

function onDocs(s: State, m: Extract<Msg, { kind: 'docs-made' }>): StepOut {
  if (m.which === 'own') {
    if (s.taskId !== m.id) return { state: s }
    return { state: { ...s, ownDocs: m.docs ?? fallbackDocs(s, s.ownDocs, m.key, m.id, m.taskDir) } }
  }
  const p = s.picked
  if (!p || p.id !== m.id) return { state: s }
  const docs = m.docs ?? fallbackDocs(s, s.pickedDocs, m.key, m.id, m.taskDir)
  const n: State = { ...s, pickedDocs: docs }
  // The picked task's spec title, read under the list's repository root; null when unknown.
  const specId = p.view?.specId
  const path = specId && s.ctx ? specFile(s, specId, docs.repo) : null
  if (!path) return { state: { ...n, picked: { ...p, spec: null } } }
  return { state: n, wait: true, effects: [{ kind: 'read-title', cont: m.cont, id: p.id, path }] }
}

function onAdapters(s: State, m: Extract<Msg, { kind: 'adapters-loaded' }>): StepOut {
  if (!m.changed) return { state: s }
  const before = s.stage.project
  let n: State = { ...s, adapters: m.adapters, adapterGen: s.adapterGen + 1, ctx: m.ctx, facts: m.facts, ownDocs: null }
  if (m.ctx.key === before) return { state: n }
  // A new key starts this session over in that project, as the hooks would now write there.
  n = { ...n, stage: emptyState(n.sessionId, m.ctx.key, m.now) }
  return { state: n, wait: true, effects: [{ kind: 'read-pointer', cont: m.cont, path: ownStatePath(n) }] }
}

function onProject(s: State, m: Extract<Msg, { kind: 'project-loaded' }>): Out {
  const n: State = {
    ...s,
    facts: m.facts,
    adapters: m.adapters,
    ctx: m.ctx,
    sessionId: m.sessionId,
    userHome: m.userHome.trim(),
    unattended: m.unattended,
    stage: emptyState(m.sessionId, m.ctx.key, m.now),
    renderLog: m.debug ? [] : null,
  }
  const log = logged(n, { event: 'start', project: m.ctx.key, skill: skillOf(n), surfaces: m.surfaces }, m.now)
  return resume(m.cont, { state: log.state, effects: log.effects })
}

// D110: a press from a phone waits for Confirm on the Mac; other screens run it.
function act(s: State, mobile: boolean, key: string, label: string, args: string[]): Out {
  if (mobile) return { state: { ...s, floorConfirm: { key, label, args } }, effects: [{ kind: 'invalidate' }] }
  return { state: s, effects: [{ kind: 'run-bake', args }] }
}

// --- reduce ---

export function reduce(s: State, m: Msg): Out {
  switch (m.kind) {
    case 'start':
      return start(s, { kind: 'apply', ev: null, now: m.now, start: true })
    case 'event':
      // A subagent's call is not this session's: nothing is read (D16).
      if (m.agentId) return { state: s, effects: [] }
      return start(withLive(s, m.ev, m.now), { kind: 'apply', ev: m.ev, now: m.now })
    case 'turn':
      if (s.view === 'floor') return start(s, { kind: 'floor', now: m.now, end: null })
      if (m.agentId) return { state: s, effects: [] }
      return start(s, { kind: 'apply', ev: null, now: m.now })
    case 'pane-command':
      return start({ ...s, view: 'session', picked: null }, { kind: 'pane', now: m.now })
    case 'floor-command':
      return start({ ...s, view: 'floor', floorSig: '' }, { kind: 'floor', now: m.now, end: 'open' })
    case 'floor-tick':
      // A tick after the floor closed reads nothing. A tick while a pass runs is dropped: the next tick reads, so floor
      // rounds never pile up in the queue ahead of the session's own events.
      return s.view === 'floor' && !s.busy ? start(s, { kind: 'floor', now: m.now, end: null }) : { state: s, effects: [] }
    case 'ui-close':
      return { state: m.id === PANE ? { ...s, placed: false, view: 'session', picked: null } : s, effects: [] }
    case 'pick': {
      const project = m.project ?? s.stage.project
      const n = forgetting({ ...s, picked: { id: m.id, project, view: null, archived: false, spec: m.spec ?? null }, pickedDocs: null, activityOpen: [] }, recordPath(homeOf(s), project, m.id))
      return start(n, { kind: 'pick', now: m.now })
    }
    case 'unpick':
      return start({ ...s, picked: null, activityOpen: [] }, { kind: 'pick', now: m.now })
    case 'floor-back':
      return { state: { ...s, picked: null, activityOpen: [] }, effects: [{ kind: 'invalidate' }] }
    case 'activity-toggle':
      return { state: { ...s, activityOpen: s.activityOpen.includes(m.key) ? s.activityOpen.filter((k) => k !== m.key) : [...s.activityOpen, m.key] }, effects: [{ kind: 'invalidate' }] }
    case 'floor-item':
      return { state: { ...s, floorOpen: s.floorOpen === m.key ? null : m.key, floorChoices: {}, floorConfirm: null }, effects: [{ kind: 'invalidate' }] }
    case 'floor-choice': {
      const choices = { ...s.floorChoices, [m.question]: m.option }
      const n = { ...s, floorChoices: choices }
      if (m.questions === 1) return act(n, m.mobile, floorItemKey(m.item), m.option, answerArgs(m.item, choices))
      return { state: n, effects: [{ kind: 'invalidate' }] }
    }
    case 'floor-send':
      return act(s, m.mobile, floorItemKey(m.item), 'Send', answerArgs(m.item, s.floorChoices))
    case 'floor-action':
      if (m.args) return act(s, m.mobile, m.key, m.label, m.args)
      return { state: { ...s, floorOpen: null }, effects: [{ kind: 'invalidate' }] }
    case 'floor-confirm':
      return { state: s, effects: [{ kind: 'run-bake', args: m.args }] }
    case 'floor-cancel':
      return { state: { ...s, floorConfirm: null }, effects: [{ kind: 'invalidate' }] }
    case 'copy':
      return { state: s, effects: [{ kind: 'copy', resource: m.resource, surface: m.surface }] }
    case 'open-file':
      // A press from a phone does nothing: the window would open where no one sees it (D110).
      return { state: s, effects: m.mobile ? [] : [{ kind: 'open-file', target: m.target, label: m.label, action: m.action }] }
    case 'log':
      return logged(s, m.entry, m.now)
    case 'project-loaded':
      return onProject(s, m)
    case 'adapters-loaded':
      return resume(m.cont, onAdapters(s, m))
    case 'pointer-read':
      return resume(m.cont, { state: usePointer(s, m.value) })
    case 'own-state-read': {
      // D57: the hook and this pane see the same event in either order, so a file without the task does not end
      // the wait; a task or a `bake task` result does. A task just made keeps this session's stage; a fork
      // starts from the record's last stage (D96).
      const st = m.value
      if (!m.changed || !st || !s.awaitTask || s.taskId || m.path !== ownStatePath(s)) return resume(m.cont, { state: s })
      if (typeof st.task_id !== 'string' || !st.task_id) return resume(m.cont, { state: s })
      return resume(m.cont, { state: { ...point(s, st.task_id), seed: typeof st.forked_from === 'string', awaitTask: false } })
    }
    case 'record-read':
      return resume(m.cont, onRecord(s, m))
    case 'folder-checked':
      return resume(m.cont, onFolder(s, m))
    case 'docs-made':
      return resume(m.cont, onDocs(s, m))
    case 'head-read':
      return resume(m.cont, { state: s.branch === m.value ? s : { ...s, branch: m.value } })
    case 'spec-title-read':
      // The cache keeps the last title on a read error and drops it when the file is gone.
      return resume(m.cont, { state: m.path === s.specPath ? { ...s, specText: m.value, specFacts: m.facts } : s })
    case 'title-read': {
      const p = s.picked
      return resume(m.cont, { state: p && p.id === m.id ? { ...s, picked: { ...p, spec: m.value } } : s })
    }
    case 'pick-list-read':
      return resume(m.cont, { state: { ...s, pickList: sortSummaries(m.list), pickReadAt: m.now } })
    case 'inbox-loaded':
      return resume(m.cont, { state: { ...s, inbox: m.items } })
    case 'floor-loaded':
      if (m.sig === s.floorSig) return resume(m.cont, { state: s })
      return resume(m.cont, { state: { ...s, floorSig: m.sig, floor: m.model }, effects: [{ kind: 'invalidate' }] })
    case 'pane-opened': {
      const n = { ...s, placed: Boolean(m.placed) }
      return m.log ? logged(n, { event: 'open', placed: n.placed, reason: m.reason ?? null }, m.now) : { state: n, effects: [] }
    }
    case 'bake-ran': {
      // D109: bake writes, the floor never does: toast the first line and read the floor again at once. D128 D8: an
      // answer given in this session's view reads its inbox again, and the opened item closes.
      const n: State = { ...s, floorOpen: null, floorChoices: {}, floorConfirm: null, floorSig: '' }
      const toast: Effect = { kind: 'toast', text: bakeText(m.result) }
      if (s.view !== 'floor') return start(n, { kind: 'apply', ev: null, now: m.now }, [toast, { kind: 'invalidate' }])
      return start(n, { kind: 'floor', now: m.now, end: 'invalidate' }, [toast])
    }
    case 'copied':
      return { state: s, effects: [{ kind: 'toast', text: copyNotice(m.resource, m.result, s.userHome) }] }
    case 'file-opened':
      return { state: s, effects: [{ kind: 'toast', text: openText(m.label, m.action, m.result) }] }
    case 'failed': {
      const cont = 'cont' in m.effect ? m.effect.cont : null
      if (!cont) return { state: s, effects: [] }
      // A floor round that fails stops: no open, no redraw (the round threw).
      return resume(cont, { state: s, end: cont.step === 'floor' })
    }
  }
}
