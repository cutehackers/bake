// D128 (spec 2026-12-07-pane-one-thing A1–A4): the pane says one thing first, keeps yellow for the person's turn,
// speaks no inside words, and keeps the lines above the stages within HEAD_LINES.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HEAD_LINES, paneModel } from '../lib/view/pane.ts'
import type { PaneSpecFacts, PaneTaskContext } from '../lib/view/pane.ts'
import { renderLines } from '../lib/draw/term.ts'
import { renderSvg } from '../lib/draw/svg.ts'
import { BAKE_GRAPH } from '../lib/adapter.ts'
import { emptyState } from '../lib/types.ts'
import type { StageState } from '../lib/types.ts'

const state = (over: Partial<StageState>): StageState => ({ ...emptyState('s', 'my-app', 0), ...over })
const mine: PaneTaskContext = { id: 't-0413', title: 'Add CSV export', holder: 'aaaa1111-session', mine: true, ended: null, archived: false }
const spec: PaneSpecFacts = {
  path: '/w/specs/2026-12-07-csv/spec.html',
  html: true,
  open: [
    { id: 'O1', title: 'Where the export button goes', recommended: 'In the report header' },
    { id: 'O2', title: 'Which columns', recommended: '' },
  ],
  criteria: { proven: 3, total: 7 },
  problems: 2,
}
const ALL_DONE = ['intake', 'triage', 'research', 'interview', 'spec', 'spec-review', 'slice', 'plan', 'implement', 'accept', 'verify', 'review'] as const

// Every kind of state the pane draws, with and without a task, at the default width.
const CASES: { name: string; s: StageState; ctx?: PaneTaskContext; spec?: PaneSpecFacts; you: boolean }[] = [
  { name: 'not started', s: state({}), you: false },
  { name: 'intake', s: state({ stage: 'intake' }), ctx: mine, you: false },
  { name: 'triage before a route', s: state({ stage: 'triage', done: ['intake'] }), ctx: mine, you: false },
  { name: 'a stage without a route', s: state({ stage: 'plan', done: ['intake', 'triage'], waiting: true }), ctx: mine, you: true },
  { name: 'writing the spec', s: state({ stage: 'spec', route: 'design-first', done: ['intake', 'triage'], actor: 'bake-specifier' }), ctx: mine, spec, you: false },
  { name: 'spec review with open decisions', s: state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true }), ctx: mine, spec, you: true },
  { name: 'spec review without facts', s: state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true }), ctx: mine, you: true },
  { name: 'slice', s: state({ stage: 'slice', route: 'design-first', done: ['intake', 'triage', 'spec', 'spec-review'], waiting: true }), ctx: mine, spec, you: true },
  { name: 'implement, estimated', s: state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'], uncertain: true }), ctx: mine, you: false },
  { name: 'review again', s: state({ stage: 'review', route: 'direct', done: ['intake', 'triage', 'implement', 'accept', 'verify'], rework: { kind: 'rework', from: 'review', round: 2, max: 3 }, rounds: { 'review>implement': 1 } }), ctx: mine, spec, you: false },
  { name: 'route changed', s: state({ stage: 'spec', route: 'design-first', done: ['intake', 'triage'], rework: { kind: 'route', from: 'implement', route: 'direct', round: 1 } }), ctx: mine, you: false },
  { name: 'handoff stopped', s: state({ stage: 'handoff', route: 'direct', done: [...ALL_DONE], waiting: true, blocked: 'no bake-reviewer Ready record for 366bbfd0' }), ctx: mine, you: true },
  { name: 'handoff waiting', s: state({ stage: 'handoff', route: 'direct', done: [...ALL_DONE], waiting: true }), ctx: mine, you: true },
  { name: 'held by another session', s: state({ stage: 'spec-review', route: 'design-first', waiting: true }), ctx: { ...mine, holder: 'bbbb2222cccc', mine: false }, you: true },
  { name: 'picked, view only', s: state({ stage: 'implement', route: 'direct' }), ctx: { ...mine, holder: 'bbbb2222cccc', mine: false, picked: true }, you: false },
  { name: 'ended with a PR', s: state({ stage: 'handoff', route: 'direct', waiting: true }), ctx: { ...mine, ended: 'pr' }, you: true },
  { name: 'archived', s: state({ stage: 'handoff', route: 'direct' }), ctx: { ...mine, ended: 'pr', archived: true }, you: false },
]

const draw = (c: (typeof CASES)[number], cols = 48) => renderLines(paneModel(BAKE_GRAPH, c.s, 'bake', c.ctx, 'feat/csv-export', c.spec ?? null), cols)
// The lines from the title to the context line: everything above the blank line before the stages.
const head = (c: (typeof CASES)[number], cols = 48) => {
  const ls = draw(c, cols)
  return ls.slice(0, ls.findIndex((l, i) => i > 2 && l.text === ''))
}

test('D128 A1: the first line under the header is the one thing, the same words in the terminal and the svg', () => {
  for (const c of CASES) {
    const ls = draw(c)
    assert.equal(ls[0].text, 'Bake · my-app · bake', c.name)
    assert.equal(ls[1].text, 'feat/csv-export', c.name)
    assert.equal(ls[2].text, '', c.name)
    assert.match(ls[3].text, c.you ? /^⏸ Your turn: / : /^[●○] /, c.name)
    const m = paneModel(BAKE_GRAPH, c.s, 'bake', c.ctx, 'feat/csv-export', c.spec ?? null)
    // Text elements joined by spaces, so a heading that wraps over two lines still reads as one.
    const svg = [...renderSvg(m, 520).matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((x) => x[1]).join(' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    assert.ok(svg.includes(m.card.heading), `${c.name}: svg has "${m.card.heading}"`)
    if (m.context) assert.ok(svg.includes(m.context), `${c.name}: svg has the context line`)
  }
  const one = (name: string) => paneModel(BAKE_GRAPH, CASES.find((c) => c.name === name)!.s, 'bake', CASES.find((c) => c.name === name)!.ctx, null, CASES.find((c) => c.name === name)!.spec ?? null).card
  assert.equal(one('not started').heading, 'Start with /bake <task>')
  assert.equal(one('spec review with open decisions').heading, 'Your turn: Answer 2 open decisions in the spec')
  assert.deepEqual(one('spec review with open decisions').lines, ['First: Where the export button goes', 'Recommended: In the report header'])
  assert.equal(one('spec review without facts').heading, 'Your turn: Approve the spec in the chat')
  assert.equal(one('slice').heading, 'Your turn: Approve the task breakdown in the chat')
  assert.equal(one('writing the spec').heading, 'Specifier is writing the spec')
  assert.equal(one('handoff waiting').heading, 'Your turn: Review and merge the pull request')
  assert.equal(one('handoff stopped').heading, 'Your turn: Handoff stopped')
})

test('D128 A2: yellow only on the person\'s turn; the agent\'s turn has no yellow line at all', () => {
  for (const c of CASES) {
    const ls = draw(c)
    const yellow = ls.filter((l) => l.color === 'yellow')
    if (c.you) assert.equal(ls[3].color, 'yellow', c.name)
    else assert.deepEqual(yellow.map((l) => l.text), [], c.name)
    // Above the stages only the one-thing line (and its wrapped rest, bold) may carry a colour.
    for (const l of head(c).slice(4).filter((l) => !l.bold)) assert.equal(l.color, undefined, `${c.name}: ${l.text}`)
  }
  const svgNow = renderSvg(paneModel(BAKE_GRAPH, CASES[8].s, 'bake', CASES[8].ctx), 360)
  assert.doesNotMatch(svgNow.slice(0, svgNow.indexOf('data-phase')), /#d97706|217,119,6/)
})

test('D128 A3: no inside words on any default screen', () => {
  const banned = [/YOUR TURN/, /Route not/, /Not on this route/, /\bround \d/, /off-route/, /session [0-9a-f]{8}/, /\b(spec-review|handoff|implement|triage|intake)\b/, /UNDERSTAND|DESIGN|BUILD|CHECK|DELIVER/, /Now · /, /Task: |Spec: /]
  for (const c of CASES) {
    for (const cols of [48, 80]) {
      const t = draw(c, cols).map((l) => l.text).join('\n')
      for (const re of banned) assert.doesNotMatch(t, re, `${c.name} @${cols}: ${re}`)
    }
  }
})

test('D128 A4: the lines above the stages stay within HEAD_LINES, even with everything at once', () => {
  assert.equal(HEAD_LINES, 8)
  for (const c of CASES) for (const cols of [32, 48, 80]) assert.ok(head(c, cols).length <= HEAD_LINES, `${c.name} @${cols}: ${head(c, cols).map((l) => l.text).join(' | ')}`)
  // The busiest card: open decisions, a spec button, check problems and a next stage.
  const busy = head(CASES.find((c) => c.name === 'spec review with open decisions')!)
  assert.equal(busy.length, HEAD_LINES)
  assert.deepEqual(busy.slice(3).map((l) => l.text), [
    '⏸ Your turn: Answer 2 open decisions in the spec',
    '  First: Where the export button goes',
    '  Recommended: In the report header',
    '  [HTML] Open the spec at this decision',
    'Add CSV export · step 5 of 12 · Design first',
  ])
  assert.equal(busy.find((l) => l.role === 'spec')?.text, '  [HTML] Open the spec at this decision')
})

// D128 D2, D8: the inbox under the context line. The person's-turn card keeps the one thing; the inbox folds.
const inbox = (count: number) => ({ count, key: 'my-app/gate-1', title: 'Approve the release notes' })

test('D128 D8: on the agent\'s turn the inbox opens under the context line, its first item yellow', () => {
  const c = CASES.find((x) => x.name === 'implement, estimated')!
  const m = paneModel(BAKE_GRAPH, c.s, 'bake', c.ctx, 'feat/csv-export', null, inbox(3))
  assert.deepEqual(m.inbox, { ...inbox(3), folded: false })
  const ls = renderLines(m, 48)
  const at = ls.findIndex((l) => l.text === 'Waiting for you · 3')
  assert.ok(at > 0)
  assert.equal(ls[at - 1].text, m.context)
  assert.deepEqual(ls[at + 1], { text: '  ▸ Approve the release notes', color: 'yellow', bold: true, role: 'inbox' })
  assert.equal(ls[at + 2].text, '  + 2 more on the floor (/bake-floor)')
  // The card's own lines are the agent's: no yellow there.
  assert.ok(ls.slice(0, at).every((l) => l.color !== 'yellow'))
})

test('D128 D2: on the person\'s turn the inbox folds to one line, and the card keeps its lines', () => {
  const c = CASES.find((x) => x.name === 'spec review with open decisions')!
  const m = paneModel(BAKE_GRAPH, c.s, 'bake', c.ctx, 'feat/csv-export', c.spec ?? null, inbox(1))
  assert.equal(m.inbox?.folded, true)
  const busy = head({ ...c, s: c.s }, 48)
  const ls = renderLines(m, 48)
  const top = ls.slice(0, ls.findIndex((l, i) => i > 2 && l.text === ''))
  assert.ok(top.length <= HEAD_LINES)
  // The heading, the first decision and the spec button stay; the folded line takes the recommendation's place.
  assert.deepEqual(top.slice(3).map((l) => l.text), [busy[3].text, busy[4].text, busy[6].text, busy[7].text, 'Waiting for you · 1 in the inbox'])
})

test('D128 I1: with the inbox the lines above the stages still stay within HEAD_LINES', () => {
  for (const c of CASES) {
    for (const cols of [32, 48, 80]) {
      for (const n of [1, 4]) {
        const ls = renderLines(paneModel(BAKE_GRAPH, c.s, 'bake', c.ctx, 'feat/csv-export', c.spec ?? null, inbox(n)), cols)
        const top = ls.slice(0, ls.findIndex((l, i) => i > 2 && l.text === ''))
        assert.ok(top.length <= HEAD_LINES, `${c.name} @${cols} n=${n}: ${top.map((l) => l.text).join(' | ')}`)
        // The inbox item is pressable from the default width up: its line (or the folded line) is drawn.
        if (cols >= 48) assert.ok(top.some((l) => l.role === 'inbox'), `${c.name} @${cols} n=${n}: no inbox line`)
      }
    }
  }
})

test('D128 D8: a stopped stage no longer points at the inbox in words once the inbox is drawn', () => {
  const c = CASES.find((x) => x.name === 'handoff stopped')!
  assert.ok(paneModel(BAKE_GRAPH, c.s, 'bake', c.ctx).card.lines.includes('The inbox item has the details.'))
  assert.ok(!paneModel(BAKE_GRAPH, c.s, 'bake', c.ctx, null, null, inbox(1)).card.lines.includes('The inbox item has the details.'))
})

test('D131: the try-first route says what it does, and triage offers it', () => {
  const tri = paneModel(BAKE_GRAPH, state({ stage: 'triage', done: ['intake'] }), 'bake')
  assert.equal(tri.choices, 'Can go: Direct, Try first, Design first or Research first')
  const s = state({ stage: 'research', route: 'spike-first', done: ['intake', 'triage'] })
  const m = paneModel(BAKE_GRAPH, s, 'bake', mine)
  assert.equal(m.card.heading, 'Bake is trying it out in throwaway code')
  assert.equal(m.context, 'Add CSV export · step 3 of 11 · Try first')
  // Research on its own route still researches.
  assert.equal(paneModel(BAKE_GRAPH, state({ stage: 'research', route: 'research-first', done: ['intake', 'triage'] }), 'bake').card.heading, 'Bake is researching the open questions')
})
