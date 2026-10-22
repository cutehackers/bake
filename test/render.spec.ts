import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nodeStatus, paneModel, renderLines, renderSvg, renderFloorLines, renderFloorSvg } from '../lib/render.ts'
import { BAKE_GRAPH } from '../lib/adapter.ts'
import { emptyState } from '../lib/types.ts'
import type { StageState } from '../lib/types.ts'

const state = (over: Partial<StageState>): StageState => ({ ...emptyState('s', 'sgp-981-app', 0), ...over })

test('node statuses follow the example render in SPEC §4.6', () => {
  const s = state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true })
  const st = (id: string) => nodeStatus(BAKE_GRAPH, s, BAKE_GRAPH.nodes.find((n) => n.id === id)!)
  assert.equal(st('intake'), 'done')
  assert.equal(st('research'), 'off-route')
  assert.equal(st('interview'), 'skipped')
  assert.equal(st('spec'), 'done')
  assert.equal(st('spec-review'), 'waiting')
  assert.equal(st('slice'), 'pending')
})

test('svg shows waiting, route and escapes labels', () => {
  const s = state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true })
  const svg = renderSvg(paneModel(BAKE_GRAPH, s, 'ship'))
  assert.match(svg, /^<svg /)
  assert.match(svg, /WAITING ON YOU/)
  assert.match(svg, /route: Design-first/)
  assert.match(svg, /\[Design-first\]/)
  const odd = renderSvg(paneModel({ ...BAKE_GRAPH, nodes: [{ id: 'intake', label: '<x&y>' }] }, s, 'ship'))
  assert.match(odd, /&lt;x&amp;y&gt;/)
})

test('terminal lines mark current with actor and uncertain', () => {
  const s = state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'], uncertain: true, actor: 'implementer' })
  const lines = renderLines(paneModel(BAKE_GRAPH, s, 'ship'))
  const cur = lines.find((l) => l.text.includes('Implementation'))!
  assert.match(cur.text, /▶ Implementation \? {2}now \(implementer\)/)
  assert.equal(cur.color, 'blue')
  assert.ok(lines.some((l) => l.text.includes('[Direct]')))
})

test('no stage yet: everything pending', () => {
  const m = paneModel(BAKE_GRAPH, state({}), 'bake')
  assert.ok(m.nodes.every((n) => n.status === 'pending'))
  assert.match(renderLines(m)[1].text, /not chosen/)
})

test('floor lists tasks and blocking items first', () => {
  const f = {
    tasks: [{ id: 't1', project: 'p', title: 'fix', status: 'waiting', stage: 'spec-review' }],
    items: [
      { id: 'i2', project: 'p', kind: 'pr', blocking: false, title: 'PR ready' },
      { id: 'i1', project: 'p', kind: 'gate', blocking: true, title: 'Approve spec?' },
    ],
  }
  const lines = renderFloorLines(f)
  const txt = lines.map((l) => l.text).join('\n')
  assert.match(txt, /p\/t1 {2}waiting @ spec-review/)
  assert.match(txt, /1 blocking, 1 other/)
  assert.ok(txt.indexOf('Approve spec?') < txt.indexOf('PR ready'))
  assert.match(renderFloorSvg(f), /Approve spec\?/)
})
