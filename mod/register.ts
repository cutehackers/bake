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
// changed (D27).
// Desktop and VS Code draw an Svg; the terminal draws Box/Text lines (F1).

import { detect, postInput, taskBinding } from '../lib/stage.ts'
import { effectiveAdapter, projectKey, selectAdapter, validateAdapter } from '../lib/adapter.ts'
import { copyNotice, paneModel, paneResources, renderFloorLines, renderFloorSvg, renderLines, renderSvg, resourceChip, specTitle } from '../lib/render.ts'
import type { FloorItem, FloorModel, FloorTask, PaneResource, PaneTaskContext, TermLine } from '../lib/render.ts'
import { parseEvents } from '../lib/status.ts'
import { foldRecord, isOpen, seedState } from '../lib/taskrecord.ts'
import type { TaskView } from '../lib/taskrecord.ts'
import { emptyState } from '../lib/types.ts'
import type { Adapter, BakeEvent, StageState } from '../lib/types.ts'

const PANE = 'bake'
const FLOOR_MS = 10_000

let adapter: Adapter | null = null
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
// The main worktree, where an adapter's specs_dir is (D53).
let mainDir = ''
let sessionId = 'unknown'
// An unattended session (BAKE_TASK_ID) stays bound through a new /bake, as in the hook.
let unattended = false
// D45: the task this session points at, the record's mtime when it was last read, and what was read.
let taskId: string | null = null
let taskMtime = -2
let task: TaskView | null = null
let taskArchived = false
let seed = false
// D57: a project skill run with no task yet. The hook makes the task and names it in this session's state file,
// so on its own events the pane stats that one file and reads it only when its mtime moved.
let awaitTask = false
let ownStateMtime = -2
// D52: this session moved on after its task ended (a fix after the PR), so the pane draws this session.
let ownAfterEnd = false
// D54: the spec.md last read, its mtime then, and the title taken from it (null: none found or not read).
let specPath = ''
let specMtime = -2
let specText: string | null = null
// What was last drawn, so a read record that draws the same does not redraw.
let drawnSig = ''
// Render log for checking a real surface from outside: on when $BAKE_HOME/.debug-render exists.
let renderLog: string[] | null = null

async function sh($: any, argv: string[]): Promise<string | null> {
  try {
    const r = await $.process.run(argv)
    return r.exitCode === 0 ? String(r.stdout).trim() : null
  } catch {
    return null
  }
}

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

async function loadProject($: any): Promise<void> {
  const remote = await sh($, ['git', 'remote', 'get-url', 'origin'])
  const common = await sh($, ['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'])
  const cwd = String(await safe(() => $.session.cwd(), ''))
  const main = common ? common.replace(/\/[^/]+\/?$/, '') : cwd
  mainDir = main
  const envHome = await envText(() => $.env.get('BAKE_HOME'))
  userHome = await envText(() => $.env.get('HOME'))
  home = envHome || userHome + '/.bake'
  // Adapters are the person's data in $BAKE_HOME/adapters, as lib/node/project.ts reads them (D43).
  const override = await envText(() => $.env.get('BAKE_ADAPTERS_DIR'))
  const dir = override ? (override.startsWith('/') ? override : cwd + '/' + override) : home + '/adapters'
  const adapters: Adapter[] = []
  for (const name of await listNames($, dir, 'file')) {
    if (!name.endsWith('.json')) continue
    const a = await readJson($, dir + '/' + name)
    if (a && validateAdapter(a).length === 0) adapters.push(a as Adapter)
  }
  const ctx = { remote, mainWorktree: main }
  const selected = selectAdapter(adapters, ctx)
  const key = projectKey(selected, ctx)
  adapter = effectiveAdapter(selected, key)
  skillName = adapter.skill ?? 'bake'
  sessionId = String(await safe(() => $.session.id(), 'unknown'))
  state = emptyState(sessionId, key, Date.now())
  unattended = Boolean(await envText(() => $.env.get('BAKE_TASK_ID')))
  renderLog = (await safe(() => $.fs.exists(home + '/.debug-render'), false)) ? [] : null
  await logRender($, { event: 'start', project: key, skill: skillName, surfaces: await safe(() => $.session.surfaces(), []) })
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
  task = null
  taskArchived = false
  ownAfterEnd = false
}

// At start: this session's state file, task_id and pending_task only (D18, D57). Nothing else under the project is read.
async function loadPointer($: any): Promise<void> {
  const st = await readJson($, home + '/' + state.project + '/state/' + sessionId + '.json')
  point(typeof st?.task_id === 'string' && st.task_id ? st.task_id : null)
  // A resumed project skill run that has no task yet keeps waiting for it (D57).
  awaitTask = !taskId && typeof st?.pending_task === 'string' && st.pending_task !== ''
}

// D57: while waiting, the own state file names the task the hook made. The hook and this pane see the same event
// in either order, so a file without pending_task does not end the wait; a task or a `bake task` result does.
async function awaitAutoTask($: any): Promise<void> {
  if (!awaitTask || taskId || unattended) return
  const path = home + '/' + state.project + '/state/' + sessionId + '.json'
  const m = await safe(async () => Number((await $.fs.stat(path)).mtimeMs) || 0, -1)
  if (m < 0 || m === ownStateMtime) return
  const st = await readJson($, path)
  if (!st) return
  ownStateMtime = m
  if (typeof st.task_id === 'string' && st.task_id) {
    // A task just made keeps this session's stage (no seed).
    point(st.task_id)
    awaitTask = false
  }
}

// On an own event: re-read the record only when its mtime moved. A missing task folder means it was
// archived: keep what was read, say archived, and let go of the pointer. A read error skips this round.
async function refreshTask($: any): Promise<void> {
  if (!taskId) return
  const path = taskRecord(taskId)
  const m = await safe(async () => Number((await $.fs.stat(path)).mtimeMs) || 0, -1)
  if (m === taskMtime) return
  if (m < 0) {
    const folder = await safe(() => $.fs.exists(home + '/' + state.project + '/tasks/' + taskId), true)
    if (folder) return
    taskArchived = true
    taskId = null
    return
  }
  try {
    const text = String(await $.fs.read(path))
    task = foldRecord(taskId, parseEvents(text).events)
    taskMtime = m
    if (seed && task.state) state = seedState(task, sessionId, state.project, Date.now())
    seed = false
  } catch {
    // read error: try again on the next event
  }
}

// Where spec folders are: adapter specs_dir (from the main worktree), or $BAKE_HOME/<project>/specs.
function specsRoot(a: Adapter): string {
  const dir = a.specs_dir
  return dir ? (dir.startsWith('/') ? dir : mainDir + '/' + dir.replace(/^\.\//, '')) : home + '/' + state.project + '/specs'
}

// D53: the bound task's resources. An archived task's folder is gone, so it has none.
function resources(): PaneResource[] {
  if (!task || !taskId || taskArchived || !adapter) return []
  const own = home + '/' + state.project + '/specs'
  return paneResources(task, { taskDir: home + '/' + state.project + '/tasks/' + task.id, specs: specsRoot(adapter), specStatus: own })
}

// D54: the bound task's spec title. spec.md is read only when its path or mtime moved; a missing file
// leaves no title, a read error keeps the last one and reads again on the next event.
async function refreshSpec($: any): Promise<void> {
  if (!task || !taskId || taskArchived || !task.specId || !adapter) return
  const path = specsRoot(adapter) + '/' + task.specId + '/spec.md'
  if (path !== specPath) {
    // Another task (or the first look): the last title is not this spec's.
    specPath = path
    specMtime = -2
    specText = null
  }
  const m = await safe(async () => Number((await $.fs.stat(path)).mtimeMs) || 0, -1)
  if (m === specMtime) return
  if (m < 0) {
    specMtime = -1
    specText = null
    return
  }
  try {
    specText = specTitle(String(await $.fs.read(path)))
    specMtime = m
  } catch {
    // read error: try again on the next event
  }
}

// What the pane draws: the task record while bound (or just archived), this session's own state otherwise.
// After the task ended, a stage this session moved to since is drawn instead of the frozen record (D52).
function drawn(): { state: StageState; ctx?: PaneTaskContext } {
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

async function redraw($: any): Promise<void> {
  const d = drawn()
  const sig = JSON.stringify([d.state.stage, d.state.route, d.state.done, d.state.waiting, d.state.uncertain, d.state.actor, d.state.project, d.state.rework ?? null, d.state.rounds ?? {}, d.state.blocked ?? null, d.ctx ?? null, resources()])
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
      ownStateMtime = -2
    }
    const bind = unattended ? undefined : taskBinding(ev)
    if (bind !== undefined) {
      point(bind)
      awaitTask = false
      // Like the hook, a receiving session continues from the record's last stage once it is read.
      seed = bind !== null
    }
  }
  await awaitAutoTask($)
  await refreshTask($)
  await refreshSpec($)
  await redraw($)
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
  const tasks: FloorTask[] = []
  const items: FloorItem[] = []
  const sig: number[] = []
  for (const project of await listNames($, home, 'dir')) {
    const root = home + '/' + project
    for (const d of ['queue', 'tasks', 'inbox', 'state', 'answers']) sig.push(await mtime($, root + '/' + d))
    const answered = new Set((await listNames($, root + '/answers', 'file')).map((n) => n.replace(/\.json$/, '')))
    const ids = new Set<string>((await listNames($, root + '/queue', 'file')).map((n) => n.replace(/\.json$/, '')))
    for (const d of await listNames($, root + '/tasks', 'dir')) ids.add(d)
    for (const id of ids) {
      const dir = root + '/tasks/' + id
      // An appended line moves the file's mtime, not the folder's (D45).
      sig.push(await mtime($, dir), await mtime($, dir + '/events.jsonl'))
      const req = await readJson($, root + '/queue/' + id + '.json')
      const st = await readJson($, dir + '/status.json')
      const text = await safe(async () => String(await $.fs.read(dir + '/events.jsonl')), '')
      const events = parseEvents(text).events
      const view = foldRecord(id, events)
      // Listed until it ends or is archived; time is not looked at (결정10).
      if (!isOpen(view)) continue
      // The stage comes from the record's last `stage` line; a record without one falls back to the state
      // file of the last session that started the task.
      let stage: string | null = view.state?.stage ?? null
      let waiting = view.state?.waiting ?? false
      if (!view.state) {
        let session: string | null = null
        for (const ev of events) if (ev.type === 'started' && typeof ev.session_id === 'string') session = ev.session_id
        const ss = session ? await readJson($, root + '/state/' + session + '.json') : null
        stage = ss?.stage ?? null
        waiting = ss?.waiting === true
      }
      const status = st?.status ?? (view.mode === 'interactive' ? 'manual' : 'pending')
      tasks.push({ id, project, title: req?.title ?? view.title ?? id, status, stage, holder: view.holder ? view.holder.slice(0, 8) : null, mode: view.mode, waiting })
    }
    for (const name of await listNames($, root + '/inbox', 'file')) {
      const id = name.replace(/\.json$/, '')
      if (answered.has(id)) continue
      const it = await readJson($, root + '/inbox/' + name)
      if (it) items.push({ id, project, kind: it.kind, blocking: Boolean(it.blocking), title: it.title })
    }
  }
  const active = tasks.filter((t) => t.status !== 'merged')
  return { model: { tasks: active, items }, sig: sig.join(',') + '|' + active.length + '|' + items.length }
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

function linesTree(Box: any, Text: any, lines: TermLine[]): unknown {
  return Box({ flexDirection: 'column', children: textLines(Text, lines) })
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
function resourceTree($: any, el: any, terminal: boolean, list: PaneResource[]): unknown[] {
  if (!list.length) return []
  const copy = (r: PaneResource) => (press: any) => copyResource($, r, press.surface)
  if (terminal) {
    const items = list.map((r, i) => {
      const key = `resource-${i}`
      if (r.kind === 'url') return el.Link({ key, href: r.target, label: r.label })
      if (r.kind === 'path') return el.Link({ key, href: 'file://' + r.target, label: r.label })
      return el.Button({ key, onPress: copy(r), children: [r.label] })
    })
    return [el.Text({ children: ['Files'], bold: true }), ...items]
  }
  const chips = list.map((r, i) => {
    const c = resourceChip(r)
    const name =
      r.kind === 'url'
        ? el.Link({ key: `resource-${i}`, href: r.target, label: c.title })
        : el.Button({ key: `resource-${i}`, plain: true, label: c.title, onPress: copy(r) })
    const actions = [el.Button({ key: `copy-${i}`, plain: true, label: '⧉', onPress: copy(r) })]
    if (r.kind === 'url') actions.push(el.Link({ key: `open-${i}`, href: r.target, label: '↗' }))
    return el.Box({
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
        name,
        el.Text({ dimColor: true, children: ['· ' + c.meta] }),
        el.Box({ display: 'none', hover: { display: 'flex' }, flexDirection: 'row', gap: 'xs', children: actions }),
      ],
    })
  })
  return [
    el.Box({
      flexDirection: 'column',
      marginTop: 'md',
      children: [
        el.Text({ children: ['Files'], bold: true }),
        // A list, one chip per line as wide as the pane (A61).
        el.Box({ key: 'files-list', flexDirection: 'column', alignItems: 'stretch', gap: 'xs', marginTop: 'xs', children: chips }),
      ],
    }),
  ]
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
      await safe(() => refreshTask($), undefined)
      await safe(() => refreshSpec($), undefined)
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
    if (view === 'floor') {
      await logRender($, { surface: e.surface, view, kind: drawSvg ? 'svg' : 'lines', tasks: floor.tasks.length, items: floor.items.length })
      if (drawSvg) return Svg({ source: renderFloorSvg(floor, width), alt: renderFloorLines(floor).map((l) => l.text).join('\n') })
      return linesTree(Box, Text, renderFloorLines(floor))
    }
    if (!adapter) return Text({ children: ['bake: no project yet'] })
    const d = drawn()
    const model = paneModel(adapter.graph, d.state, skillName, d.ctx)
    await logRender($, { surface: e.surface, view, kind: drawSvg ? 'svg' : 'lines', project: d.state.project, stage: d.state.stage, waiting: d.state.waiting, route: d.state.route, task: d.ctx?.id ?? null })
    const cols = Math.max(24, (e.props?.bodyColumns as number) ?? 48)
    const files = resources()
    const lines = renderLines(model, cols)
    if (drawSvg) {
      const alt = lines.map((l) => l.text).join('\n') + (files.length ? `\nFiles: ${files.map((f) => f.label).join(', ')}` : '')
      const svg = Svg({ source: renderSvg(model, width), alt })
      if (!files.length) return svg
      return Box({ flexDirection: 'column', children: [svg, ...resourceTree($, el, false, files)] })
    }
    return Box({ flexDirection: 'column', children: [...textLines(Text, lines), ...(files.length ? [Text({ children: [''] })] : []), ...resourceTree($, el, true, files)] })
  })
}
