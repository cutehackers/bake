// spec 2026-11-24-arch-restructure D11, I6, F3: the effects side of the pane. `send` runs a Msg through state.ts
// reduce, keeps the State it returns, runs the effects in order and sends each result back as a Msg. An effect never
// throws: an exception becomes a `failed` Msg, reduce keeps the State, and a pass goes on from its next step, so a
// queued pass never waits forever. Every UI call of mod is here; file and process calls are in mod/io.ts.
//
// What lives across events is one Runtime value that register.ts makes per register() call: the State, the session's
// reader and caches (MtimeCache, FloorCache, AdapterFiles), the floor timer, and the handlers waiting for a pass.
// The floor's 10 s timer belongs here: it runs while state.view is 'floor' and stops when the view leaves the floor
// (reduce never starts a timer, I6). An effect that awaits a Claude Code call (ui open, ui copy, process run)
// waits as long as that call does, as before: no timeout is added (bake runs keep their 120 s, mod/io.ts runBake).
// `$` is passed to plain functions only (the mod loader refuses `$` as a method argument).

import { effectiveAdapter } from '../lib/adapter.ts'
import { adaptersDirFor, homeFor, projectNames, repoForStat, resolveContext, unattendedKey } from '../lib/context.ts'
import type { Context, ContextFacts } from '../lib/context.ts'
import { paneResources } from '../lib/view/files.ts'
import { specFacts, specIdOf } from '../lib/view/specfacts.ts'
import type { PaneSpecFacts } from '../lib/view/pane.ts'
import { progressSummary } from '../lib/view/summary.ts'
import type { ProgressSummary } from '../lib/view/summary.ts'
import { inboxItem } from '../lib/view/floor.ts'
import type { FloorItem, FloorTask } from '../lib/view/floor.ts'
import { isOpen, taskListRow } from '../lib/record/fold.ts'
import type { TaskView } from '../lib/record/fold.ts'
import { restoredStage } from '../lib/record/progress.ts'
import { RECORD_FILE, recordPath, taskFolder } from '../lib/record/files.ts'
import { effectiveLayout, specFileCandidates, specLocation } from '../lib/speclayout.ts'
import { firstSpecValue, loadSpecTitle, MtimeCache, parseGitHead, parseSpecTitle, parseState, parseTaskRecord, readOnce } from '../lib/io.ts'
import type { LoadedAdapter } from '../lib/io.ts'
import type { Adapter } from '../lib/types.ts'
import { FLOOR_MS, initialState, PANE, reduce } from './state.ts'
import type { Docs, Effect, Msg, SessionFacts, State } from './state.ts'
import {
  AdapterFiles,
  InboxFiles,
  createIo,
  exists,
  firstLine,
  FloorCache,
  listDirs,
  listNames,
  mtimeOf,
  openPath,
  present,
  probeEnv,
  probeGit,
  probeProject,
  probeRepoGit,
  probeUnattended,
  runBake,
  sessionCwd,
  useFs,
  writeText,
} from './io.ts'
import type { ModIo } from './io.ts'

// spec 2026-11-24-arch-restructure D2, I8: every read that follows a file's mtime goes through these caches.
interface Caches {
  adapterFiles: AdapterFiles
  // D128 D8: this project's inbox for the session's own view.
  inbox: InboxFiles
  // A state file that is not a truthy JSON value counts as unreadable: the pane reads it again next time (D57).
  ownStates: MtimeCache<Record<string, unknown>>
  ownRecords: MtimeCache<ReturnType<typeof parseTaskRecord>>
  pickedRecords: MtimeCache<ReturnType<typeof parseTaskRecord>>
  // D128 D7: the bound task's spec file, read once per mtime: its title now, its facts on first use (they need the path).
  specTexts: MtimeCache<SpecRead>
  // D121: the session folder's git HEAD.
  heads: MtimeCache<string | null>
  // The floor's reads: spec titles, task records and JSON files (queue, status, state, inbox, project.json).
  floorTitles: FloorCache<string | null>
  floorRecords: FloorCache<ReturnType<typeof parseTaskRecord>>
  floorJson: FloorCache<any>
}

// How the last pane open went, for the /bake-pane and /bake-floor reply.
type Opened = { placed: boolean; reason: string | null } | { error: string }

// D128 D7: one read of a spec file. facts stays undefined until the first pass that needs them works them out.
interface SpecRead {
  text: string
  title: string | null
  facts: PaneSpecFacts | null | undefined
}

export interface Runtime {
  state: State
  io: ModIo
  caches: Caches
  // Handlers waiting for a pass to end, by its seq (`pass-done`).
  waiters: Map<number, () => void>
  // The floor timer ($.clock.every gives a Timer: { cancel }); `on` while it runs.
  timer: { on: boolean; handle: { cancel?: () => void } | null }
  opened: Opened | null
  // The first line of the last effect that threw.
  lastError: string | null
}

export function createRuntime(): Runtime {
  const io = createIo()
  const r = io.reader
  return {
    state: initialState(),
    io,
    caches: {
      adapterFiles: new AdapterFiles(io),
      inbox: new InboxFiles(io),
      ownStates: new MtimeCache(r, (t) => {
        const v = parseState<Record<string, unknown>>(t)
        if (!v) throw new Error('empty state')
        return v
      }),
      ownRecords: new MtimeCache(r, parseTaskRecord),
      pickedRecords: new MtimeCache(r, parseTaskRecord),
      specTexts: new MtimeCache(r, (t): SpecRead => ({ text: t, title: parseSpecTitle(t), facts: undefined })),
      heads: new MtimeCache(r, parseGitHead),
      floorTitles: new FloorCache(r, parseSpecTitle),
      floorRecords: new FloorCache(r, parseTaskRecord),
      floorJson: new FloorCache<any>(r, (t) => JSON.parse(t)),
    },
    waiters: new Map(),
    timer: { on: false, handle: null },
    opened: null,
    lastError: null,
  }
}

// --- sending ---

// Sends one Msg from a Claude Code event or a press. It returns when the effects it set off are done and, when it
// started a pass, when that pass ended. It never throws. With `queued: 'go-on'` (the Claude Code events that pass the
// event on with next(e)), a pass that had to queue behind another is not waited for: the prompt, the tool call and
// the turn go on, as they did when each handler ran its own refresh, and the queued pass still draws the pane later.
export async function send($: any, rt: Runtime, m: Msg, opts: { queued?: 'wait' | 'go-on' } = {}): Promise<void> {
  const wasBusy = rt.state.busy
  const before = rt.state.seq
  let out: { state: State; effects: Effect[] }
  try {
    out = reduce(rt.state, m)
  } catch (err) {
    // The State stays as it was and no pass started.
    rt.lastError = firstLine(err)
    return
  }
  rt.state = out.state
  const seq = rt.state.seq !== before ? rt.state.seq : null
  const ended = seq === null ? null : new Promise<void>((resolve) => rt.waiters.set(seq, resolve))
  followView($, rt)
  await runAll($, rt, out.effects)
  if (ended && !(wasBusy && opts.queued === 'go-on')) await ended
}

// An effect's result: reduce it and run what it gives. A result reduce throws on is sent again as `failed`, so its
// pass goes on; if that throws too, the passes are dropped and every waiting handler goes on.
async function answer($: any, rt: Runtime, m: Msg, origin: Effect): Promise<void> {
  let out: { state: State; effects: Effect[] }
  try {
    out = reduce(rt.state, m)
  } catch (err) {
    rt.lastError = firstLine(err)
    if (m.kind !== 'failed') return answer($, rt, { kind: 'failed', effect: origin, error: firstLine(err) }, origin)
    unstick(rt)
    return
  }
  rt.state = out.state
  followView($, rt)
  await runAll($, rt, out.effects)
}

async function runAll($: any, rt: Runtime, effects: Effect[]): Promise<void> {
  for (const e of effects) {
    const m = await run($, rt, e)
    if (m) await answer($, rt, m, e)
  }
}

function unstick(rt: Runtime): void {
  rt.state = { ...rt.state, busy: false, queue: [] }
  for (const resolve of rt.waiters.values()) resolve()
  rt.waiters.clear()
}

// The floor timer follows state.view: on while the floor is shown, off when the view goes back to the session.
function followView($: any, rt: Runtime): void {
  const t = rt.timer
  if (rt.state.view === 'floor' && !t.on) {
    t.on = true
    try {
      t.handle = $.clock.every(FLOOR_MS, () => {
        void send($, rt, { kind: 'floor-tick', now: Date.now() })
      })
    } catch (err) {
      t.on = false
      rt.lastError = firstLine(err)
    }
  } else if (rt.state.view !== 'floor' && t.on) {
    const h = t.handle
    t.on = false
    t.handle = null
    try {
      h?.cancel?.()
    } catch {
      // the next round reads nothing: reduce drops a tick while the view is not the floor
    }
  }
}

// --- running one effect ---

// Runs one effect with this handler's `$`. A result comes back as a Msg; UI work answers null. A throw is `failed`.
async function run($: any, rt: Runtime, e: Effect): Promise<Msg | null> {
  useFs(rt.io, $)
  try {
    return await perform($, rt, e)
  } catch (err) {
    const error = firstLine(err)
    rt.lastError = error
    if (e.kind === 'open-pane') rt.opened = { error }
    return { kind: 'failed', effect: e, error }
  }
}

async function perform($: any, rt: Runtime, e: Effect): Promise<Msg | null> {
  const c = rt.caches
  const reader = rt.io.reader
  switch (e.kind) {
    case 'load-project':
      return loadProject($, rt, e)
    case 'load-adapters': {
      const r = await c.adapterFiles.load(adaptersDirFor(e.facts.env, e.facts.cwd))
      if (!r.changed) return { kind: 'adapters-loaded', cont: e.cont, changed: false }
      const s = await sessionContext($, e.facts, r.adapters)
      return { kind: 'adapters-loaded', cont: e.cont, changed: true, adapters: r.adapters, ctx: s.ctx, facts: s.facts, now: Date.now() }
    }
    case 'read-pointer':
      return { kind: 'pointer-read', cont: e.cont, path: e.path, value: await readOnce(reader, e.path, (t) => JSON.parse(t) as unknown) }
    case 'read-own-state': {
      if (e.forget) c.ownStates.forget(e.path)
      const r = await c.ownStates.get(e.path)
      return { kind: 'own-state-read', cont: e.cont, path: e.path, value: r.value, changed: r.changed }
    }
    case 'read-record': {
      const cache = e.which === 'own' ? c.ownRecords : c.pickedRecords
      if (e.forget) cache.forget(e.path)
      const r = await cache.get(e.path)
      return { kind: 'record-read', cont: e.cont, which: e.which, id: e.id, project: e.project, path: e.path, mtime: r.mtime, value: r.value, changed: r.changed, now: Date.now() }
    }
    case 'folder-exists':
      // A throw counts as there.
      return { kind: 'folder-checked', cont: e.cont, which: e.which, id: e.id, project: e.project, exists: await exists($, e.path, true) }
    case 'make-docs':
      return { kind: 'docs-made', cont: e.cont, which: e.which, id: e.id, key: e.key, taskDir: e.taskDir, docs: await makeDocs($, rt, e) }
    case 'read-head':
      return { kind: 'head-read', cont: e.cont, value: (await c.heads.get(e.path)).value }
    case 'read-spec-title': {
      // spec.html first, then spec.md (main:D119): the first file that is there gives the title and the facts.
      for (const f of specFileCandidates(e.path)) {
        if (e.forget) c.specTexts.forget(f)
        const r = await c.specTexts.get(f)
        if (r.value === null || r.mtime === null) continue
        const made = r.value
        if (made.facts === undefined) {
          const facts = specFacts(made.text, specIdOf(f))
          made.facts = facts ? { ...facts, path: f } : null
        }
        if (made.title !== null || made.facts) return { kind: 'spec-title-read', cont: e.cont, path: e.path, value: made.title, facts: made.facts }
      }
      return { kind: 'spec-title-read', cont: e.cont, path: e.path, value: null, facts: null }
    }
    case 'load-inbox':
      return { kind: 'inbox-loaded', cont: e.cont, items: await safe(() => c.inbox.load(e.root, e.project), []) }
    case 'read-title':
      return { kind: 'title-read', cont: e.cont, id: e.id, value: await loadSpecTitle(reader, e.path) }
    case 'load-pick-list':
      return { kind: 'pick-list-read', cont: e.cont, list: await loadPickList($, rt, e), now: Date.now() }
    case 'load-floor':
      return loadFloor($, rt, e)
    case 'open-pane': {
      const res = await $.ui.open({ id: PANE, title: e.title })
      const placed = Boolean(res && res.isPlaced)
      const reason = res?.reason ?? null
      rt.opened = { placed, reason }
      return { kind: 'pane-opened', placed, reason, log: e.log, now: Date.now() }
    }
    case 'invalidate':
      // Not awaited, as before; a rejected promise is dropped.
      void Promise.resolve($.ui.invalidate('ui.render')).catch(() => undefined)
      return null
    case 'run-bake':
      return { kind: 'bake-ran', result: await runBake($, e.args), now: Date.now() }
    case 'toast':
      // A thrown toast is ignored: the result it reports stands.
      try {
        void Promise.resolve($.ui.toast(e.text)).catch(() => undefined)
      } catch {
        // the result stands
      }
      return null
    case 'copy': {
      // D54: the clipboard gets the absolute path. A thrown copy counts as failed.
      let result: { isCopied: boolean; reason?: string }
      try {
        result = await $.ui.copy({ text: e.resource.target, surface: e.surface })
      } catch {
        result = { isCopied: false, reason: 'error' }
      }
      return { kind: 'copied', resource: e.resource, result }
    }
    case 'open-file':
      return { kind: 'file-opened', label: e.label, action: e.action, result: await openPath($, e.target, e.action) }
    case 'write-file':
      await writeText($, e.path, e.text)
      return null
    case 'pass-done': {
      const resolve = rt.waiters.get(e.seq)
      rt.waiters.delete(e.seq)
      resolve?.()
      return null
    }
  }
}

// --- the effects that read ---

type EffectOf<K extends Effect['kind']> = Extract<Effect, { kind: K }>

// spec 2026-11-24-arch-restructure I1, D3, D4: the session's context, by the rules node uses. An unattended session
// looks its project up by BAKE_PROJECT; when that finds nothing (or the session is interactive) the session cwd's
// git facts decide, as headless.guard falls back to its cwd. The cwd's git facts are probed once and kept in facts.
async function sessionContext($: any, f: SessionFacts, adapters: LoadedAdapter[]): Promise<{ ctx: Context; facts: SessionFacts }> {
  const common: ContextFacts = { cwd: f.cwd, base: f.cwd, env: f.env, git: null, adapters }
  if (f.key) {
    const byKey = resolveContext({ ...common, git: f.keyGit, key: f.key, project: f.project })
    if (byKey) return { ctx: byKey, facts: f }
  }
  const facts = f.cwdGit === undefined ? { ...f, cwdGit: await probeGit($, f.cwd) } : f
  return { ctx: resolveContext({ ...common, git: facts.cwdGit ?? null })!, facts }
}

async function loadProject($: any, rt: Runtime, e: EffectOf<'load-project'>): Promise<Msg> {
  const reader = rt.io.reader
  const cwd = await sessionCwd($)
  const env = await probeEnv($)
  const unattended = await probeUnattended($)
  const key = unattended ? unattendedKey(env) : null
  let project: SessionFacts['project'] = null
  let keyGit: SessionFacts['keyGit'] = null
  if (key) {
    project = await probeProject(reader, (p) => readOnce(reader, p, (t) => JSON.parse(t) as unknown), key, homeFor(env, cwd))
    if (project.repoPresent) keyGit = await probeRepoGit($, project.meta!.repo!)
  }
  // Adapters are the person's data in $BAKE_HOME/adapters (or BAKE_ADAPTERS_DIR), as node reads them (D43).
  const adapters = (await rt.caches.adapterFiles.load(adaptersDirFor(env, cwd))).adapters
  const { ctx, facts } = await sessionContext($, { cwd, env, key, project, keyGit }, adapters)
  const sessionId = String(await safe(() => $.session.id(), 'unknown'))
  // Render log for checking a real surface from outside: on when $BAKE_HOME/.debug-render exists.
  const debug = await exists($, ctx.home + '/.debug-render', false)
  const surfaces = await safe(() => $.session.surfaces(), [] as unknown)
  return { kind: 'project-loaded', cont: e.cont, facts, adapters, ctx, sessionId, userHome: (env.HOME ?? '').trim(), unattended, debug, surfaces, now: Date.now() }
}

// spec 2026-11-24-pane-workflow-docs D1, D7, I2, I7: the task's Files list and one stat per listed path. Nothing is
// listed and nothing but the stats is read. An error answers null: reduce keeps the last list of the task.
async function makeDocs($: any, rt: Runtime, e: EffectOf<'make-docs'>): Promise<Docs | null> {
  try {
    const repo = await repoForStat(e.roots, e.view.repo, rt.io.reader.stat)
    // main:D119 (1): the spec file on disk, `.html` first; neither there gives the `.html` one.
    const loc = e.view.specId ? specLocation(e.adapter, e.view.specId, { repo, homeSpecs: e.specsHome }) : null
    const found: Record<string, boolean> = {}
    let specFile: string | undefined
    for (const f of loc ? specFileCandidates(loc.spec) : []) if ((found[f] = await present($, f))) { specFile = f; break }
    const list = paneResources(e.view, effectiveLayout(e.adapter, e.specsHome), { taskDir: e.taskDir, specStatus: e.specsHome, repo, ...(specFile ? { specFile } : {}) })
    for (const r of list) if (r.kind === 'path' && !(r.target in found)) found[r.target] = await present($, r.target)
    return { key: e.key, id: e.id, repo, list, exists: found, taskFiles: e.view.taskFiles }
  } catch {
    return null
  }
}

// D73: on /bake-pane only, list this project's tasks/ once and summarize every other open task. A record that
// cannot be read is left out; a missing tasks/ gives an empty list.
async function loadPickList($: any, rt: Runtime, e: EffectOf<'load-pick-list'>): Promise<ProgressSummary[]> {
  const reader = rt.io.reader
  const homeSpecs = e.home + '/' + e.project + '/specs'
  const list: ProgressSummary[] = []
  for (const id of await listNames($, e.home + '/' + e.project + '/tasks', 'dir')) {
    if (id === e.exclude) continue
    let text: string
    try {
      text = String(await reader.read(recordPath(e.home, e.project, id)))
    } catch {
      continue
    }
    const v = parseTaskRecord(text).forTask(id).view
    if (!isOpen(v)) continue
    let specTitle: string | null = null
    if (v.specId) {
      const repo = await repoForStat(e.roots, v.repo, reader.stat)
      specTitle = await loadSpecTitle(reader, specLocation(e.adapter, v.specId, { repo, homeSpecs })?.spec ?? '')
    }
    list.push(progressSummary(e.adapter.graph, v, { project: e.project, skill: e.skill, specTitle, fallbackTitle: null }))
  }
  return list
}

// One floor round (D27, D105, D109): every project under $BAKE_HOME, its tasks with a progress summary and its open
// inbox items, and the mtime signature that decides a redraw. Each read goes through the floor caches.
async function loadFloor($: any, rt: Runtime, e: EffectOf<'load-floor'>): Promise<Msg> {
  const c = rt.caches
  const reader = rt.io.reader
  const home = e.home
  const tasks: FloorTask[] = []
  const items: FloorItem[] = []
  const sig: number[] = [e.adapterGen]
  const cwd = e.facts?.cwd ?? ''
  // Another project's context by its key, as tick does (resolveContext). `project` is its project.json when the
  // caller needs the repo; null when only the adapter is needed.
  const keyContext = (key: string, project: SessionFacts['project']): Context | null =>
    resolveContext({ cwd, base: cwd, env: e.facts?.env ?? {}, git: null, adapters: e.adapters, key, project })
  const adapterOf = (key: string): Adapter => keyContext(key, null)?.adapter ?? effectiveAdapter(null, key)
  // spec 2026-11-24-arch-restructure D4: `adapters` holds adapter files, not a project (lib/context.ts projectNames).
  for (const project of projectNames(await listDirs($, home))) {
    const root = home + '/' + project
    // This session's project is its own context; another is looked up by key.
    const mine = project === e.project ? e.ctx : null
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
      if (!mine && other === undefined) other = keyContext(project, await probeProject(reader, (p) => c.floorJson.get(p), project, home))
      const repo = await repoForStat(mine ?? other ?? { cwdTop: null, mainRepo: null }, v.repo, reader.stat)
      return repo ? specLocation(own, v.specId!, { ...base, repo })?.spec ?? null : null
    }
    for (const d of ['queue', 'tasks', 'inbox', 'state', 'answers']) sig.push(await mtimeOf($, root + '/' + d))
    const answered = new Set((await listNames($, root + '/answers', 'file')).map((n) => n.replace(/\.json$/, '')))
    const ids = new Set<string>((await listNames($, root + '/queue', 'file')).map((n) => n.replace(/\.json$/, '')))
    for (const d of await listNames($, root + '/tasks', 'dir')) ids.add(d)
    for (const id of ids) {
      const dir = taskFolder(home, project, id)
      // An appended line moves the file's mtime, not the folder's (D45).
      sig.push(await mtimeOf($, dir), await mtimeOf($, dir + '/' + RECORD_FILE))
      const req = await c.floorJson.get(root + '/queue/' + id + '.json')
      const st = await c.floorJson.get(dir + '/status.json')
      const rec = ((await c.floorRecords.get(dir + '/' + RECORD_FILE)) ?? parseTaskRecord('')).forTask(id)
      const view = rec.view
      // D105: the same row as `bake tasks`: listed until it ends, is merged or archived (결정10).
      const row = taskListRow(id, view, st, req)
      if (!row.listed) continue
      // The stage comes from the record's last `stage` line; a record without one falls back to the state
      // file of the last session that started the task.
      const session = view.state ? null : rec.lastSession
      const { stage, waiting, view: drawnView } = restoredStage(view, session, session ? await c.floorJson.get(root + '/state/' + session + '.json') : null, project)
      const specPath = view.specId ? await specFileOf(view) : null
      // spec.md is read only when its path is new or its mtime moved; a missing or unreadable file gives null (the
      // spec id is drawn) and is looked at again next round (FloorCache).
      const title = specPath ? await firstSpecValue(specPath, (f) => c.floorTitles.get(f)) : null
      const summary = progressSummary(own.graph, drawnView, { project, skill, specTitle: title, fallbackTitle: typeof req?.title === 'string' ? req.title : null })
      // O4: the row's title is the summary's (titleOf with the spec title read above).
      tasks.push({ id, project, title: summary.title, status: row.status, stage, holder: view.holder ? view.holder.slice(0, 8) : null, mode: view.mode, waiting, summary })
    }
    for (const name of await listNames($, root + '/inbox', 'file')) {
      const id = name.replace(/\.json$/, '')
      if (answered.has(id)) continue
      const it = inboxItem(id, project, await c.floorJson.get(root + '/inbox/' + name))
      if (it) items.push(it)
    }
  }
  return { kind: 'floor-loaded', cont: e.cont, model: { tasks, items }, sig: sig.join(',') + '|' + tasks.length + '|' + items.length }
}

async function safe<T>(p: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await p()
  } catch {
    return fallback
  }
}

// --- what register.ts asks of the UI ---

// The element factory of a ui.render event (Box, Text, Button, Link, and Svg where the surface draws it).
export function elements($: any, e: unknown): any {
  return $.ui.resolve(e)
}

// D54: /bake-pane and /bake-floor answer one line: opened, waiting for room, or could not open.
export async function command($: any, rt: Runtime, which: 'pane' | 'floor'): Promise<{ text: string }> {
  rt.opened = null
  rt.lastError = null
  await send($, rt, which === 'pane' ? { kind: 'pane-command', now: Date.now() } : { kind: 'floor-command', now: Date.now() })
  const label = which === 'pane' ? 'bake pane' : 'bake floor'
  const o = rt.opened as Opened | null
  if (!o || 'error' in o) return { text: `${label} could not open: ${o && 'error' in o ? o.error : (rt.lastError ?? 'unknown')}` }
  if (!o.placed) return { text: `${label} is waiting for room (${o.reason ?? 'unknown'})` }
  const f = rt.state.floor
  return { text: which === 'pane' ? 'bake pane opened' : `bake floor opened: ${f.tasks.length} tasks, ${f.items.length} inbox items` }
}
