// spec 2026-11-24-arch-restructure A8 (I6, D11, D12, F3): the pane's State and reduce, run with node:test. A small
// in-memory world answers the effects the way mod's effects side does (an MtimeCache per read), so a test can play
// the events of a session in any order and look at the State that comes out.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drawSig, drawn, initialState, reduce } from '../mod/state.ts'
import type { Effect, Msg, State } from '../mod/state.ts'
import { resolveContext } from '../lib/context.ts'
import type { GitFacts } from '../lib/context.ts'
import { parseTaskRecord } from '../lib/io.ts'
import type { ParsedRecord } from '../lib/record/record.ts'
import type { BakeEvent } from '../lib/types.ts'

const SID = 'sess-A'
const ENV = { BAKE_HOME: '/h', HOME: '/u' }
const GIT: GitFacts = { remote: null, commonDir: '/repo/.git', topLevel: '/repo' }
const RECORD = (id: string) => `/h/repo/tasks/${id}/events.jsonl`
const OWN_STATE = `/h/repo/state/${SID}.json`

interface World {
  files: Map<string, { mtime: number; text: string }>
  // Paths whose read fails although the file is there.
  unreadable: Set<string>
  // The MtimeCaches of the effects side, by cache name and path.
  cache: Map<string, { mtime: number; value: unknown }>
  // Every effect the world was asked to run.
  seen: Effect[]
}

function world(): World {
  return { files: new Map(), unreadable: new Set(), cache: new Map(), seen: [] }
}

function write(w: World, path: string, text: string, mtime: number): void {
  w.files.set(path, { mtime, text })
}

function line(ev: Record<string, unknown>): string {
  return JSON.stringify({ at: 1_000, ...ev }) + '\n'
}

function cached<T>(w: World, name: string, path: string, forget: boolean, parse: (t: string) => T): { value: T | null; mtime: number | null; changed: boolean } {
  const key = name + ':' + path
  if (forget) w.cache.delete(key)
  const known = w.cache.get(key) as { mtime: number; value: T } | undefined
  const f = w.files.get(path)
  if (!f) {
    w.cache.delete(key)
    return { value: null, mtime: null, changed: known !== undefined }
  }
  if (known && known.mtime === f.mtime) return { value: known.value, mtime: f.mtime, changed: false }
  if (w.unreadable.has(path)) return known ? { value: known.value, mtime: known.mtime, changed: false } : { value: null, mtime: null, changed: false }
  const value = parse(f.text)
  w.cache.set(key, { mtime: f.mtime, value })
  return { value, mtime: f.mtime, changed: true }
}

function ctxNow(): ReturnType<typeof resolveContext> {
  return resolveContext({ cwd: '/repo', base: '/repo', env: ENV, git: GIT, adapters: [] })
}

// What mod's effects side answers. null: no answer (UI work).
function answer(w: World, e: Effect): Msg | null {
  w.seen.push(e)
  switch (e.kind) {
    case 'load-project':
      return { kind: 'project-loaded', cont: e.cont, facts: { cwd: '/repo', env: ENV, key: null, project: null, keyGit: null, cwdGit: GIT }, adapters: [], ctx: ctxNow()!, sessionId: SID, userHome: '/u', unattended: false, debug: false, surfaces: [], now: e.cont.pass.now }
    case 'load-adapters':
      return { kind: 'adapters-loaded', cont: e.cont, changed: false }
    case 'read-pointer': {
      const f = w.files.get(e.path)
      return { kind: 'pointer-read', cont: e.cont, path: e.path, value: f ? JSON.parse(f.text) : null }
    }
    case 'read-own-state': {
      const r = cached(w, 'own-state', e.path, e.forget, (t) => JSON.parse(t) as Record<string, unknown>)
      return { kind: 'own-state-read', cont: e.cont, path: e.path, value: r.value, changed: r.changed }
    }
    case 'read-record': {
      const r = cached<ParsedRecord>(w, e.which + '-record', e.path, e.forget, parseTaskRecord)
      return { kind: 'record-read', cont: e.cont, which: e.which, id: e.id, project: e.project, path: e.path, mtime: r.mtime, value: r.value, changed: r.changed, now: e.cont.pass.now }
    }
    case 'folder-exists':
      return { kind: 'folder-checked', cont: e.cont, which: e.which, id: e.id, project: e.project, exists: [...w.files.keys()].some((k) => k.startsWith(e.path + '/')) }
    case 'make-docs':
      return { kind: 'docs-made', cont: e.cont, which: e.which, id: e.id, key: e.key, taskDir: e.taskDir, docs: { key: e.key, id: e.id, repo: '/repo', list: [], exists: {}, taskFiles: e.view.taskFiles } }
    case 'load-inbox':
      return { kind: 'inbox-loaded', cont: e.cont, items: [] }
    case 'read-spec-title': {
      const r = cached(w, 'spec', e.path, e.forget, (t) => t.split('\n')[0].replace(/^#\s*/, ''))
      return { kind: 'spec-title-read', cont: e.cont, path: e.path, value: r.value, facts: null }
    }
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

// Answers every effect, first in first out, until none is left.
function settle(w: World, out: { state: State; effects: Effect[] }): State {
  let s = out.state
  const todo = [...out.effects]
  while (todo.length) {
    const m = answer(w, todo.shift()!)
    if (!m) continue
    const r = reduce(s, m)
    s = r.state
    todo.push(...r.effects)
  }
  return s
}

function send(w: World, s: State, m: Msg): State {
  return settle(w, reduce(s, m))
}

function started(w: World): State {
  return send(w, initialState(), { kind: 'start', now: 10 })
}

const bash = (input: Record<string, unknown>): BakeEvent => ({ kind: 'tool', phase: 'post', tool: 'Bash', input })
const bindTo = (id: string, now: number): Msg => ({ kind: 'event', ev: bash({ command: `bake task bind ${id}`, _task: id }), now })
const unbind = (now: number): Msg => ({ kind: 'event', ev: bash({ command: 'bake task unbind', _task: 'none' }), now })
const prompt = (now: number): Msg => ({ kind: 'event', ev: { kind: 'prompt', text: 'go on' }, now })

// The State without the pass bookkeeping (which pass number ran, whether one is in flight).
function values(s: State): Omit<State, 'busy' | 'queue' | 'seq'> {
  const { busy: _b, queue: _q, seq: _n, ...rest } = s
  return rest
}

const READS = new Set(['load-project', 'load-adapters', 'read-pointer', 'read-own-state', 'read-record', 'folder-exists', 'make-docs', 'read-spec-title', 'load-inbox', 'read-title', 'load-pick-list', 'load-floor'])

const taskRecord = (title: string) => line({ type: 'created', mode: 'interactive', title, project: 'repo' }) + line({ type: 'bound', session_id: SID })

test('start reads the context, then this session state file once, and nothing is left in flight', () => {
  const w = world()
  write(w, OWN_STATE, JSON.stringify({ task_id: 't-1' }), 5)
  write(w, RECORD('t-1'), taskRecord('Fix login'), 6)
  const s = started(w)
  assert.equal(s.ctx?.key, 'repo')
  assert.equal(s.taskId, 't-1')
  assert.equal(s.task?.title, 'Fix login')
  assert.equal(drawn(s).ctx?.title, 'Fix login')
  assert.equal(s.busy, false)
  assert.deepEqual(s.queue, [])
  assert.deepEqual(w.seen.filter((e) => e.kind === 'read-pointer').map((e) => (e as { path: string }).path), [OWN_STATE])
})

test('A8: a subagent event, a turn of a subagent and a floor tick with the floor closed read nothing', () => {
  const w = world()
  const s = started(w)
  for (const m of [
    { kind: 'event', ev: bash({ command: 'ls', _task: 'other' }), agentId: 'agent-1', now: 20 },
    { kind: 'turn', agentId: 'agent-1', now: 21 },
    { kind: 'floor-tick', now: 22 },
  ] as Msg[]) {
    const r = reduce(s, m)
    assert.deepEqual(r.effects, [], m.kind)
    assert.equal(r.state, s, m.kind)
  }
  // An own event reads again.
  const own = reduce(s, prompt(23))
  assert.ok(own.effects.some((e) => READS.has(e.kind)))
})

test('A8: reduce never asks for a timer; the floor runs while view is floor and a closed pane stops it', () => {
  const w = world()
  let s = started(w)
  s = send(w, s, bindTo('t-1', 20))
  s = send(w, s, { kind: 'floor-command', now: 30 })
  assert.equal(s.view, 'floor')
  assert.ok(w.seen.some((e) => e.kind === 'load-floor'))
  s = send(w, s, { kind: 'ui-close', id: 'bake' })
  assert.equal(s.view, 'session')
  assert.deepEqual(reduce(s, { kind: 'floor-tick', now: 40 }).effects, [])
  const kinds = new Set(w.seen.map((e) => e.kind))
  for (const k of kinds) assert.ok(READS.has(k) || ['open-pane', 'invalidate', 'pass-done', 'toast', 'write-file'].includes(k), k)
})

test('F3: a failed record read keeps the State as an unchanged read does, and the pane draws the same', () => {
  const w = world()
  write(w, RECORD('t-1'), taskRecord('Fix login'), 6)
  let s = started(w)
  s = send(w, s, bindTo('t-1', 20))
  assert.equal(s.task?.title, 'Fix login')
  // The next own event: answer everything up to the record read, then fail it.
  let r = reduce(s, prompt(30))
  let pending = [...r.effects]
  let mid = r.state
  let read: Effect | undefined
  while (pending.length) {
    const e = pending.shift()!
    if (e.kind === 'read-record') {
      read = e
      break
    }
    const m = answer(w, e)
    if (!m) continue
    r = reduce(mid, m)
    mid = r.state
    pending.push(...r.effects)
  }
  assert.ok(read && read.kind === 'read-record')
  const failed = reduce(mid, { kind: 'failed', effect: read, error: 'EIO' })
  const unchanged = reduce(mid, { kind: 'record-read', cont: read.cont, which: 'own', id: read.id, project: read.project, path: read.path, mtime: 6, value: null, changed: false, now: 30 })
  assert.deepEqual(failed.state, unchanged.state)
  assert.deepEqual(values(failed.state), values(s))
  assert.equal(drawSig(failed.state), drawSig(s))
})

test('F3: a failed floor round keeps the last floor and does not open the pane', () => {
  const w = world()
  let s = started(w)
  s = send(w, s, { kind: 'floor-command', now: 30 })
  const before = s
  const r = reduce(s, { kind: 'floor-tick', now: 40 })
  const adapters = r.effects.find((e) => e.kind === 'load-adapters')!
  const r2 = reduce(r.state, answer(w, adapters)!)
  const floor = r2.effects.find((e) => e.kind === 'load-floor')!
  const r3 = reduce(r2.state, { kind: 'failed', effect: floor, error: 'boom' })
  assert.deepEqual(values(r3.state), values(before))
  assert.equal(r3.state.busy, false)
  assert.ok(!r3.effects.some((e) => e.kind === 'open-pane' || e.kind === 'invalidate'))
})

test('review finding 1: a floor tick while a pass runs is dropped, so floor rounds never pile up in the queue', () => {
  const w = world()
  let s = started(w)
  s = send(w, s, { kind: 'floor-command', now: 30 })
  const r = reduce(s, { kind: 'floor-tick', now: 40 })
  assert.equal(r.state.busy, true)
  const again = reduce(r.state, { kind: 'floor-tick', now: 50 })
  assert.deepEqual(again.effects, [])
  assert.deepEqual(again.state.queue, r.state.queue)
  assert.equal(again.state.seq, r.state.seq)
})

test('F3: a failed adapter reload goes on with the event as before', () => {
  const w = world()
  write(w, RECORD('t-1'), taskRecord('Fix login'), 6)
  const s = started(w)
  const r = reduce(s, bindTo('t-1', 20))
  const adapters = r.effects.find((e) => e.kind === 'load-adapters')!
  const after = settle(w, reduce(r.state, { kind: 'failed', effect: adapters, error: 'EACCES' }))
  assert.equal(after.taskId, 't-1')
  assert.equal(after.task?.title, 'Fix login')
})

test('A8: the record moving before or after the bind gives the same State on the next own event', () => {
  const v1 = taskRecord('Fix login')
  const v2 = v1 + line({ type: 'pushed', branch: 'fix-login' })
  // The record moves after the bind; the next own event reads it.
  const a = world()
  write(a, RECORD('t-1'), v1, 6)
  let sa = started(a)
  sa = send(a, sa, bindTo('t-1', 20))
  write(a, RECORD('t-1'), v2, 9)
  sa = send(a, sa, prompt(30))
  // The record moved before the bind.
  const b = world()
  write(b, RECORD('t-1'), v2, 9)
  let sb = started(b)
  sb = send(b, sb, bindTo('t-1', 20))
  sb = send(b, sb, prompt(30))
  assert.equal(sa.task?.branch, 'fix-login')
  assert.deepEqual(sa, sb)
})

test('A8: bind, unbind and bind again draws as one bind; the record is read again after the unbind', () => {
  const v = taskRecord('Fix login')
  const a = world()
  write(a, RECORD('t-1'), v, 6)
  let sa = started(a)
  sa = send(a, sa, bindTo('t-1', 20))
  sa = send(a, sa, unbind(21))
  assert.equal(sa.taskId, null)
  assert.equal(drawn(sa).ctx, undefined)
  sa = send(a, sa, bindTo('t-1', 22))
  const b = world()
  write(b, RECORD('t-1'), v, 6)
  let sb = started(b)
  sb = send(b, sb, bindTo('t-1', 22))
  assert.deepEqual(values(sa), values(sb))
  assert.equal(drawSig(sa), drawSig(sb))
  // The second bind read the record again although its mtime had not moved.
  assert.equal(a.seen.filter((e) => e.kind === 'read-record' && e.forget).length, 2)
})

test('A8: msgs that come while a pass is in flight wait and apply in order, as if each had settled first', () => {
  const v = taskRecord('Fix login')
  // One at a time.
  const a = world()
  write(a, RECORD('t-1'), v, 6)
  write(a, RECORD('t-2'), taskRecord('Second'), 7)
  let sa = started(a)
  sa = send(a, sa, bindTo('t-1', 20))
  sa = send(a, sa, unbind(21))
  sa = send(a, sa, bindTo('t-2', 22))
  // All three before any effect is answered.
  const b = world()
  write(b, RECORD('t-1'), v, 6)
  write(b, RECORD('t-2'), taskRecord('Second'), 7)
  let sb = started(b)
  const effects: Effect[] = []
  for (const m of [bindTo('t-1', 20), unbind(21), bindTo('t-2', 22)]) {
    const r = reduce(sb, m)
    sb = r.state
    effects.push(...r.effects)
  }
  assert.equal(sb.queue.length, 2)
  sb = settle(b, { state: sb, effects })
  assert.deepEqual(sa, sb)
  assert.equal(sb.taskId, 't-2')
  assert.equal(sb.task?.title, 'Second')
})

test('A8: a record result for a task the session no longer points at is dropped', () => {
  const w = world()
  write(w, RECORD('t-1'), taskRecord('Fix login'), 6)
  let s = started(w)
  s = send(w, s, bindTo('t-1', 20))
  const before = s
  s = send(w, s, unbind(21))
  const r = reduce(s, {
    kind: 'record-read',
    cont: { pass: { kind: 'apply', ev: null, now: 22, seq: 99 }, step: 'task' },
    which: 'own',
    id: 't-1',
    project: 'repo',
    path: RECORD('t-1'),
    mtime: 7,
    value: parseTaskRecord(taskRecord('Other')),
    changed: true,
    now: 22,
  })
  assert.equal(r.state.task, null)
  assert.equal(before.task?.title, 'Fix login')
})

test('D57: a project skill run waits for the task the hook names in this session state file', () => {
  const w = world()
  let s = started(w)
  assert.equal(s.awaitTask, true)
  write(w, OWN_STATE, JSON.stringify({ pending_task: 'x' }), 7)
  s = send(w, s, prompt(20))
  assert.equal(s.taskId, null)
  write(w, OWN_STATE, JSON.stringify({ task_id: 't-9' }), 8)
  write(w, RECORD('t-9'), taskRecord('Made by hook'), 9)
  s = send(w, s, prompt(21))
  assert.equal(s.taskId, 't-9')
  assert.equal(s.awaitTask, false)
  assert.equal(s.task?.title, 'Made by hook')
})

test('D45: a missing task folder means archived: what was read stays and the pointer goes', () => {
  const w = world()
  write(w, RECORD('t-1'), taskRecord('Fix login'), 6)
  let s = started(w)
  s = send(w, s, bindTo('t-1', 20))
  w.files.delete(RECORD('t-1'))
  s = send(w, s, prompt(21))
  assert.equal(s.taskId, null)
  assert.equal(s.taskArchived, true)
  assert.equal(drawn(s).ctx?.archived, true)
})

test('D73: picking a task draws it view only; back goes to this session', () => {
  const w = world()
  write(w, RECORD('t-2'), taskRecord('Other task'), 6)
  let s = started(w)
  s = send(w, s, { kind: 'pick', id: 't-2', now: 20 })
  assert.equal(s.taskId, null)
  assert.equal(drawn(s).ctx?.picked, true)
  assert.equal(drawn(s).ctx?.title, 'Other task')
  s = send(w, s, { kind: 'unpick', now: 21 })
  assert.equal(s.picked, null)
  assert.equal(drawn(s).ctx, undefined)
})

test('D110: a floor answer from a phone waits for Confirm; from the Mac it runs bake and reads the floor again', () => {
  const w = world()
  let s = started(w)
  s = send(w, s, { kind: 'floor-command', now: 30 })
  const item = { id: 'q-1', project: 'repo', kind: 'question', blocking: true, title: 'Pick one', questions: [{ question: 'Which?', options: ['A', 'B'] }] }
  const phone = reduce(s, { kind: 'floor-choice', item, question: 'Which?', option: 'A', questions: 1, mobile: true })
  assert.deepEqual(phone.state.floorConfirm?.args, ['answer', 'q-1', '--project', 'repo', '--choice', 'Which?=A'])
  assert.ok(!phone.effects.some((e) => e.kind === 'run-bake'))
  const mac = reduce(s, { kind: 'floor-choice', item, question: 'Which?', option: 'A', questions: 1, mobile: false })
  assert.deepEqual(mac.effects, [{ kind: 'run-bake', args: ['answer', 'q-1', '--project', 'repo', '--choice', 'Which?=A'] }])
  const ran = reduce(mac.state, { kind: 'bake-ran', result: { exitCode: 0, stdout: 'answered q-1\n' }, now: 40 })
  assert.deepEqual(ran.effects[0], { kind: 'toast', text: 'answered q-1' })
  assert.ok(ran.effects.some((e) => e.kind === 'load-adapters'))
  assert.equal(ran.state.floorSig, '')
})
