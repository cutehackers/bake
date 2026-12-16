// spec 2026-12-16-pane-activity A6–A9: the pane's own lines, the toggle, and Activity and the size classes drawn by view().
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drawSig, initialState, reduce } from '../mod/state.ts'
import type { State } from '../mod/state.ts'
import { view } from '../mod/view.ts'
import type { El, Frame } from '../mod/view.ts'
import { resolveContext } from '../lib/context.ts'
import { foldRecord, parseEvents } from '../lib/record/fold.ts'

interface Node {
  type: string
  props: Record<string, unknown>
}
const maker = (type: string) => (props: Record<string, unknown>): Node => ({ type, props })
const EL: El = { Box: maker('Box'), Text: maker('Text'), Button: maker('Button'), Link: maker('Link'), Svg: maker('Svg') }

function all(x: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(x)) for (const c of x) all(c, out)
  else if (x && typeof x === 'object' && 'type' in x) {
    const n = x as Node
    out.push(n)
    all(n.props.children, out)
  }
  return out
}
const texts = (tree: unknown): string[] => all(tree).filter((n) => n.type === 'Text').flatMap((n) => (n.props.children as unknown[]).filter((c) => typeof c === 'string') as string[])
const byKey = (tree: unknown, key: string): Node | undefined => all(tree).find((n) => n.props.key === key)

const MIN = 60_000
const T0 = 1_700_000_000_000
const line = (o: Record<string, unknown>) => JSON.stringify(o)
const stage = (m: number, st: string, extra: Record<string, unknown> = {}) => line({ type: 'stage', at: T0 + m * MIN, session_id: 's', stage: st, route: 'direct', done: [], waiting: false, uncertain: false, actor: null, ...extra })
const RECORD = [line({ type: 'created', at: T0, mode: 'interactive', title: 'Fix login', project: 'repo' }), stage(0, 'intake'), stage(2, 'implement'), stage(20, 'verify'), line({ type: 'verify', at: T0 + 22 * MIN, code: 1, tests: 3 }), stage(23, 'implement', { rework: { kind: 'rework', from: 'verify', round: 1 } })].join('\n') + '\n'

function bound(): State {
  const env = { BAKE_HOME: '/h', HOME: '/u' }
  const git = { remote: null, commonDir: '/repo/.git', topLevel: '/repo' }
  const ctx = resolveContext({ cwd: '/repo', base: '/repo', env, git, adapters: [] })!
  const task = foldRecord('t-1', parseEvents(RECORD).events)
  return { ...initialState(), ctx, facts: { cwd: '/repo', env, key: null, project: null, keyGit: git, cwdGit: git }, sessionId: 's', stage: { ...task.state!, project: 'repo' }, taskId: 't-1', task, placed: true }
}

const edit = (path: string, now: number) => ({ kind: 'event' as const, ev: { kind: 'tool' as const, phase: 'pre' as const, tool: 'Edit', input: { file_path: path } }, now })

test('A6: an own tool call is a line in memory, a bake command and a subagent call are not', () => {
  let s = bound()
  s = reduce(s, edit('/repo/src/a.ts', T0 + 25 * MIN)).state
  assert.equal(s.live.length, 1)
  assert.equal(s.live[0].text, 'Edit → repo/src/a.ts')
  assert.equal(s.live[0].task, 't-1')
  assert.equal(s.live[0].stage, 'implement')
  s = reduce(s, { kind: 'event', ev: { kind: 'tool', phase: 'pre', tool: 'Bash', input: { command: 'bake stage verify' } }, now: T0 }).state
  s = reduce(s, { ...edit('/x/y.ts', T0), agentId: 'sub' }).state
  assert.equal(s.live.length, 1)
  for (let i = 0; i < 60; i++) s = reduce(s, edit(`/r/f${i}.ts`, T0 + i)).state
  assert.equal(s.live.length, 30, 'a stage keeps its last 30')
  // another stage's lines stay while this one is busy
  const before = s.live.length
  s = reduce({ ...s, stage: { ...s.stage, stage: 'verify' } }, edit('/r/v.ts', T0 + 100)).state
  assert.equal(s.live.length, before + 1)
  assert.equal(s.live.filter((l) => l.stage === 'implement').length, 30)
})

test('A6: a new line moves the redraw signature, and the toggle opens and closes a row and redraws', () => {
  const s = bound()
  const before = drawSig(s)
  const n = reduce(s, edit('/repo/a.ts', T0 + 25 * MIN)).state
  assert.notEqual(drawSig(n), before)
  const open = reduce(n, { kind: 'activity-toggle', key: '1' })
  assert.deepEqual(open.state.activityOpen, ['1'])
  assert.deepEqual(open.effects, [{ kind: 'invalidate' }])
  assert.deepEqual(reduce(open.state, { kind: 'activity-toggle', key: '1' }).state.activityOpen, [])
})

const TERM: Frame = { surface: 'terminal', bodyColumns: 48 }
const DESK: Frame = { surface: 'desktop', bodyColumns: 48 }

test('A7: Activity lists the stays; the running one is open with its lines; a finished one with lines is a button', () => {
  let s = bound()
  s = reduce(s, edit('/repo/src/a.ts', T0 + 3 * MIN)).state
  s = reduce(s, edit('/repo/src/b.ts', T0 + 4 * MIN)).state
  s = reduce(s, edit('/repo/src/c.ts', T0 + 25 * MIN)).state
  const tree = view(s, EL, () => {}, TERM)
  const t = texts(tree)
  assert.ok(t.includes('Activity'))
  assert.ok(t.some((x) => /● Implementation · 2nd pass/.test(x)), 'the running row')
  assert.ok(t.some((x) => /since \d\d:\d\d/.test(x) && /again after Verification/.test(x)))
  assert.ok(t.some((x) => /✓ Intake/.test(x)))
  assert.ok(t.some((x) => /Edit → repo\/src\/c.ts/.test(x)), 'the running row shows its line')
  assert.ok(!t.some((x) => /Edit → repo\/src\/a.ts/.test(x)), 'a finished row is closed')
  const impl = byKey(tree, 'activity-1')
  assert.equal(impl?.type, 'Button')
  assert.deepEqual((impl?.props.children as string[])[0], '✓ Implementation ▸')
  const sent: unknown[] = []
  const again = view(s, EL, (m) => sent.push(m), TERM)
  ;(byKey(again, 'activity-1')?.props.onPress as () => void)()
  assert.deepEqual(sent, [{ kind: 'activity-toggle', key: '1' }])
  const opened = view({ ...s, activityOpen: ['1'] }, EL, () => {}, TERM)
  assert.ok(texts(opened).some((x) => /Edit → repo\/src\/a.ts/.test(x)))
  assert.ok(texts(opened).some((x) => /Edit → repo\/src\/b.ts/.test(x)))
  assert.match(String((byKey(opened, 'activity-1')?.props.children as string[])[0]), /▾/)
})

test('A7: a desktop pane draws Activity as plain Buttons and Text beside the picture, not inside it', () => {
  const s = bound()
  const tree = view(s, EL, () => {}, DESK)
  assert.equal(all(tree).filter((n) => n.type === 'Svg').length >= 1, true)
  const btn = byKey(tree, 'activity-2')
  assert.equal(btn?.type, 'Button')
  assert.equal(btn?.props.plain, true)
  assert.ok(texts(tree).includes('Activity'))
})

test('A8: the picture is drawn at a fixed width in px, and never past its class', () => {
  const s = bound()
  const w = (cols: number) => all(view(s, EL, () => {}, { surface: 'desktop', bodyColumns: cols })).find((n) => n.type === 'Svg')?.props.width
  assert.equal(w(30), 260)
  assert.equal(w(48), 384)
  assert.equal(w(70), 520)
  assert.equal(w(100), 520)
  assert.equal(w(120), 480)
  assert.equal(w(300), 480)
})

test('A9: a wide desktop pane has two columns: the card left, Activity right; narrower panes have one', () => {
  const s = bound()
  const wide = view(s, EL, () => {}, { surface: 'desktop', bodyColumns: 130 })
  assert.equal((wide as Node).props.flexDirection, 'row')
  const left = byKey(wide, 'pane-left')!
  const right = byKey(wide, 'pane-right')!
  assert.ok(all(left).some((n) => n.type === 'Svg'))
  assert.ok(!all(left).some((n) => n.props.key === 'activity'))
  assert.ok(all(right).some((n) => n.props.key === 'activity'))
  const one = view(s, EL, () => {}, { surface: 'desktop', bodyColumns: 60 })
  assert.equal((one as Node).props.flexDirection, 'column')
  assert.equal(byKey(one, 'pane-left'), undefined)
  const term = view(s, EL, () => {}, { surface: 'terminal', bodyColumns: 200 })
  assert.equal(byKey(term, 'pane-left'), undefined)
})

test('A7: a session with no task record draws no Activity', () => {
  const s = { ...bound(), taskId: null, task: null }
  assert.ok(!texts(view(s, EL, () => {}, TERM)).includes('Activity'))
})
