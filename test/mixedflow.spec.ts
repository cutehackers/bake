import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyFlow, afterSlice, stepFlow } from '../lib/mixedflow.ts'
import type { Flow, FlowInput } from '../lib/mixedflow.ts'
import { BLOCKING } from '../lib/node/inbox.ts'
import type { ItemKind } from '../lib/node/inbox.ts'

const agent = (moved: FlowInput['moved'], extra: Partial<FlowInput> = {}): FlowInput => ({
  moved,
  spec_edited: false,
  stage: moved,
  has_task: true,
  ...extra,
})
const edit = (stage: FlowInput['stage'], extra: Partial<FlowInput> = {}): FlowInput => ({
  moved: null,
  spec_edited: true,
  stage,
  has_task: true,
  ...extra,
})

function run(inputs: FlowInput[], start: Flow = emptyFlow()): { flow: Flow; warnings: string[] } {
  let flow = start
  const warnings: string[] = []
  for (const input of inputs) {
    const r = stepFlow(flow, input)
    flow = r.flow
    if (r.warning) warnings.push(r.warning)
  }
  return { flow, warnings }
}

test('emptyFlow starts at zero', () => {
  assert.deepEqual(emptyFlow(), { slice: 0, implement: 0, spec_edited: false, warned: [] })
})

test('afterSlice: slice and later stages count, earlier do not', () => {
  assert.equal(afterSlice('slice'), true)
  assert.equal(afterSlice('implement'), true)
  assert.equal(afterSlice('handoff'), true)
  assert.equal(afterSlice('spec-review'), false)
  assert.equal(afterSlice(null), false)
})

test('(a) fires when implement reaches 2 with no slice and an open task', () => {
  const r = run([agent('implement'), agent('implement')])
  assert.deepEqual(r.warnings, ['a'])
  assert.equal(r.flow.implement, 2)
  assert.deepEqual(r.flow.warned, ['a'])
})

test('(a) does not fire on the first implement call', () => {
  assert.deepEqual(run([agent('implement')]).warnings, [])
})

test('(a) does not fire when a slice call came before', () => {
  assert.deepEqual(run([agent('implement'), agent('slice'), agent('implement')]).warnings, [])
})

test('(a) does not fire without an open task', () => {
  const r = run([agent('implement', { has_task: false }), agent('implement', { has_task: false })])
  assert.deepEqual(r.warnings, [])
})

test('(a) fires once only', () => {
  const r = run([agent('implement'), agent('implement'), agent('implement'), agent('implement')])
  assert.deepEqual(r.warnings, ['a'])
})

test('(b) fires on implement after a spec edit past slice, with no slice call between', () => {
  const start: Flow = { ...emptyFlow(), slice: 1 }
  const r = run([edit('implement'), agent('implement')], start)
  assert.deepEqual(r.warnings, ['b'])
  assert.equal(r.flow.spec_edited, true)
})

test('(b) fires once only', () => {
  const start: Flow = { ...emptyFlow(), slice: 1 }
  const r = run([edit('implement'), agent('implement'), agent('implement'), edit('implement'), agent('implement')], start)
  assert.deepEqual(r.warnings, ['b'])
})

test('(b) does not fire when a slice call comes after the edit, and slice clears spec_edited', () => {
  const start: Flow = { ...emptyFlow(), slice: 1 }
  const mid = run([edit('implement'), agent('slice')], start)
  assert.equal(mid.flow.spec_edited, false)
  const r = run([agent('implement')], mid.flow)
  assert.deepEqual([...mid.warnings, ...r.warnings], [])
})

test('(b) ignores spec edits before slice (spec, spec-review)', () => {
  const start: Flow = { ...emptyFlow(), slice: 1 }
  const r = run([edit('spec'), edit('spec-review'), agent('implement')], start)
  assert.equal(r.flow.spec_edited, false)
  assert.deepEqual(r.warnings, [])
})

test('subagent calls do not count spec_edited, slice or implement', () => {
  const start: Flow = { ...emptyFlow(), slice: 1 }
  const r = run([edit('implement', { subagent: true }), agent('implement')], start)
  assert.equal(r.flow.spec_edited, false)
  assert.deepEqual(r.warnings, [])
  const s = run([agent('implement', { subagent: true }), agent('implement', { subagent: true })])
  assert.equal(s.flow.implement, 0)
  assert.deepEqual(s.warnings, [])
})

test('stepFlow does not mutate its input flow', () => {
  const start = emptyFlow()
  stepFlow(start, agent('implement'))
  stepFlow(start, edit('implement'))
  assert.deepEqual(start, emptyFlow())
})

test('(a) and (b) can both fire in one run, each once', () => {
  const r = run([agent('implement'), edit('implement'), agent('implement'), agent('implement')])
  assert.deepEqual(r.warnings.sort(), ['a', 'b'])
})

test('lib/mixedflow.ts uses no node built-ins', async () => {
  const { readFileSync } = await import('node:fs')
  const src = readFileSync(new URL('../lib/mixedflow.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /from ['"]node:/)
})

test('inbox: mixed-flow is a non-blocking kind', () => {
  const kind: ItemKind = 'mixed-flow'
  assert.equal(BLOCKING.includes(kind), false)
})
