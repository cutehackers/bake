// bake workflow pane (D16, D18, D21, D27).
//
// Own-session view: no timer. On this session's events (session.start, prompt.submit, tool.call,
// turn.complete) it runs lib/stage.ts and redraws only when the stage changed. It never reads the
// state file (D18); the hooks write that for headless runs.
// Factory floor view: while it is open, every 10 s it compares the mtimes of queue/, tasks/, inbox/
// and state/ across projects and redraws only when one changed (D27).
// Desktop and VS Code draw an Svg; the terminal draws Box/Text lines (F1).

import { detect, postInput } from '../lib/stage.ts'
import { effectiveAdapter, projectKey, selectAdapter, validateAdapter } from '../lib/adapter.ts'
import { paneModel, renderFloorLines, renderFloorSvg, renderLines, renderSvg } from '../lib/render.ts'
import type { FloorItem, FloorModel, FloorTask, TermLine } from '../lib/render.ts'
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
let stopFloor: (() => void) | null = null
let home = ''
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

async function loadProject($: any): Promise<void> {
  const remote = await sh($, ['git', 'remote', 'get-url', 'origin'])
  const common = await sh($, ['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'])
  const cwd = String(await safe(() => $.session.cwd(), ''))
  const main = common ? common.replace(/\/[^/]+\/?$/, '') : cwd
  const dir = $.plugin.root + '/adapters'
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
  const sid = await safe(() => $.session.id(), 'unknown')
  state = emptyState(String(sid), key, Date.now())
  const envHome = await safe(() => $.env.get('BAKE_HOME'), undefined)
  const userHome = await safe(() => $.env.get('HOME'), '')
  home = envHome ? String(envHome) : String(userHome ?? '') + '/.bake'
  renderLog = (await safe(() => $.fs.exists(home + '/.debug-render'), false)) ? [] : null
  await logRender($, { event: 'start', project: key, skill: skillName, surfaces: await safe(() => $.session.surfaces(), []) })
}

async function logRender($: any, entry: Record<string, unknown>): Promise<void> {
  if (!renderLog) return
  renderLog.push(JSON.stringify({ at: Date.now(), ...entry }))
  await safe(() => $.fs.write(home + '/render.log', renderLog!.slice(-200).join('\n') + '\n'), undefined)
}

async function apply($: any, ev: BakeEvent): Promise<void> {
  if (!adapter) await loadProject($)
  if (!adapter) return
  const r = detect(adapter, state, ev, Date.now())
  if (!r.changed) return
  state = r.state
  if (!placed && state.stage) {
    const res = await $.ui.open({ id: PANE, title: 'bake' })
    placed = Boolean(res && res.isPlaced)
    await logRender($, { event: 'open', placed, reason: res?.reason ?? null })
  }
  $.ui.invalidate('ui.render')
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
      sig.push(await mtime($, root + '/tasks/' + id))
      const req = await readJson($, root + '/queue/' + id + '.json')
      const st = await readJson($, root + '/tasks/' + id + '/status.json')
      let stage: string | null = null
      let session: string | null = null
      try {
        const lines = String(await $.fs.read(root + '/tasks/' + id + '/events.jsonl')).split('\n')
        for (const line of lines) {
          try {
            const ev = JSON.parse(line)
            if (ev.type === 'started') session = ev.session_id
          } catch {
            // skip broken lines
          }
        }
      } catch {
        // no events yet
      }
      if (session) stage = (await readJson($, root + '/state/' + session + '.json'))?.stage ?? null
      tasks.push({ id, project, title: req?.title ?? id, status: st?.status ?? 'pending', stage })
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
  if (stopFloor) stopFloor()
  stopFloor = null
}

function linesTree(Box: any, Text: any, lines: TermLine[]): unknown {
  return Box({
    flexDirection: 'column',
    children: lines.map((l) =>
      Text({
        children: [l.text],
        ...(l.color ? { color: l.color } : {}),
        ...(l.bold ? { bold: true } : {}),
        ...(l.dim ? { dimColor: true } : {}),
        wrap: 'truncate-end',
      }),
    ),
  })
}

// A pane failure never blocks the prompt, the tool call or the close: pass the event on, or keep the result
// next already gave (mods events: "Handle a hook that fails").
const passOn = async (_$: any, e: any, next: any) => next(e)

export function register(on: any): void {
  on('session.start', async ($: any, e: any, next: any) => {
    await $.command.register({ name: 'bake-pane', description: 'Show the bake workflow pane for this session', immediate: true })
    await $.command.register({ name: 'bake-floor', description: 'Show every bake task and the inbox (factory floor)', immediate: true })
    await loadProject($)
    return next(e)
  })

  on('command.run', { command: 'bake-pane' }, async ($: any) => {
    view = 'session'
    endFloor()
    const res = await $.ui.open({ id: PANE, title: 'bake' })
    placed = Boolean(res && res.isPlaced)
    $.ui.invalidate('ui.render')
    return {}
  })

  on('command.run', { command: 'bake-floor' }, async ($: any) => {
    view = 'floor'
    floorSig = ''
    await refreshFloor($)
    startFloor($)
    const res = await $.ui.open({ id: PANE, title: 'bake floor' })
    placed = Boolean(res && res.isPlaced)
    $.ui.invalidate('ui.render')
    return {}
  })

  on('prompt.submit', async ($: any, e: any, next: any) => {
    if (e.origin?.kind === 'composer' && typeof e.text === 'string') await apply($, { kind: 'prompt', text: e.text })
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
    const { Box, Text, Svg } = $.ui.resolve(e)
    const graphical = e.surface === 'desktop' || e.surface === 'vscode'
    const width = Math.max(260, Math.min(520, ((e.props?.bodyColumns as number) ?? 40) * 8))
    const drawSvg = graphical && Boolean(Svg)
    if (view === 'floor') {
      await logRender($, { surface: e.surface, view, kind: drawSvg ? 'svg' : 'lines', tasks: floor.tasks.length, items: floor.items.length })
      if (drawSvg) return Svg({ source: renderFloorSvg(floor, width), alt: renderFloorLines(floor).map((l) => l.text).join('\n') })
      return linesTree(Box, Text, renderFloorLines(floor))
    }
    if (!adapter) return Text({ children: ['bake: no project yet'] })
    const model = paneModel(adapter.graph, state, skillName)
    await logRender($, { surface: e.surface, view, kind: drawSvg ? 'svg' : 'lines', project: state.project, stage: state.stage, waiting: state.waiting, route: state.route })
    const cols = Math.max(24, (e.props?.bodyColumns as number) ?? 48)
    if (drawSvg) return Svg({ source: renderSvg(model, width), alt: renderLines(model, cols).map((l) => l.text).join('\n') })
    return linesTree(Box, Text, renderLines(model, cols))
  })
}
