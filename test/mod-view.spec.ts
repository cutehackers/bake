// spec 2026-11-24-arch-restructure A8 (I6, D10, D11, D12): mod/view.ts draws the pane and the floor from the State
// alone. A fake element factory records the tree; presses hand Msgs to `dispatch` and never call `$`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { initialState, reduce } from '../mod/state.ts'
import type { Docs, Effect, Msg, State } from '../mod/state.ts'
import { renderEntry, view } from '../mod/view.ts'
import type { El, Frame } from '../mod/view.ts'
import { resolveContext } from '../lib/context.ts'
import type { GitFacts } from '../lib/context.ts'
import { parseTaskRecord } from '../lib/io.ts'
import type { FloorModel } from '../lib/view/floor.ts'
import type { ProgressSummary } from '../lib/view/summary.ts'
import type { BakeEvent } from '../lib/types.ts'

// --- the fake factory ---

interface Node {
  type: string
  props: Record<string, unknown>
}

const maker = (type: string) => (props: Record<string, unknown>): Node => ({ type, props })
const EL: El = { Box: maker('Box'), Text: maker('Text'), Button: maker('Button'), Link: maker('Link'), Svg: maker('Svg') }
const NO_SVG: El = { Box: maker('Box'), Text: maker('Text'), Button: maker('Button'), Link: maker('Link') }

const TERM: Frame = { surface: 'terminal', bodyColumns: 48 }
const DESK: Frame = { surface: 'desktop', bodyColumns: 48 }
const PHONE: Frame = { surface: 'mobile', bodyColumns: 48 }

// The tree as plain data: a handler becomes '[press]', so two trees compare by what they show.
function plain(x: unknown): unknown {
  if (typeof x === 'function') return '[press]'
  if (Array.isArray(x)) return x.map(plain)
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, plain(v)]))
  return x
}

function all(x: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(x)) for (const c of x) all(c, out)
  else if (x && typeof x === 'object' && 'type' in x) {
    const n = x as Node
    out.push(n)
    all(n.props.children, out)
    all(n.props.hover, out)
  }
  return out
}

const byKey = (tree: unknown, key: string): Node | undefined => all(tree).find((n) => n.props.key === key)
const texts = (tree: unknown): string[] => all(tree).filter((n) => n.type === 'Text').flatMap((n) => (n.props.children as unknown[]).filter((c) => typeof c === 'string') as string[])

function draw(s: State, f: Frame = TERM, el: El = EL): { tree: unknown; sent: Msg[] } {
  const sent: Msg[] = []
  return { tree: view(s, el, (m) => sent.push(m), f), sent }
}

function press(n: Node | undefined, p?: unknown): void {
  assert.ok(n, 'no such element')
  ;(n.props.onPress as (p: unknown) => void)(p)
}

// --- a small world that answers the effects (as test/mod-state.spec.ts does) ---

const SID = 'sess-A'
const ENV = { BAKE_HOME: '/h', HOME: '/u' }
const GIT: GitFacts = { remote: null, commonDir: '/repo/.git', topLevel: '/repo' }
const RECORD = (id: string) => `/h/repo/tasks/${id}/events.jsonl`

type World = Map<string, { mtime: number; text: string }>

const line = (ev: Record<string, unknown>) => JSON.stringify({ at: 1_000, ...ev }) + '\n'
const taskRecord = (title: string) => line({ type: 'created', mode: 'interactive', title, project: 'repo' }) + line({ type: 'bound', session_id: SID })

function answer(w: World, cache: Map<string, number>, e: Effect): Msg | null {
  switch (e.kind) {
    case 'load-project':
      return { kind: 'project-loaded', cont: e.cont, facts: { cwd: '/repo', env: ENV, key: null, project: null, keyGit: null, cwdGit: GIT }, adapters: [], ctx: resolveContext({ cwd: '/repo', base: '/repo', env: ENV, git: GIT, adapters: [] })!, sessionId: SID, userHome: '/u', unattended: false, debug: false, surfaces: [], now: e.cont.pass.now }
    case 'load-adapters':
      return { kind: 'adapters-loaded', cont: e.cont, changed: false }
    case 'read-pointer':
      return { kind: 'pointer-read', cont: e.cont, path: e.path, value: null }
    case 'read-own-state':
      return { kind: 'own-state-read', cont: e.cont, path: e.path, value: null, changed: false }
    case 'read-record': {
      const key = e.which + ':' + e.path
      if (e.forget) cache.delete(key)
      const f = w.get(e.path)
      if (!f) return { kind: 'record-read', cont: e.cont, which: e.which, id: e.id, project: e.project, path: e.path, mtime: null, value: null, changed: false, now: e.cont.pass.now }
      const changed = cache.get(key) !== f.mtime
      cache.set(key, f.mtime)
      return { kind: 'record-read', cont: e.cont, which: e.which, id: e.id, project: e.project, path: e.path, mtime: f.mtime, value: changed ? parseTaskRecord(f.text) : null, changed, now: e.cont.pass.now }
    }
    case 'folder-exists':
      return { kind: 'folder-checked', cont: e.cont, which: e.which, id: e.id, project: e.project, exists: [...w.keys()].some((k) => k.startsWith(e.path + '/')) }
    case 'make-docs':
      return { kind: 'docs-made', cont: e.cont, which: e.which, id: e.id, key: e.key, taskDir: e.taskDir, docs: { key: e.key, id: e.id, repo: '/repo', list: [], exists: {}, taskFiles: e.view.taskFiles } }
    case 'read-spec-title':
      return { kind: 'spec-title-read', cont: e.cont, path: e.path, value: null, facts: null }
    case 'load-inbox':
      return { kind: 'inbox-loaded', cont: e.cont, items: [] }
    case 'read-title':
      return { kind: 'title-read', cont: e.cont, id: e.id, value: null }
    case 'load-pick-list':
      return { kind: 'pick-list-read', cont: e.cont, list: [], now: e.cont.pass.now }
    case 'load-floor':
      return { kind: 'floor-loaded', cont: e.cont, model: { tasks: [], items: [] }, sig: 'floor-1' }
    case 'open-pane':
      return { kind: 'pane-opened', placed: true, reason: null, log: e.log, now: 0 }
    default:
      return null
  }
}

class Session {
  w: World = new Map()
  cache = new Map<string, number>()
  s: State = initialState()
  write(path: string, text: string, mtime: number): this {
    this.w.set(path, { mtime, text })
    return this
  }
  send(m: Msg): this {
    const r = reduce(this.s, m)
    this.s = r.state
    const todo = [...r.effects]
    while (todo.length) {
      const msg = answer(this.w, this.cache, todo.shift()!)
      if (!msg) continue
      const n = reduce(this.s, msg)
      this.s = n.state
      todo.push(...n.effects)
    }
    return this
  }
}

const bash = (input: Record<string, unknown>): BakeEvent => ({ kind: 'tool', phase: 'post', tool: 'Bash', input })
const bindTo = (id: string, now: number): Msg => ({ kind: 'event', ev: bash({ command: `bake task bind ${id}`, _task: id }), now })
const unbind = (now: number): Msg => ({ kind: 'event', ev: bash({ command: 'bake task unbind', _task: 'none' }), now })
const prompt = (now: number): Msg => ({ kind: 'event', ev: { kind: 'prompt', text: 'go on' }, now })
const pre = (command: string, now: number): Msg => ({ kind: 'event', ev: { kind: 'tool', phase: 'pre', tool: 'Bash', input: { command } }, now })

function started(): Session {
  return new Session().send({ kind: 'start', now: 10 })
}

// --- the tests ---

test('D12: mod/view.ts imports lib/ and ./state.ts only, no Claude Code runtime value', () => {
  const src = readFileSync(new URL('../mod/view.ts', import.meta.url), 'utf8')
  const from = [...src.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1])
  assert.ok(from.length > 0)
  for (const f of from) assert.ok(f.startsWith('../lib/') || f === './state.ts', f)
  assert.ok(!/\$\./.test(src.replace(/\/\/.*$/gm, '')), 'view.ts calls $')
})

test('a session with no context draws the no-project line and logs nothing', () => {
  const { tree } = draw(initialState())
  assert.deepEqual(plain(tree), { type: 'Text', props: { children: ['bake: no project yet'] } })
  assert.equal(renderEntry(initialState(), EL, TERM), null)
})

test('the terminal and a phone draw lines; a desktop with Svg draws the Svg; a desktop without Svg draws lines', () => {
  const skill: Msg = { kind: 'event', ev: { kind: 'tool', phase: 'pre', tool: 'Skill', input: { skill: 'bake' } }, now: 15 }
  const s = started().send(skill).send(pre('bake route design-first', 16)).send(pre('bake stage spec', 20)).s
  const term = draw(s, TERM).tree as Node
  assert.equal(term.type, 'Box')
  assert.ok(texts(term).some((t) => /Bake is writing the spec/.test(t)), texts(term).join('\n'))
  assert.ok(all(term).some((n) => n.type === 'Text' && n.props.wrap === 'truncate-end'))
  // main:D122: the terminal has a VS Code button beside the header; a phone draws the same lines without it.
  assert.ok(all(term).some((n) => n.type === 'Button' && n.props.key === 'vscode' && n.props.label === '[VS Code]'))
  const phone = draw(s, PHONE).tree as Node
  assert.ok(!all(phone).some((n) => n.type === 'Button'))
  assert.deepEqual(texts(phone), texts(term))
  const desk = draw(s, DESK).tree as Node
  const svg = all(desk).find((n) => n.type === 'Svg')!
  assert.match(String(svg.props.alt), /Spec/)
  assert.match(String(svg.props.source), /^<svg/)
  assert.ok(all(desk).some((n) => n.type === 'Button' && n.props.key === 'vscode' && n.props.label === 'VS Code'))
  assert.deepEqual(plain(draw(s, DESK, NO_SVG).tree), plain(term))
  assert.deepEqual(renderEntry(s, EL, DESK), { surface: 'desktop', view: 'session', kind: 'svg', project: 'repo', stage: 'spec', waiting: s.stage.waiting, route: s.stage.route, task: null })
  assert.equal(renderEntry(s, EL, TERM)?.kind, 'lines')
})

test('A8: the record moving before or after the bind draws the same pane', () => {
  const v1 = taskRecord('Fix login')
  const v2 = v1 + line({ type: 'pushed', branch: 'fix-login' })
  const a = started().write(RECORD('t-1'), v1, 6).send(bindTo('t-1', 20)).write(RECORD('t-1'), v2, 9).send(prompt(30))
  const b = started().write(RECORD('t-1'), v2, 9).send(bindTo('t-1', 20)).send(prompt(30))
  for (const f of [TERM, DESK]) assert.deepEqual(plain(draw(a.s, f).tree), plain(draw(b.s, f).tree))
  assert.ok(texts(draw(a.s).tree).some((t) => /Fix login/.test(t)), texts(draw(a.s).tree).join('\n'))
})

test('A8: bind, unbind and bind again draws as one bind; the unbound pane draws this session', () => {
  const v = taskRecord('Fix login')
  const a = started().write(RECORD('t-1'), v, 6).send(bindTo('t-1', 20)).send(unbind(21))
  const own = started()
  assert.deepEqual(plain(draw(a.s).tree), plain(draw(own.s).tree))
  a.send(bindTo('t-1', 22))
  const b = started().write(RECORD('t-1'), v, 6).send(bindTo('t-1', 22))
  for (const f of [TERM, DESK]) assert.deepEqual(plain(draw(a.s, f).tree), plain(draw(b.s, f).tree))
})

test('A8: msgs reduced before any effect is answered draw the pane each one-at-a-time order draws', () => {
  const v = taskRecord('Fix login')
  const one = started().write(RECORD('t-1'), v, 6).write(RECORD('t-2'), taskRecord('Second'), 7)
  one.send(bindTo('t-1', 20)).send(unbind(21)).send(bindTo('t-2', 22))
  const many = started().write(RECORD('t-1'), v, 6).write(RECORD('t-2'), taskRecord('Second'), 7)
  const effects: Effect[] = []
  for (const m of [bindTo('t-1', 20), unbind(21), bindTo('t-2', 22)]) {
    const r = reduce(many.s, m)
    many.s = r.state
    effects.push(...r.effects)
  }
  const todo = [...effects]
  while (todo.length) {
    const msg = answer(many.w, many.cache, todo.shift()!)
    if (!msg) continue
    const r = reduce(many.s, msg)
    many.s = r.state
    todo.push(...r.effects)
  }
  assert.deepEqual(plain(draw(one.s).tree), plain(draw(many.s).tree))
  assert.ok(texts(draw(many.s).tree).some((t) => /Second/.test(t)))
})

test('D73: the pick list is buttons under the own view; a press dispatches pick, the picked view a way back', () => {
  const summary: ProgressSummary = { id: 't-2', project: 'repo', title: 'Other task', stage: null, progress: 'step 1 of 12', turn: null, files: null, holder: null, mode: 'interactive', updatedAt: 0 }
  const s: State = { ...started().s, pickList: [summary], pickReadAt: new Date(2026, 10, 24, 9, 5).getTime() }
  const term = draw(s, TERM)
  const list = byKey(term.tree, 'pick-list')!
  assert.equal(list.props.marginTop, 0)
  assert.ok(texts(list).includes('Other open tasks · read 09:05'))
  const button = byKey(term.tree, 'pick-0')!
  assert.ok(Array.isArray(button.props.children))
  press(button)
  assert.equal(term.sent[0].kind, 'pick')
  assert.equal((term.sent[0] as { id: string }).id, 't-2')
  // A desktop draws the list under the Svg with labelled plain buttons.
  const desk = draw(s, DESK).tree as Node
  assert.equal(desk.type, 'Box')
  assert.equal(byKey(desk, 'pick-0')?.props.plain, true)
  assert.equal(byKey(desk, 'pick-list')?.props.marginTop, 'md')
  // Picked: a back button on top, no pick list.
  const picked: State = { ...s, picked: { id: 't-2', project: 'repo', view: null, archived: false, spec: null } }
  const p = draw(picked, TERM)
  assert.equal(byKey(p.tree, 'pick-list'), undefined)
  press(byKey(p.tree, 'pick-back'))
  assert.equal(p.sent[0].kind, 'unpick')
  // Picked from the floor: back to the floor.
  const f = draw({ ...picked, view: 'floor' }, TERM)
  press(byKey(f.tree, 'floor-back'))
  assert.deepEqual(f.sent, [{ kind: 'floor-back' }])
})

test('Files: the terminal links a path that is there; a desktop draws a chip whose copy dispatches the press surface', () => {
  const base = started().write(RECORD('t-1'), taskRecord('Fix login'), 6).send(bindTo('t-1', 20)).s
  const docs: Docs = {
    key: 't-1@6',
    id: 't-1',
    repo: '/repo',
    list: [
      { label: 'Task record', kind: 'path', target: '/h/repo/tasks/t-1', group: 'task', role: 'record', pathKind: 'dir' },
      { label: 'Branch', kind: 'copy', target: 'fix-login', group: 'task', role: 'branch' },
    ],
    exists: {},
    taskFiles: null,
  }
  const s: State = { ...base, ownDocs: docs }
  const term = draw(s, TERM)
  assert.ok(texts(term.tree).includes('Files'))
  const link = all(term.tree).find((n) => n.type === 'Link' && String(n.props.href).startsWith('file://'))
  assert.equal(link?.props.href, 'file:///h/repo/tasks/t-1')
  const desk = draw(s, DESK)
  assert.ok(byKey(desk.tree, 'files-list'))
  assert.equal(byKey(desk.tree, 'chip-0')?.props.borderStyle, 'round')
  press(byKey(desk.tree, 'copy-1'), { surface: 'desktop' })
  assert.deepEqual(desk.sent, [{ kind: 'copy', resource: docs.list[1], surface: 'desktop' }])
  // The folder's Finder action: a phone press says mobile, and reduce does nothing with it.
  const finder = all(desk.tree).find((n) => n.type === 'Button' && String(n.props.key).startsWith('finder-'))
  press(finder, { surface: 'mobile' })
  const sent = desk.sent[1]
  assert.equal(sent.kind, 'open-file')
  assert.equal((sent as { mobile: boolean }).mobile, true)
  assert.deepEqual(reduce(s, sent).effects, [])
})

function floorState(over: Partial<State> = {}): State {
  const summary: ProgressSummary = { id: 't-1', project: 'repo', title: 'Fix login', stage: 'Spec', progress: 'step 4 of 12', turn: 'waiting', files: null, holder: null, mode: 'interactive', updatedAt: 0 }
  const floor: FloorModel = {
    tasks: [{ id: 't-1', project: 'repo', title: 'Fix login', status: 'running', stage: 'spec', holder: null, mode: 'interactive', waiting: true, summary }],
    items: [{ id: 'q-1', project: 'repo', kind: 'question', blocking: true, title: 'Pick one', body: 'Line one\nLine two', questions: [{ question: 'Which?', options: ['A', 'B'] }] }],
  }
  return { ...started().s, view: 'floor', floor, ...over }
}

test('D109: the floor draws a button per task and item row; presses dispatch pick and floor-item', () => {
  const s = floorState()
  const { tree, sent } = draw(s, TERM)
  const root = tree as Node
  assert.equal(root.type, 'Box')
  assert.equal(root.props.flexDirection, 'column')
  const task = byKey(tree, 'task-repo/t-1')!
  assert.equal(task.props.plain, true)
  assert.equal((task.props.children as Node[])[0].props.wrap, 'truncate-end')
  const item = byKey(tree, 'item-repo/q-1')!
  // The title line wraps; the task's second line truncates.
  const title = (root.props.children as Node[])[0]
  assert.equal(title.type, 'Text')
  assert.equal(title.props.wrap, undefined)
  press(task)
  press(item)
  assert.equal(sent[0].kind, 'pick')
  assert.deepEqual({ ...sent[0], now: 0 }, { kind: 'pick', id: 't-1', project: 'repo', spec: 'Fix login', now: 0 })
  assert.deepEqual(sent[1], { kind: 'floor-item', key: 'repo/q-1' })
  // Closed: no detail.
  assert.equal(byKey(tree, 'choices-repo/q-1-0'), undefined)
  // The same tree on every surface, the floor draws no Svg.
  assert.deepEqual(plain(draw(s, DESK).tree), plain(tree))
  assert.deepEqual(renderEntry(s, EL, DESK), { surface: 'desktop', view: 'floor', kind: 'tree', tasks: 1, items: 1 })
})

test('D110: an opened item draws its body and choices; a phone press says mobile and Confirm dispatches the args', () => {
  const s = floorState({ floorOpen: 'repo/q-1', floorChoices: { 'Which?': 'A' } })
  const { tree, sent } = draw(s, PHONE)
  assert.equal(byKey(tree, 'body-repo/q-1-0')?.props.children?.toString(), '    Line one')
  const choices = byKey(tree, 'choices-repo/q-1-0')!
  const labels = (choices.props.children as Node[]).map((n) => n.props.label)
  assert.deepEqual(labels, ['✓ A', 'B'])
  press(byKey(tree, 'choice-repo/q-1-0-1'), { surface: 'mobile' })
  const choice = sent[0]
  assert.equal(choice.kind, 'floor-choice')
  assert.equal((choice as { mobile: boolean }).mobile, true)
  // reduce turns it into a wait for Confirm, and the next draw shows it.
  const waiting = reduce(s, choice).state
  const confirm = draw(waiting, PHONE)
  const button = byKey(confirm.tree, 'confirm-repo/q-1')!
  assert.equal(button.props.label, 'Confirm on the Mac: B')
  assert.equal(byKey(confirm.tree, 'choices-repo/q-1-0'), undefined)
  press(button)
  press(byKey(confirm.tree, 'cancel-repo/q-1'))
  assert.deepEqual(confirm.sent, [{ kind: 'floor-confirm', args: ['answer', 'q-1', '--project', 'repo', '--choice', 'Which?=B'] }, { kind: 'floor-cancel' }])
})
