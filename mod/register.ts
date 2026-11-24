// bake workflow pane (D16, D18, D21, D27).
//
// Own-session view: no timer. On this session's events (session.start, prompt.submit, tool.call,
// turn.complete) it runs lib/stage.ts and redraws only when what it draws changed (D16, D18).
// A session bound to a task (D45) draws that task's record instead: it reads this session's
// state/<session-id>.json once at start for task_id, follows `bake task` results after that (and, for a
// project skill run, reads that file again until the task the hook made is named there, D57), and on its own
// events compares the record's mtime and reads it only when it changed. It never lists tasks/.
// Factory floor view: while it is open, every 10 s it compares the mtimes of queue/, tasks/, inbox/,
// state/, answers/ and each task's folder and events.jsonl across projects and redraws only when one
// changed (D27). Each round reads only the files whose mtime moved (spec 2026-11-24-arch-restructure D2).
// Each task is drawn as a progress summary with its project's graph (adapter, else the built-in one) and its spec title; spec.md is stat'd on each round and read only when its mtime moved, but its mtime is
// not part of the redraw check (spec 2026-11-11-multi-spec-progress §4.4).
// Desktop and VS Code draw an Svg; the terminal draws Box/Text lines (F1).

import { detect, postInput, taskBinding } from '../lib/stage.ts'
import { effectiveAdapter } from '../lib/adapter.ts'
import { adaptersDirFor, homeFor, projectNames, repoFor, repoForStat, resolveContext, unattendedKey } from '../lib/context.ts'
import type { Context, ContextFacts, EnvFacts, GitFacts, ProjectMeta } from '../lib/context.ts'
import { actionLabel, copyNotice, filesModel, paneModel, paneResources, progressSummary, renderFilesLines, renderLines, renderSvg, sortSummaries, specTitle, summaryLines } from '../lib/render.ts'
import type { FileAction, FileGroup, FileItem, FloorItem, FloorModel, FloorTask, PaneResource, PaneTaskContext, ProgressSummary, TermLine } from '../lib/render.ts'
import { parseEvents } from '../lib/status.ts'
import { foldRecord, isOpen, seedState, taskListRow } from '../lib/taskrecord.ts'
import type { TaskView } from '../lib/taskrecord.ts'
import { emptyState } from '../lib/types.ts'
import { effectiveLayout, specLocation } from '../lib/speclayout.ts'
import { answerArgs, itemPlan } from '../lib/inboxplan.ts'
import type { ItemPlan } from '../lib/inboxplan.ts'
import type { Adapter, BakeEvent, StageState } from '../lib/types.ts'
import { MtimeCache, parseSpecTitle, parseState, parseTaskRecord, readOnce } from '../lib/io.ts'
import type { LoadedAdapter } from '../lib/io.ts'
import { AdapterFiles, FloorCache, listDirs, modReader as io, probeEnv, probeGit, probeProject, probeRepoGit, sessionCwd, useFs } from './io.ts'

const PANE = 'bake'
const FLOOR_MS = 10_000

let adapter: Adapter | null = null
// Every valid adapter, so the floor draws each project with its own graph (§4.4). spec 2026-11-24-arch-restructure
// D4: read again on own events and floor rounds when the folder or a file's mtime moved.
const adapterFiles = new AdapterFiles()
let adapterList: LoadedAdapter[] = []
// Bumped when adapterList changes, so the floor redraws with the new graphs.
let adapterGen = 0
// spec 2026-11-24-arch-restructure I1, D3, D4: what mod's probe (mod/io.ts) gathered at start, and the context
// lib/context.ts resolveContext made from it. `key` is set for an unattended session (BAKE_PROJECT); `cwdGit` is
// probed only when the context is looked up by folder.
interface SessionFacts {
  cwd: string
  env: EnvFacts
  key: string | null
  project: { meta: ProjectMeta | null; repoPresent: boolean } | null
  keyGit: GitFacts | null
  cwdGit?: GitFacts | null
}
let facts: SessionFacts | null = null
let ctx: Context | null = null
// The repo roots when no context is known.
const NO_REPO = { cwdTop: null, mainRepo: null }
// spec 2026-11-24-arch-restructure D2, I8: every read that follows a file's mtime goes through these caches.
// A state file that is not a truthy JSON value counts as unreadable: the pane reads it again next time (D57).
const ownStates = new MtimeCache(io, (t) => {
  const v = parseState<Record<string, unknown>>(t)
  if (!v) throw new Error('empty state')
  return v
})
const ownRecords = new MtimeCache(io, parseTaskRecord)
const specTitles = new MtimeCache(io, parseSpecTitle)
const pickedRecords = new MtimeCache(io, parseTaskRecord)
// The floor's reads: spec titles, task records and JSON files (queue, status, state, inbox, project.json).
const floorTitles = new FloorCache(io, parseSpecTitle)
const floorRecords = new FloorCache(io, parseTaskRecord)
const floorJson = new FloorCache<any>(io, (t) => JSON.parse(t))
let skillName = 'bake'
let state: StageState = emptyState('unknown', 'unknown', 0)
let view: 'session' | 'floor' = 'session'
let placed = false
let floor: FloorModel = { tasks: [], items: [] }
let floorSig = ''
// $.clock.every gives a Timer ({ cancel }).
let stopFloor: { cancel: () => void } | null = null
let home = ''
// HOME, for `~` in copy notices (D54). Read always, not only when BAKE_HOME is unset.
let userHome = ''
let sessionId = 'unknown'
// An unattended session (BAKE_TASK_ID) stays bound through a new /bake, as in the hook.
let unattended = false
// D45: the task this session points at, the record's mtime when it was last read (the Files key), and what was read.
let taskId: string | null = null
let taskMtime = -2
let task: TaskView | null = null
let taskArchived = false
let seed = false
// D57: a project skill run with no task yet. The hook makes the task and names it in this session's state file,
// so on its own events the pane stats that one file and reads it only when its mtime moved.
let awaitTask = false
// D52: this session moved on after its task ended (a fix after the PR), so the pane draws this session.
let ownAfterEnd = false
// D54: the spec.md last read and the title taken from it (null: none found or not read).
let specPath = ''
let specText: string | null = null
// spec 2026-11-24-pane-workflow-docs D7, I2, I7: the Files list of a task, the repository root it was computed from,
// and what the last stat found per path. Made again only when the record's mtime moved (`key`) or on /bake-pane;
// drawing uses it as it is. One for the bound task, one for the picked task.
interface Docs {
  key: string
  id: string
  repo: string | null
  list: PaneResource[]
  exists: Record<string, boolean>
  taskFiles: TaskView['taskFiles']
}
let ownDocs: Docs | null = null
let pickedDocs: Docs | null = null
// D73: the pick list, read only when the person calls /bake-pane (null before that), and when it was read.
let pickList: ProgressSummary[] | null = null
let pickReadAt = 0
// D73: the task picked from that list, drawn view only: what was read and whether its folder is gone. Picking writes
// nothing and never changes taskId.
let picked: { id: string; project: string; view: TaskView | null; archived: boolean; spec: string | null } | null = null
// D109: the floor item opened in place, the options chosen for its questions, and a choice waiting for Confirm on a
// phone (D110).
let floorOpen: string | null = null
let floorChoices: Record<string, string> = {}
let floorConfirm: { key: string; label: string; args: string[] } | null = null
// What was last drawn, so a read record that draws the same does not redraw.
let drawnSig = ''
// Render log for checking a real surface from outside: on when $BAKE_HOME/.debug-render exists.
let renderLog: string[] | null = null

async function readJson($: any, path: string): Promise<any> {
  try {
    return JSON.parse(await $.fs.read(path))
  } catch {
    return null
  }
}

async function listNames($: any, dir: string, kind: 'file' | 'dir'): Promise<string[]> {
  try {
    const entries = await $.fs.list(dir)
    return entries.filter((x: { kind: string }) => x.kind === kind).map((x: { name: string }) => x.name).sort()
  } catch {
    return []
  }
}

async function mtime($: any, path: string): Promise<number> {
  try {
    return (await $.fs.stat(path)).mtimeMs
  } catch {
    return 0
  }
}

async function safe<T>(p: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await p()
  } catch {
    return fallback
  }
}

// $.env.get takes a literal name at the call site, so callers pass the read in.
async function envText(read: () => Promise<unknown>): Promise<string> {
  const v = await safe(read, undefined)
  return typeof v === 'string' ? v.trim() : ''
}

// spec 2026-11-24-arch-restructure I1, D3, D4: the session's context, by the rules node uses. An unattended session
// looks its project up by BAKE_PROJECT; when that finds nothing (or the session is interactive) the session cwd's
// git facts decide, as headless.guard falls back to its cwd.
async function sessionContext($: any): Promise<Context> {
  const f = facts!
  const common: ContextFacts = { cwd: f.cwd, base: f.cwd, env: f.env, git: null, adapters: adapterList }
  if (f.key) {
    const byKey = resolveContext({ ...common, git: f.keyGit, key: f.key, project: f.project })
    if (byKey) return byKey
  }
  if (f.cwdGit === undefined) f.cwdGit = await probeGit($, f.cwd)
  return resolveContext({ ...common, git: f.cwdGit })!
}

function useContext(c: Context): void {
  ctx = c
  home = c.home
  adapter = c.adapter
  skillName = adapter.skill ?? 'bake'
}

// Another project's context by its key (the floor, a task picked there). `project` is its project.json when the
// caller needs the repo; null when only the adapter is needed.
function keyContext(key: string, project: SessionFacts['project']): Context | null {
  const cwd = facts?.cwd ?? ''
  return resolveContext({ cwd, base: cwd, env: facts?.env ?? {}, git: null, adapters: adapterList, key, project })
}

function adapterOf(key: string): Adapter {
  return keyContext(key, null)?.adapter ?? effectiveAdapter(null, key)
}

async function loadProject($: any): Promise<void> {
  useFs($)
  const cwd = await sessionCwd($)
  const env = await probeEnv($)
  userHome = (env.HOME ?? '').trim()
  unattended = Boolean(await envText(() => $.env.get('BAKE_TASK_ID')))
  const key = unattended ? unattendedKey(env) : null
  let project: SessionFacts['project'] = null
  let keyGit: GitFacts | null = null
  if (key) {
    project = await probeProject((p) => readOnce(io, p, (t) => JSON.parse(t) as unknown), key, homeFor(env, cwd))
    if (project.repoPresent) keyGit = await probeRepoGit($, project.meta!.repo!)
  }
  facts = { cwd, env, key, project, keyGit }
  // Adapters are the person's data in $BAKE_HOME/adapters (or BAKE_ADAPTERS_DIR), as node reads them (D43).
  adapterList = (await adapterFiles.load(adaptersDirFor(env, cwd))).adapters
  useContext(await sessionContext($))
  sessionId = String(await safe(() => $.session.id(), 'unknown'))
  state = emptyState(sessionId, ctx!.key, Date.now())
  renderLog = (await safe(() => $.fs.exists(home + '/.debug-render'), false)) ? [] : null
  await logRender($, { event: 'start', project: ctx!.key, skill: skillName, surfaces: await safe(() => $.session.surfaces(), []) })
}

// spec 2026-11-24-arch-restructure D4 (5): on an own event or a floor round, the adapters are read again when their
// folder or a file moved. A change resolves the context again; a new key starts this session over in that project,
// as the hooks would now write there.
async function refreshAdapters($: any): Promise<void> {
  if (!facts) return
  useFs($)
  const r = await adapterFiles.load(adaptersDirFor(facts.env, facts.cwd))
  if (!r.changed) return
  adapterList = r.adapters
  adapterGen++
  const before = state.project
  useContext(await sessionContext($))
  ownDocs = null
  if (ctx!.key !== before) {
    state = emptyState(sessionId, ctx!.key, Date.now())
    await loadPointer($)
  }
}

async function logRender($: any, entry: Record<string, unknown>): Promise<void> {
  if (!renderLog) return
  renderLog.push(JSON.stringify({ at: Date.now(), ...entry }))
  await safe(() => $.fs.write(home + '/render.log', renderLog!.slice(-200).join('\n') + '\n'), undefined)
}

function taskRecord(id: string): string {
  return home + '/' + state.project + '/tasks/' + id + '/events.jsonl'
}

function point(id: string | null): void {
  seed = false
  taskId = id
  taskMtime = -2
  // A new pointer reads its record even when the mtime is the one read before.
  if (id) ownRecords.forget(taskRecord(id))
  task = null
  taskArchived = false
  ownAfterEnd = false
}

// At start: this session's state file, task_id and pending_task only (D18, D57). Nothing else under the project is read.
async function loadPointer($: any): Promise<void> {
  const st = await readJson($, home + '/' + state.project + '/state/' + sessionId + '.json')
  point(typeof st?.task_id === 'string' && st.task_id ? st.task_id : null)
  // A resumed project skill run that has no task yet keeps waiting for it (D57). A session with no state file
  // may be a fork: its first hook event writes the parent's task (D96).
  awaitTask = !taskId && (!st || (typeof st.pending_task === 'string' && st.pending_task !== ''))
}

// D57: while waiting, the own state file names the task the hook made. The hook and this pane see the same event
// in either order, so a file without pending_task does not end the wait; a task or a `bake task` result does.
async function awaitAutoTask($: any): Promise<void> {
  if (!awaitTask || taskId || unattended) return
  useFs($)
  const r = await ownStates.get(home + '/' + state.project + '/state/' + sessionId + '.json')
  if (!r.changed || !r.value) return
  const st = r.value
  if (typeof st.task_id === 'string' && st.task_id) {
    // A task just made keeps this session's stage (no seed). A fork starts from the record's last stage (D96).
    point(st.task_id)
    seed = typeof st.forked_from === 'string'
    awaitTask = false
  }
}

// On an own event: re-read the record only when its mtime moved. A missing task folder means it was
// archived: keep what was read, say archived, and let go of the pointer. A read error skips this round.
async function refreshTask($: any): Promise<void> {
  if (!taskId) return
  useFs($)
  const path = taskRecord(taskId)
  const r = await ownRecords.get(path)
  if (r.mtime === null) {
    // Not there (or a read error with nothing read yet, where the folder is there and this round is skipped).
    const folder = await safe(() => $.fs.exists(home + '/' + state.project + '/tasks/' + taskId), true)
    if (folder) return
    taskArchived = true
    taskId = null
    return
  }
  if (!r.changed || !r.value) return
  try {
    task = foldRecord(taskId, r.value.events)
    taskMtime = r.mtime
    if (seed && task.state) state = seedState(task, sessionId, state.project, Date.now())
    seed = false
  } catch {
    // try again on the next event
    ownRecords.forget(path)
  }
}

// spec 2026-11-24-pane-workflow-docs D7, F6: whether a path is there. Only a missing path (ENOENT) is absent; any
// other stat error counts as there, so the item is drawn as before.
async function present($: any, path: string): Promise<boolean> {
  try {
    await $.fs.stat(path)
    return true
  } catch (err) {
    return !/ENOENT|no such file/i.test(firstLine(err))
  }
}

// spec 2026-11-24-pane-workflow-docs D3, I3, F2 and spec 2026-11-24-arch-restructure D5, F9: the repository root spec
// paths are computed from: the record's repo while its stat is not null, then the session cwd's toplevel, then the
// main checkout (lib/context.ts repoFor).
async function repoOf($: any, v: TaskView): Promise<string | null> {
  useFs($)
  return repoForStat(ctx ?? NO_REPO, v.repo, io.stat)
}

function specsHome(): string {
  return home + '/' + state.project + '/specs'
}

// One spec's files with the given repository root: the adapter layout, or $BAKE_HOME/<project>/specs (spec
// 2026-11-12 D9; one function for every reader).
function specFile(specId: string, repo: string | null): string | null {
  return adapter ? (specLocation(adapter, specId, { repo, homeSpecs: specsHome() })?.spec ?? null) : null
}

// spec 2026-11-24-pane-workflow-docs D1, D7, I2, I7: the task's Files list and one stat per listed path. Nothing is
// listed and nothing but the stats is read. An error keeps the last list of this task, else the task record alone.
async function makeDocs($: any, prev: Docs | null, key: string, id: string, v: TaskView): Promise<Docs> {
  const taskDir = home + '/' + state.project + '/tasks/' + id
  try {
    const repo = await repoOf($, v)
    const list = paneResources(v, effectiveLayout(adapter!, specsHome()), { taskDir, specStatus: specsHome(), repo })
    const exists: Record<string, boolean> = {}
    for (const r of list) if (r.kind === 'path' && !(r.target in exists)) exists[r.target] = await present($, r.target)
    return { key, id, repo, list, exists, taskFiles: v.taskFiles }
  } catch {
    if (prev && prev.id === id) return { ...prev, key }
    const record: PaneResource = { label: 'Task record', kind: 'path', target: taskDir, group: 'task', role: 'record', pathKind: 'dir' }
    return { key, id, repo: repoFor(ctx ?? NO_REPO, null, null), list: [record], exists: {}, taskFiles: null }
  }
}

// D7: the bound task's list follows its record's mtime; /bake-pane (force) looks again.
async function refreshOwnDocs($: any, force: boolean): Promise<void> {
  if (!task || !taskId || taskArchived || !adapter) return
  const key = taskId + '@' + taskMtime
  if (!force && ownDocs?.key === key) return
  ownDocs = await makeDocs($, ownDocs, key, taskId, task)
}

// D53: the drawn task's Files. An archived task's folder is gone, so it has none; another project's picked task too.
function drawnDocs(): Docs | null {
  if (picked) return picked.view && !picked.archived && picked.project === state.project ? pickedDocs : null
  if (!task || !taskId || taskArchived) return null
  return ownDocs?.id === taskId ? ownDocs : null
}

// D54: the bound task's spec title. spec.md is read only when its path or mtime moved; a missing file
// leaves no title, a read error keeps the last one and reads again on the next event.
async function refreshSpec($: any): Promise<void> {
  if (!task || !taskId || taskArchived || !task.specId || !adapter) return
  useFs($)
  const path = specFile(task.specId, ownDocs?.id === taskId ? ownDocs.repo : repoFor(ctx ?? NO_REPO, null, null))
  if (!path) return
  if (path !== specPath) {
    // Another task (or the first look): the last title is not this spec's, and this one is read again.
    specPath = path
    specTitles.forget(path)
    specText = null
  }
  // The cache keeps the last title on a read error and drops it when the file is gone.
  specText = (await specTitles.get(path)).value
}

// What the pane draws: the task record while bound (or just archived), this session's own state otherwise.
// After the task ended, a stage this session moved to since is drawn instead of the frozen record (D52).
function drawn(): { state: StageState; ctx?: PaneTaskContext } {
  if (picked) return drawnPicked(picked)
  if (!task || (!taskId && !taskArchived)) return { state }
  const ctx: PaneTaskContext = {
    id: task.id,
    title: task.title,
    holder: task.holder,
    mine: task.holder === null || task.holder === sessionId,
    ended: task.ended?.reason ?? null,
    archived: taskArchived,
    spec: task.specId ? (specText ?? task.specId) : null,
  }
  if (task.ended && ownAfterEnd) return { state, ctx }
  return { state: task.state ? { ...task.state, project: state.project } : state, ctx }
}

// D73: a picked task is drawn from its own record: never mine, held by whoever holds it.
function drawnPicked(p: NonNullable<typeof picked>): { state: StageState; ctx: PaneTaskContext } {
  const v = p.view
  const ctx: PaneTaskContext = {
    id: p.id,
    title: v?.title ?? null,
    holder: v?.holder ?? null,
    mine: false,
    ended: v?.ended?.reason ?? null,
    archived: p.archived,
    spec: v?.specId ? (p.spec ?? v.specId) : null,
    picked: true,
  }
  const st = v?.state ? { ...v.state, project: p.project } : emptyState(sessionId, p.project, 0)
  return { state: st, ctx }
}

async function redraw($: any): Promise<void> {
  const d = drawn()
  const sig = JSON.stringify([d.state.stage, d.state.route, d.state.done, d.state.waiting, d.state.uncertain, d.state.actor, d.state.project, d.state.rework ?? null, d.state.rounds ?? {}, d.state.blocked ?? null, d.ctx ?? null, drawnDocs()?.list ?? [], drawnDocs()?.exists ?? {}])
  if (sig === drawnSig) return
  drawnSig = sig
  if (!placed && d.state.stage) {
    const res = await $.ui.open({ id: PANE, title: 'bake' })
    placed = Boolean(res && res.isPlaced)
    await logRender($, { event: 'open', placed, reason: res?.reason ?? null })
  }
  $.ui.invalidate('ui.render')
}

async function apply($: any, ev: BakeEvent | null): Promise<void> {
  if (!adapter) await loadProject($)
  if (!adapter) return
  await safe(() => refreshAdapters($), undefined)
  if (ev) {
    // Detection keeps running while bound, so this session's state is ready when the pointer goes.
    const r = detect(adapter, state, ev, Date.now())
    if (r.changed) state = r.state
    if (r.changed && task?.ended) ownAfterEnd = true
    // Same order as the hook (D45 §3.6): a new /bake entry lets go, then a `bake task` result binds or unbinds.
    if (r.rule?.reset && !unattended && (taskId || taskArchived)) point(null)
    else if (r.changed && taskArchived) point(null)
    if (r.rule?.reset && !unattended && adapter.skill) {
      awaitTask = true
      ownStates.forget(home + '/' + state.project + '/state/' + sessionId + '.json')
    }
    const bind = unattended ? undefined : taskBinding(ev)
    // D73: binding the picked task makes it this session's own; one task is not drawn in two views.
    if (bind !== undefined && picked && bind === picked.id) picked = null
    if (bind !== undefined) {
      point(bind)
      awaitTask = false
      // Like the hook, a receiving session continues from the record's last stage once it is read.
      seed = bind !== null
    }
  }
  await awaitAutoTask($)
  await refreshTask($)
  await refreshOwnDocs($, false)
  await refreshSpec($)
  await refreshPicked($)
  await redraw($)
}

// The spec title of a task in this project, read under the given repository root; null when unknown.
async function readSpecTitle($: any, specId: string | null, repo: string | null): Promise<string | null> {
  if (!specId || !adapter) return null
  return safe(async () => specTitle(String(await $.fs.read(specFile(specId, repo) ?? ''))), null)
}

// D73: on /bake-pane only, list this project's tasks/ once and summarize every other open task. A record that
// cannot be read is left out; a missing tasks/ gives an empty list.
async function loadPickList($: any): Promise<void> {
  if (!adapter) return
  const root = home + '/' + state.project + '/tasks'
  const list: ProgressSummary[] = []
  for (const id of await listNames($, root, 'dir')) {
    if (id === taskId) continue
    let text: string
    try {
      text = String(await $.fs.read(root + '/' + id + '/events.jsonl'))
    } catch {
      continue
    }
    const v = foldRecord(id, parseEvents(text).events)
    if (!isOpen(v)) continue
    list.push(progressSummary(adapter.graph, v, { project: state.project, skill: skillName, specTitle: v.specId ? await readSpecTitle($, v.specId, await repoOf($, v)) : null, fallbackTitle: null }))
  }
  pickList = sortSummaries(list)
  pickReadAt = Date.now()
}

// D73: the picked record is read when picked, then on this session's own events only when its mtime moved
// (D16, no timer). A missing folder means archived: keep what was read and stop reading.
async function refreshPicked($: any): Promise<void> {
  if (!picked || picked.archived) return
  useFs($)
  const path = pickedRecord(picked)
  const r = await pickedRecords.get(path)
  if (r.mtime === null) {
    // Not there (or a read error with nothing read yet, where the folder is there).
    const folder = await safe(() => $.fs.exists(home + '/' + picked!.project + '/tasks/' + picked!.id), true)
    if (!folder) picked.archived = true
    return
  }
  if (!r.changed || !r.value) return
  let v: TaskView
  try {
    v = foldRecord(picked.id, r.value.events)
  } catch {
    // try again on the next event
    pickedRecords.forget(path)
    return
  }
  picked.view = v
  try {
    if (picked.project === state.project) {
      // D7: the record moved, so its Files list and their stats are made again.
      pickedDocs = await makeDocs($, pickedDocs, picked.id + '@' + r.mtime, picked.id, v)
      picked.spec = await readSpecTitle($, v.specId, pickedDocs.repo)
    }
  } catch {
    // the record stays read
  }
}

function pickedRecord(p: { id: string; project: string }): string {
  return home + '/' + p.project + '/tasks/' + p.id + '/events.jsonl'
}

async function pick($: any, id: string, project = state.project, spec: string | null = null): Promise<void> {
  picked = { id, project, view: null, archived: false, spec }
  // A new pick reads its record even when the mtime is the one read before.
  pickedRecords.forget(pickedRecord(picked))
  pickedDocs = null
  await refreshPicked($)
  await redraw($)
}

async function unpick($: any): Promise<void> {
  picked = null
  await redraw($)
}

function clock(ms: number): string {
  const d = new Date(ms)
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
}

// D73: below the own view after /bake-pane: the pick list as buttons, my turn first. Each button is the
// summary's first line, with its second line dim beneath.
function pickTree($: any, el: any, terminal: boolean): unknown[] {
  if (pickList === null) return []
  const head = el.Text({ children: [pickList.length ? `Other open tasks · read ${clock(pickReadAt)}` : 'No other open tasks'], bold: true })
  const rows = pickList.map((s, i) => {
    const [first, second] = summaryLines(s, { project: false })
    const onPress = () => pick($, s.id)
    const button = terminal ? el.Button({ key: `pick-${i}`, onPress, children: [first.text] }) : el.Button({ key: `pick-${i}`, plain: true, label: first.text, onPress })
    return el.Box({ key: `pick-row-${i}`, flexDirection: 'column', children: [button, el.Text({ dimColor: true, children: ['  ' + second.text], wrap: 'truncate-end' })] })
  })
  return [el.Box({ key: 'pick-list', flexDirection: 'column', marginTop: terminal ? 0 : 'md', children: [head, ...rows] })]
}

function backButton($: any, el: any, terminal: boolean): unknown {
  const onPress = () => unpick($)
  return terminal ? el.Button({ key: 'pick-back', onPress, children: ['← This session'] }) : el.Button({ key: 'pick-back', plain: true, label: '← This session', onPress })
}

// D109: back from a task opened on the floor.
function floorBack($: any, el: any, terminal: boolean): unknown {
  const onPress = () => {
    picked = null
    $.ui.invalidate('ui.render')
  }
  return terminal ? el.Button({ key: 'floor-back', onPress, children: ['← Floor'] }) : el.Button({ key: 'floor-back', plain: true, label: '← Floor', onPress })
}

function toolInput(e: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(e)) {
    if (k === 'tool' || k === 'tool_use_id' || k === 'agentId') continue
    out[k] = v
  }
  return out
}

async function loadFloor($: any): Promise<{ model: FloorModel; sig: string }> {
  useFs($)
  await safe(() => refreshAdapters($), undefined)
  const tasks: FloorTask[] = []
  const items: FloorItem[] = []
  const sig: number[] = [adapterGen]
  // spec 2026-11-24-arch-restructure D4: `adapters` holds adapter files, not a project (lib/context.ts projectNames).
  for (const project of projectNames(await listDirs($, home))) {
    const root = home + '/' + project
    // This session's project is its own context; another is looked up by key, as tick does (resolveContext).
    const mine = project === state.project ? ctx : null
    const own = mine ? mine.adapter : adapterOf(project)
    const skill = own.skill ?? 'bake'
    // Where a spec of this project is: its adapter layout, else $BAKE_HOME/<project>/specs. A layout inside the
    // repository takes the root lib/context.ts repoFor picks: the record's repo while its stat is not null, then the
    // context's cwd toplevel and main checkout; for another project that is its project.json `repo` when on disk
    // (read once per round and only when needed). Unknown: null, so the spec id is drawn (spec 2026-11-12 D9).
    let other: Context | null | undefined
    const specFileOf = async (v: TaskView): Promise<string | null> => {
      const base = { repo: null, homeSpecs: root + '/specs' }
      const direct = specLocation(own, v.specId!, base)
      if (direct) return direct.spec
      if (!mine && other === undefined) other = keyContext(project, await probeProject((p) => floorJson.get(p), project, home))
      const repo = await repoForStat(mine ?? other ?? NO_REPO, v.repo, io.stat)
      return repo ? specLocation(own, v.specId!, { ...base, repo })?.spec ?? null : null
    }
    for (const d of ['queue', 'tasks', 'inbox', 'state', 'answers']) sig.push(await mtime($, root + '/' + d))
    const answered = new Set((await listNames($, root + '/answers', 'file')).map((n) => n.replace(/\.json$/, '')))
    const ids = new Set<string>((await listNames($, root + '/queue', 'file')).map((n) => n.replace(/\.json$/, '')))
    for (const d of await listNames($, root + '/tasks', 'dir')) ids.add(d)
    for (const id of ids) {
      const dir = root + '/tasks/' + id
      // An appended line moves the file's mtime, not the folder's (D45).
      sig.push(await mtime($, dir), await mtime($, dir + '/events.jsonl'))
      const req = await floorJson.get(root + '/queue/' + id + '.json')
      const st = await floorJson.get(dir + '/status.json')
      const events = ((await floorRecords.get(dir + '/events.jsonl')) ?? parseEvents('')).events
      const view = foldRecord(id, events)
      // D105: the same row as `bake tasks`: listed until it ends, is merged or archived (결정10).
      const row = taskListRow(id, view, st, req)
      if (!row.listed) continue
      // The stage comes from the record's last `stage` line; a record without one falls back to the state
      // file of the last session that started the task.
      let stage: string | null = view.state?.stage ?? null
      let waiting = view.state?.waiting ?? false
      let drawnView = view
      if (!view.state) {
        let session: string | null = null
        for (const ev of events) if (ev.type === 'started' && typeof ev.session_id === 'string') session = ev.session_id
        const ss = session ? await floorJson.get(root + '/state/' + session + '.json') : null
        stage = ss?.stage ?? null
        waiting = ss?.waiting === true
        if (session && typeof ss?.stage === 'string') {
          drawnView = {
            ...view,
            state: {
              ...emptyState(session, project, 0),
              stage: ss.stage,
              route: typeof ss.route === 'string' ? ss.route : null,
              done: Array.isArray(ss.done) ? ss.done : [],
              waiting,
              uncertain: ss.uncertain === true,
              blocked: typeof ss.blocked === 'string' && ss.blocked ? ss.blocked : null,
            },
          }
        }
      }
      const status = row.status
      const specPath = view.specId ? await specFileOf(view) : null
      // spec.md is read only when its path is new or its mtime moved; a missing or unreadable file gives null (the
      // spec id is drawn) and is looked at again next round (FloorCache).
      const title = specPath ? await floorTitles.get(specPath) : null
      const summary = progressSummary(own.graph, drawnView, { project, skill, specTitle: title, fallbackTitle: typeof req?.title === 'string' ? req.title : null })
      tasks.push({ id, project, title: row.title, status, stage, holder: view.holder ? view.holder.slice(0, 8) : null, mode: view.mode, waiting, summary })
    }
    for (const name of await listNames($, root + '/inbox', 'file')) {
      const id = name.replace(/\.json$/, '')
      if (answered.has(id)) continue
      const it = await floorJson.get(root + '/inbox/' + name)
      if (it) items.push({ id, project, kind: it.kind, blocking: Boolean(it.blocking), title: it.title, body: typeof it.body === 'string' ? it.body : '', task_id: typeof it.task_id === 'string' ? it.task_id : null, questions: Array.isArray(it.questions) ? it.questions : undefined, details: it.details && typeof it.details === 'object' ? it.details : undefined })
    }
  }
  return { model: { tasks, items }, sig: sig.join(',') + '|' + tasks.length + '|' + items.length }
}

async function refreshFloor($: any): Promise<void> {
  const r = await loadFloor($)
  if (r.sig === floorSig) return
  floorSig = r.sig
  floor = r.model
  $.ui.invalidate('ui.render')
}

function startFloor($: any): void {
  if (stopFloor) return
  stopFloor = $.clock.every(FLOOR_MS, () => {
    void refreshFloor($)
  })
}

function endFloor(): void {
  if (stopFloor) stopFloor.cancel()
  stopFloor = null
}

function textLines(Text: any, lines: TermLine[]): unknown[] {
  return lines.map((l) =>
      Text({
        children: [l.text],
        ...(l.color ? { color: l.color } : {}),
        ...(l.bold ? { bold: true } : {}),
        ...(l.dim ? { dimColor: true } : {}),
        wrap: 'truncate-end',
      }),
    )
}

// D54: copy the resource's text and toast what happened. A thrown copy counts as failed; a thrown toast is
// ignored. The clipboard gets the absolute path; only the notice shortens HOME to `~`.
async function copyResource($: any, r: PaneResource, surface: unknown): Promise<void> {
  let result: { isCopied: boolean; reason?: string }
  try {
    result = await $.ui.copy({ text: r.target, surface })
  } catch {
    result = { isCopied: false, reason: 'error' }
  }
  try {
    $.ui.toast(copyNotice(r, result, userHome))
  } catch {
    // the copy result stands
  }
}

// D53: a web page is a Link everywhere. A local path is a file:// Link in the terminal; remote surfaces open
// only https, so there it is a Button that copies the path. A branch is copied everywhere.
// D54: the terminal keeps its list; remote surfaces draw each resource as a round chip (badge, name, dim
// meta, and on hover a copy icon and, for a PR, an open link), wrapped in a spaced row.
// spec 2026-11-24-pane-workflow-docs D6, F7, F8 (replaces D112): on the Mac, a file opens in its default application
// (`open`) or is revealed in Finder (`open -R`); a folder shows in Finder (`open` on the folder). The toast says which,
// or why it could not; the pane state stays. A press from a phone does nothing: the window would open where no one
// sees it (D110, I6).
type OpenAction = 'open' | 'reveal' | 'finder'
const OPEN_DONE: Record<OpenAction, (label: string) => string> = {
  open: (l) => `Opened ${l}`,
  reveal: (l) => `Revealed ${l}`,
  finder: (l) => `Showed ${l} in Finder`,
}

async function openResource($: any, r: PaneResource, action: OpenAction, press: any): Promise<void> {
  if (press?.surface === 'mobile') return
  let text: string
  try {
    const res = await $.process.run(action === 'reveal' ? ['open', '-R', r.target] : ['open', r.target])
    text = res.exitCode === 0 ? OPEN_DONE[action](r.label) : `Could not open ${r.label} (${String(res.stderr || res.stdout || `exit ${res.exitCode}`).trim().split('\n')[0]})`
  } catch (err) {
    text = `Could not open ${r.label} (${firstLine(err)})`
  }
  try {
    $.ui.toast(text)
  } catch {
    // the open stands
  }
}

// spec 2026-11-24-pane-workflow-docs D6, D14: the actions drawn as their own buttons. `finder` runs `open` on the folder.
const OPENS: FileAction[] = ['open', 'reveal', 'finder']
const opens = (a: FileAction): a is OpenAction => OPENS.includes(a)

// spec 2026-11-24-pane-workflow-docs D4, D7, D11, D14: the Files list from filesModel, in groups with a header and a
// count. A press on the name runs the item's primary action (D14 (3)): a file opens, a folder shows in Finder, a branch
// copies, a PR is a Link, and on a phone or for a missing path it copies. The terminal draws renderFilesLines rows: a
// path that is there is a file:// Link (the terminal opens it as `open` does, so it is the same primary action), then
// the open actions as text buttons. Remote surfaces draw one round chip per item (badge, marks, name, dim meta, and on
// hover the actions with words). A path the last stat did not find is dim with `not yet` and only copies (D7).
function filesTree($: any, el: any, terminal: boolean, groups: FileGroup[]): unknown[] {
  if (!groups.length) return []
  const copy = (r: PaneResource) => (press: any) => copyResource($, r, press.surface)
  const run = (item: FileItem, a: FileAction) => (press: any) => (opens(a) ? openResource($, item.resource, a, press) : copyResource($, item.resource, press.surface))
  const openers = (item: FileItem, i: number) =>
    item.actions.filter(opens).map((a) => el.Button({ key: `${a}-${i}`, plain: true, label: actionLabel(a, terminal), onPress: run(item, a) }))
  // The name: a Link for a web page, else a Button that runs the primary action.
  const nameOf = (item: FileItem, key: string, label: string) =>
    item.primary === 'link'
      ? el.Link({ key, href: item.resource.target, label })
      : terminal && opens(item.primary) && item.resource.kind === 'path'
        ? el.Link({ key, href: 'file://' + item.resource.target, label })
        : el.Button({ key, plain: true, label, ...(item.missing ? { dimColor: true } : {}), onPress: run(item, item.primary) })
  if (terminal) {
    // The row text without the open actions: those are drawn as Buttons beside it.
    const lines = renderFilesLines(groups.map((g) => ({ ...g, items: g.items.map((it) => ({ ...it, actions: it.actions.filter((a) => !OPENS.includes(a)) })) })))
    const rows: unknown[] = [el.Text({ children: ['Files'], bold: true })]
    let n = 0
    let i = 0
    for (const g of groups) {
      rows.push(...textLines(el.Text, [lines[n++]]))
      for (const item of g.items) {
        const line = lines[n++]
        const name = nameOf(item, `resource-${i}`, line.text)
        const buttons = openers(item, i)
        rows.push(buttons.length ? el.Box({ key: `row-${i}`, flexDirection: 'row', gap: 1, children: [name, ...buttons] }) : name)
        i++
      }
    }
    return rows
  }
  const children: unknown[] = []
  let i = 0
  for (const g of groups) {
    children.push(el.Box({ key: `group-${g.id}`, flexDirection: 'row', gap: 'xs', children: [el.Text({ bold: true, children: [g.title] }), el.Text({ dimColor: true, children: [String(g.count)] })] }))
    for (const item of g.items) {
      const r = item.resource
      const c = item.chip
      const name = nameOf(item, `resource-${i}`, c.title)
      const actions = [...openers(item, i), el.Button({ key: `copy-${i}`, plain: true, label: actionLabel('copy'), onPress: copy(r) })]
      if (r.kind === 'url') actions.push(el.Link({ key: `link-${i}`, href: r.target, label: actionLabel('link') }))
      const marks = [
        ...(item.current ? [el.Text({ bold: true, color: c.tone, children: ['●'] })] : []),
        ...(item.done ? [el.Text({ color: 'green', children: ['✓'] })] : []),
      ]
      children.push(
        el.Box({
          key: `chip-${i}`,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 'sm',
          paddingX: 1,
          paddingY: 0,
          borderStyle: 'round',
          // A dim border vanished on a dark Desktop theme; gray stays visible at rest (A61).
          borderColor: 'gray',
          hover: { borderColor: c.tone },
          children: [
            // A coloured Text, not a bordered Box: a Desktop draws a bordered badge taller than the line (A61).
            el.Text({ color: c.tone, weight: 'semibold', children: [c.badge] }),
            ...marks,
            name,
            el.Text({ dimColor: true, children: [[c.meta, item.missing ? 'not yet' : ''].filter(Boolean).map((t) => '· ' + t).join(' ')] }),
            el.Box({ display: 'none', hover: { display: 'flex' }, flexDirection: 'row', gap: 'xs', children: actions }),
          ],
        }),
      )
      i++
    }
  }
  return [
    el.Box({
      flexDirection: 'column',
      marginTop: 'md',
      children: [
        el.Text({ children: ['Files'], bold: true }),
        // A list, one chip per line as wide as the pane (A61).
        el.Box({ key: 'files-list', flexDirection: 'column', alignItems: 'stretch', gap: 'xs', marginTop: 'xs', children }),
      ],
    }),
  ]
}

// D109: run one bake command through node and the plugin's own bin/bake.ts, toast its first line, and read the
// floor again at once. bake writes; the floor never does (D20).
async function runBake($: any, args: string[]): Promise<void> {
  let text: string
  try {
    const r = await $.process.run(["node", $.plugin.root + "/bin/bake.ts", ...args], { timeoutMs: 120_000 })
    const outText = String(r.stdout ?? '').trim() || String(r.stderr ?? '').trim()
    text = (r.exitCode === 0 ? '' : 'bake failed: ') + (outText.split('\n')[0] || (r.exitCode === 0 ? 'done' : `exit ${r.exitCode}`))
  } catch (err) {
    text = `bake failed: ${firstLine(err)}`
  }
  try {
    $.ui.toast(text)
  } catch {
    // the command's result stands
  }
  floorOpen = null
  floorChoices = {}
  floorConfirm = null
  floorSig = ''
  await refreshFloor($)
  $.ui.invalidate('ui.render')
}

// D110: a press from a phone waits for Confirm on the Mac; other screens are the Mac's own.
async function act($: any, press: any, key: string, label: string, args: string[]): Promise<void> {
  if (press?.surface === 'mobile') {
    floorConfirm = { key, label, args }
    $.ui.invalidate('ui.render')
    return
  }
  await runBake($, args)
}

function itemKey(i: FloorItem): string {
  return `${i.project}/${i.id}`
}

function planOf(i: FloorItem): ItemPlan {
  return itemPlan({ id: i.id, project: i.project, kind: i.kind, title: i.title, body: i.body ?? '', task_id: i.task_id ?? null, questions: i.questions, details: i.details })
}

// The opened item: its body, the recommendation, a row of options per question, and its actions.
function itemDetail($: any, el: any, i: FloorItem, surface: string): unknown[] {
  const key = itemKey(i)
  const plan = planOf(i)
  const out: unknown[] = []
  const body = (i.body ?? '').split('\n').filter((l) => l.trim()).slice(0, 8)
  for (const [n, l] of body.entries()) out.push(el.Text({ key: `body-${key}-${n}`, dimColor: true, children: ['    ' + l], wrap: 'truncate-end' }))
  const rec = plan.questions.length ? plan.questions.map((q) => q.recommended).join(', ') : plan.actions.find((a) => a.recommended)?.label
  if (rec) out.push(el.Text({ key: `rec-${key}`, children: [`    Recommended: ${rec}${plan.reason ? ` · ${plan.reason}` : ''}`], wrap: 'truncate-end' }))
  if (floorConfirm?.key === key) {
    const c = floorConfirm
    out.push(el.Box({ key: `confirm-row-${key}`, flexDirection: 'row', gap: 'sm', children: [
      el.Button({ key: `confirm-${key}`, label: `Confirm on the Mac: ${c.label}`, variant: 'primary', onPress: () => runBake($, c.args) }),
      el.Button({ key: `cancel-${key}`, label: 'Cancel', onPress: () => { floorConfirm = null; $.ui.invalidate('ui.render') } }),
    ] }))
    return out
  }
  for (const [qi, q] of plan.questions.entries()) {
    if (plan.questions.length > 1) out.push(el.Text({ key: `q-${key}-${qi}`, children: ['    ' + q.question], wrap: 'truncate-end' }))
    const buttons = q.options.map((o, oi) => {
      const chosen = floorChoices[q.question] === o
      return el.Button({
        key: `choice-${key}-${qi}-${oi}`,
        label: (chosen ? '✓ ' : '') + o,
        ...(o === q.recommended ? { variant: 'primary' } : {}),
        onPress: (press: any) => {
          floorChoices = { ...floorChoices, [q.question]: o }
          if (plan.questions.length === 1) return act($, press, key, o, answerArgs(i, floorChoices))
          $.ui.invalidate('ui.render')
        },
      })
    })
    out.push(el.Box({ key: `choices-${key}-${qi}`, flexDirection: 'row', flexWrap: 'wrap', gap: 'sm', children: buttons }))
  }
  if (plan.questions.length > 1) {
    const ready = plan.questions.every((q) => floorChoices[q.question])
    if (ready) out.push(el.Button({ key: `send-${key}`, label: 'Send', variant: 'primary', onPress: (press: any) => act($, press, key, 'Send', answerArgs(i, floorChoices)) }))
  }
  const actions = plan.actions
    .map((a, ai) => ({ a, ai }))
    .filter(({ a }) => !(a.mac && surface === 'mobile'))
    .map(({ a, ai }) => {
      const k = `action-${key}-${ai}`
      if (a.link) return el.Link({ key: k, href: a.link, label: a.label })
      return el.Button({ key: k, label: a.label, ...(a.recommended ? { variant: 'primary' } : {}), onPress: (press: any) => (a.args ? act($, press, key, a.label, a.args) : (floorOpen = null, $.ui.invalidate('ui.render'))) })
    })
  if (actions.length) out.push(el.Box({ key: `actions-${key}`, flexDirection: 'row', flexWrap: 'wrap', gap: 'sm', children: actions }))
  return out
}

// D109: the floor as Box/Text/Button on every screen. A task row opens that task; an item row opens its plan.
function floorTree($: any, el: any, surface: string): unknown {
  const rows: unknown[] = [el.Text({ key: 'floor-head', children: ['factory floor'], bold: true })]
  if (!floor.tasks.length) rows.push(el.Text({ key: 'floor-none', dimColor: true, children: ['  no tasks'] }))
  for (const s of sortSummaries(floor.tasks.map((t) => t.summary))) {
    const t = floor.tasks.find((x) => x.summary === s)!
    const [head, sub] = summaryLines(s, { project: true })
    const label = el.Text({ children: ['  ' + head.text], ...(head.color ? { color: head.color } : {}), ...(head.bold ? { bold: true } : {}), wrap: 'truncate-end' })
    rows.push(el.Button({ key: `task-${t.project}/${t.id}`, plain: true, onPress: () => pick($, t.id, t.project, s.title ?? null), children: [label] }))
    rows.push(el.Text({ dimColor: true, children: [`    ${sub.text} · ${t.status}${t.mode === 'unattended' ? ' · unattended' : ''}`], wrap: 'truncate-end' }))
  }
  const blocking = floor.items.filter((i) => i.blocking)
  const other = floor.items.filter((i) => !i.blocking)
  rows.push(el.Text({ key: 'inbox-head', children: [`inbox: ${blocking.length} blocking, ${other.length} other`], bold: true }))
  for (const i of [...blocking, ...other]) {
    const key = itemKey(i)
    const line = `  ${i.blocking ? '!' : '·'} ${key}  ${i.kind}: ${i.title}`
    const label = el.Text({ children: [line], ...(i.blocking ? { color: 'yellow', bold: true } : {}), wrap: 'truncate-end' })
    rows.push(el.Button({ key: `item-${key}`, plain: true, onPress: () => {
      floorOpen = floorOpen === key ? null : key
      floorChoices = {}
      floorConfirm = null
      $.ui.invalidate('ui.render')
    }, children: [label] }))
    if (floorOpen === key) rows.push(...itemDetail($, el, i, surface))
  }
  return el.Box({ flexDirection: 'column', children: rows })
}

function firstLine(err: unknown): string {
  return String(err instanceof Error ? err.message : err).split('\n')[0]
}

// A pane failure never blocks the prompt, the tool call or the close: pass the event on, or keep the result
// next already gave (mods events: "Handle a hook that fails").
const passOn = async (_$: any, e: any, next: any) => next(e)

export function register(on: any): void {
  on('session.start', async ($: any, e: any, next: any) => {
    await $.command.register({ name: 'bake-pane', description: 'Show the bake workflow pane for this session', immediate: true })
    await $.command.register({ name: 'bake-floor', description: 'Show every bake task and the inbox (factory floor)', immediate: true })
    await safe(async () => {
      await loadProject($)
      await loadPointer($)
      await apply($, null)
    }, undefined)
    return next(e)
  })

  // D54: each command answers one line, so the transcript says what happened (opened, waiting, failed).
  on('command.run', { command: 'bake-pane' }, async ($: any) => {
    try {
      view = 'session'
      endFloor()
      picked = null
      await safe(() => refreshTask($), undefined)
      // D7: /bake-pane looks at every listed path again.
      await safe(() => refreshOwnDocs($, true), undefined)
      await safe(() => refreshSpec($), undefined)
      // D73: the only place the session view lists tasks/.
      await safe(() => loadPickList($), undefined)
      if (pickList === null) {
        pickList = []
        pickReadAt = Date.now()
      }
      const res = await $.ui.open({ id: PANE, title: 'bake' })
      placed = Boolean(res && res.isPlaced)
      $.ui.invalidate('ui.render')
      return { text: placed ? 'bake pane opened' : `bake pane is waiting for room (${res?.reason ?? 'unknown'})` }
    } catch (err) {
      return { text: `bake pane could not open: ${firstLine(err)}` }
    }
  })

  on('command.run', { command: 'bake-floor' }, async ($: any) => {
    try {
      view = 'floor'
      floorSig = ''
      await refreshFloor($)
      startFloor($)
      const res = await $.ui.open({ id: PANE, title: 'bake floor' })
      placed = Boolean(res && res.isPlaced)
      $.ui.invalidate('ui.render')
      if (!placed) return { text: `bake floor is waiting for room (${res?.reason ?? 'unknown'})` }
      return { text: `bake floor opened: ${floor.tasks.length} tasks, ${floor.items.length} inbox items` }
    } catch (err) {
      return { text: `bake floor could not open: ${firstLine(err)}` }
    }
  })

  on('prompt.submit', async ($: any, e: any, next: any) => {
    await apply($, e.origin?.kind === 'composer' && typeof e.text === 'string' ? { kind: 'prompt', text: e.text } : null)
    return next(e)
  }).catch(passOn)

  on('tool.call', async ($: any, e: any, next: any) => {
    if (e.agentId) return next(e)
    const input = toolInput(e)
    await apply($, { kind: 'tool', phase: 'pre', tool: String(e.tool), input })
    if (e.tool !== 'AskUserQuestion' && e.tool !== 'Bash') return next(e)
    // Spike S2: next(e) returns when the person has answered. For Bash the result can show that a pull
    // request opened (stage.ts postInput).
    const result = await next(e)
    await apply($, { kind: 'tool', phase: 'post', tool: String(e.tool), input: e.tool === 'Bash' ? postInput(input, result) : input })
    return result
  }).catch(passOn)

  on('turn.complete', async ($: any, e: any, next: any) => {
    if (view === 'floor') await refreshFloor($)
    else if (!e.agentId) await safe(() => apply($, null), undefined)
    return next(e)
  })

  on('ui.close', async ($: any, e: any, next: any) => {
    if (e.id === PANE) {
      placed = false
      endFloor()
      view = 'session'
      picked = null
    }
    return next(e)
  }).catch(passOn)

  on('ui.render', { component: 'Pane' }, async ($: any, e: any, next: any) => {
    if (e.requestId !== PANE) return next(e)
    const el = $.ui.resolve(e)
    const { Box, Text, Svg } = el
    const graphical = e.surface === 'desktop' || e.surface === 'vscode'
    const width = Math.max(260, Math.min(520, ((e.props?.bodyColumns as number) ?? 40) * 8))
    const drawSvg = graphical && Boolean(Svg)
    if (view === 'floor' && !picked) {
      await logRender($, { surface: e.surface, view, kind: 'tree', tasks: floor.tasks.length, items: floor.items.length })
      return floorTree($, el, String(e.surface))
    }
    if (!adapter) return Text({ children: ['bake: no project yet'] })
    const d = drawn()
    // A task picked on the floor may be another project's: draw it with that project's graph.
    const own = picked && picked.project !== state.project ? adapterOf(picked.project) : adapter
    const model = paneModel(own.graph, d.state, own.skill ?? 'bake', d.ctx)
    await logRender($, { surface: e.surface, view, kind: drawSvg ? 'svg' : 'lines', project: d.state.project, stage: d.state.stage, waiting: d.state.waiting, route: d.state.route, task: d.ctx?.id ?? null })
    const cols = Math.max(24, (e.props?.bodyColumns as number) ?? 48)
    const docs = drawnDocs()
    // spec 2026-11-24-pane-workflow-docs D11: a remote surface folds task files; the stage marks the current documents.
    const groups = docs ? filesModel(docs.list, { surface: String(e.surface), stage: d.state.stage, exists: docs.exists, taskFiles: docs.taskFiles }) : []
    const files = groups.flatMap((g) => g.items.map((it) => it.resource))
    const lines = renderLines(model, cols)
    // D73: a picked task gets a way back on top; the own view gets the pick list below.
    const top = picked ? [view === 'floor' ? floorBack($, el, !drawSvg) : backButton($, el, !drawSvg)] : []
    const below = picked ? [] : pickTree($, el, !drawSvg)
    if (drawSvg) {
      const alt = lines.map((l) => l.text).join('\n') + (files.length ? `\nFiles: ${files.map((f) => f.label).join(', ')}` : '')
      const svg = Svg({ source: renderSvg(model, width), alt })
      if (!files.length && !top.length && !below.length) return svg
      return Box({ flexDirection: 'column', children: [...top, svg, ...filesTree($, el, false, groups), ...below] })
    }
    return Box({ flexDirection: 'column', children: [...top, ...textLines(Text, lines), ...(files.length ? [Text({ children: [''] })] : []), ...filesTree($, el, true, groups), ...(below.length ? [Text({ children: [''] }), ...below] : [])] })
  })
}
