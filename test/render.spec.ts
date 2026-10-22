import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nodeStatus, paneModel, renderLines, renderSvg, renderFloorLines, renderFloorSvg } from '../lib/render.ts'
import { BAKE_GRAPH } from '../lib/adapter.ts'
import { emptyState } from '../lib/types.ts'
import type { StageState } from '../lib/types.ts'

const state = (over: Partial<StageState>): StageState => ({ ...emptyState('s', 'team-app', 0), ...over })
const text = (s: StageState, skill = 'ship') => renderLines(paneModel(BAKE_GRAPH, s, skill)).map((l) => l.text).join('\n')

test('node statuses: done, current, waiting, skipped (on route, passed), pending, off-route', () => {
  const s = state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true })
  const st = (id: string) => nodeStatus(BAKE_GRAPH, s, BAKE_GRAPH.nodes.find((n) => n.id === id)!)
  assert.equal(st('intake'), 'done')
  assert.equal(st('research'), 'off-route')
  assert.equal(st('interview'), 'skipped')
  assert.equal(st('spec'), 'done')
  assert.equal(st('spec-review'), 'waiting')
  assert.equal(st('slice'), 'pending')
})

test('SPEC §4.6 example: a YOUR TURN card, step count on the route, phases, you marks, off-route summary', () => {
  const s = state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true })
  const t = text(s)
  assert.match(t, /bake · team-app · ship/)
  assert.match(t, /Design-first · step 5 of 12/)
  assert.match(t, /⏸ YOUR TURN · Spec review/)
  assert.match(t, /Read the spec, then answer the question in the chat\./)
  assert.match(t, /Next: Task breakdown · you will be asked$/m)
  // Finished and later phases fold into one line each; only the current phase lists its steps.
  assert.match(t, /^  ✓ UNDERSTAND$/m)
  assert.match(t, /^      Intake, Triage → Design-first$/m)
  assert.match(t, /^  ● DESIGN$/m)
  assert.match(t, /^ {4}– Interview +skipped$/m)
  assert.match(t, /^ {4}✓ Spec$/m)
  assert.match(t, /^ {4}⏸ Spec review +you$/m)
  assert.match(t, /^ {4}○ Task breakdown +you$/m)
  assert.match(t, /^  ○ BUILD +you$/m)
  assert.match(t, /^      Plan, Implementation, Acceptance$/m)
  assert.match(t, /^  ○ CHECK$/m)
  assert.match(t, /^  ○ DELIVER +you$/m)
  assert.doesNotMatch(t, /○ Research/)
  assert.match(t, /Not on this route: Research$/m)
  const body = t.slice(t.indexOf('UNDERSTAND'))
  assert.ok(body.indexOf('DESIGN') < body.indexOf('Spec review') && body.indexOf('Spec review') < body.indexOf('BUILD'))
})

test('while an agent works the card says what is happening and who does it; colour is never the only signal', () => {
  const s = state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'], actor: 'implementer' })
  const lines = renderLines(paneModel(BAKE_GRAPH, s, 'bake'))
  const t = lines.map((l) => l.text).join('\n')
  assert.match(t, /Direct · step 4 of 8/)
  assert.match(t, /● Now · Implementation/)
  assert.match(t, /Writing code, tests first \(implementer\)/)
  assert.match(t, /^ {4}– Plan +skipped$/m)
  assert.match(t, /^      Intake, Triage → Direct$/m)
  // A phase the route skips entirely is named once, not stage by stage.
  assert.match(t, /Not on this route: Design$/m)
  // The card says what comes next.
  assert.match(t, /Next: Acceptance$/m)
  assert.match(text(state({ stage: 'triage', route: 'direct', done: ['intake'] })), /Next: Plan · you may be asked$/m)
  const cur = lines.find((l) => /^ {4}● Implementation/.test(l.text))!
  assert.equal(cur.color, 'blue')
  assert.equal(cur.bold, true)
})

test('an estimated stage carries ?, and a question outside a gate still asks for the chat', () => {
  assert.match(text(state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'], uncertain: true })), /● Now · Implementation \?/)
  const t = text(state({ stage: 'intake', waiting: true }))
  assert.match(t, /⏸ YOUR TURN · Intake/)
  assert.match(t, /Answer the question in the chat\./)
})

test('before a route is chosen: only shared stages, the choices under triage, no step total', () => {
  const t = text(state({ stage: 'triage', done: ['intake'] }))
  assert.match(t, /Route not chosen yet · step 2/)
  assert.doesNotMatch(t, /Next: Plan/, 'the next stage depends on the route')
  assert.match(t, /Next: Direct, Design-first or Research-first/)
  assert.doesNotMatch(t, /Spec review|Interview|○ Research/)
  assert.match(t, /^ {4}● Triage$/m)
  assert.match(t, /^      Plan, Implementation, Acceptance$/m)
  assert.doesNotMatch(t, /Not on this route/)
})

test('a stage reached without a route announcement is still drawn', () => {
  const t = text(state({ stage: 'spec', done: ['intake', 'triage'] }))
  assert.match(t, /● Spec/)
})

test('not started: says how to start', () => {
  const t = text(state({}), 'ship')
  assert.equal(t.split('Not started').length - 1, 1, 'said once')
  assert.match(t, /Run \/ship <task> to start\./)
})

test('handoff: the card names the merge as the person\'s step', () => {
  const t = text(state({ stage: 'handoff', route: 'direct', done: ['intake', 'triage', 'implement', 'accept', 'verify', 'review'] }))
  assert.match(t, /Opening the pull request\. Then you review and merge it\./)
})

test('svg: same content, escaped labels, a card and one marker per step', () => {
  const s = state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true })
  const svg = renderSvg(paneModel(BAKE_GRAPH, s, 'ship'), 360)
  assert.match(svg, /^<svg /)
  assert.match(svg, /YOUR TURN · Spec review/)
  assert.match(svg, /step 5 of 12/)
  assert.match(svg, /Not on this route: Research/)
  assert.equal((svg.match(/data-phase=/g) ?? []).length, 5)
  assert.equal((svg.match(/data-step=/g) ?? []).length, 4)
  assert.match(svg, /Plan, Implementation, Acceptance/)
  assert.doesNotMatch(svg, />Research</)
  const odd = renderSvg(paneModel({ ...BAKE_GRAPH, nodes: [{ id: 'intake', label: '<x&y>' }] }, state({ stage: 'intake' }), 'ship'))
  assert.match(odd, /&lt;x&amp;y&gt;/)
  // Narrow panes wrap the card text instead of cutting it.
  const narrow = renderSvg(paneModel(BAKE_GRAPH, s, 'ship'), 260)
  assert.match(narrow, /Read the spec, then answer/)
  assert.match(narrow, /question in the chat\./)
  const tri = renderSvg(paneModel(BAKE_GRAPH, state({ stage: 'triage', done: ['intake'] }), 'bake'), 260)
  assert.match(tri, />Next: Direct, Design-first or</)
  assert.match(tri, />Research-first</)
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
