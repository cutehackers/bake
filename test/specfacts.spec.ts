// D128 D7 (spec 2026-12-07-pane-one-thing A5, F1, F3): what the pane reads from an HTML spec, the badge an HTML file
// gets, and the address the spec button opens.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { specFacts, specIdOf } from '../lib/view/specfacts.ts'
import { paneModel, specHref } from '../lib/view/pane.ts'
import { renderLines } from '../lib/draw/term.ts'
import { resourceChip } from '../lib/draw/chip.ts'
import { BAKE_GRAPH } from '../lib/adapter.ts'
import { emptyState } from '../lib/types.ts'
import type { StageState } from '../lib/types.ts'

const state = (over: Partial<StageState>): StageState => ({ ...emptyState('s', 'my-app', 0), ...over })

const PATH = 'docs/specs/2026-12-07-pane-one-thing/spec.html'
const real = readFileSync(PATH, 'utf8')

test('D128 A5: the spec id is the folder for spec.html and spec.md, else the file name', () => {
  assert.equal(specIdOf('/w/specs/2026-12-07-csv/spec.html'), '2026-12-07-csv')
  assert.equal(specIdOf('/w/specs/2026-12-07-csv/spec.md'), '2026-12-07-csv')
  assert.equal(specIdOf('/w/plans/2026-12-07-csv.md'), '2026-12-07-csv')
})

test('D128 A5: an approved HTML spec has no open decisions, counts its proven criteria and finds no problems', () => {
  const f = specFacts(real, specIdOf(PATH))
  assert.ok(f)
  assert.equal(f.html, true)
  assert.deepEqual(f.open, [])
  assert.deepEqual(f.criteria, { proven: 8, total: 8 })
  assert.equal(f.problems, 0)
})

test('D128 A5: a decision the person has not answered is open, with its recommended option; evidence counts as proven', () => {
  // D2 and D3 go back to an assumption, so O3 and O4 are open again; A1 gets its evidence.
  const text = real
    .replace('data-by="사람 (spec gate 2026-12-07: O3 추천안)"', 'data-by="가정 (아직 묻지 않음)"')
    .replace('data-by="사람 (spec gate 2026-12-07: O4 추천안)"', 'data-by="가정 (아직 묻지 않음)"')
    .replace(/data-evidence="[^"]*"/g, 'data-evidence=""')
    .replace(/(id="A1"[\s\S]*?data-evidence=")(")/, '$1test/pane.spec.ts$2')
  const f = specFacts(text, specIdOf(PATH))
  assert.ok(f)
  assert.deepEqual(f.open.map((o) => o.id), ['O3', 'O4'])
  assert.equal(f.open[0].title, '사람 할 일이 여럿이면 어떤 순서로 1순위를 고를까')
  assert.equal(f.open[0].recommended, '채팅 질문(gate), spec 결정, inbox 순.')
  assert.deepEqual(f.criteria, { proven: 1, total: 8 })

  // The pane says how many are open, which comes first and what is recommended, and links the button to that block.
  const s = state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true })
  const m = paneModel(BAKE_GRAPH, s, 'bake', undefined, null, { ...f, path: '/w/specs/x/spec.html' })
  assert.equal(m.card.heading, 'Your turn: Answer 2 open decisions in the spec')
  assert.deepEqual(m.card.spec, { label: 'Open the spec at this decision', path: '/w/specs/x/spec.html', block: 'O3', html: true })
  assert.equal(specHref(m.card.spec!), 'file:///w/specs/x/spec.html#O3')
  assert.ok(renderLines(m, 60).some((l) => l.role === 'spec' && l.text === '  [HTML] Open the spec at this decision'))
})

test('D128 A5: a broken block counts as a problem, and the pane shows the check line at spec review', () => {
  const text = real.replace('data-covers="D7, F1, F3"', 'data-covers="D7, F1, F3, D99"')
  const f = specFacts(text, specIdOf(PATH))
  assert.ok(f)
  assert.ok(f.problems >= 1, `problems: ${f.problems}`)
  const s = state({ stage: 'spec-review', route: 'design-first', waiting: true })
  const m = paneModel(BAKE_GRAPH, s, 'bake', undefined, null, { ...f, path: '/w/specs/x/spec.html' })
  assert.match(m.card.check ?? '', /^Spec check: \d+ problems? · run bake spec check$/)
})

test('D128 F1: a file that is not a block spec gives no facts, and the pane draws no spec line', () => {
  assert.equal(specFacts('# Plan\n\nJust notes.\n', 'x'), null)
  assert.equal(specFacts('', 'x'), null)
  const s = state({ stage: 'spec-review', route: 'design-first', waiting: true })
  const m = paneModel(BAKE_GRAPH, s, 'bake', undefined, null, null)
  assert.equal(m.card.spec, null)
  assert.ok(!renderLines(m, 60).some((l) => l.role === 'spec'))
})

test('D128 F3: the address has the file first, so a browser that ignores #block still opens the spec at the top', () => {
  const href = specHref({ label: 'x', path: '/w/my specs/spec.html', block: 'O1', html: true })
  assert.equal(href, 'file:///w/my%20specs/spec.html#O1')
  assert.equal(specHref({ label: 'x', path: '/w/spec.md', block: null, html: false }), 'file:///w/spec.md')
})

test('D128 D7: an HTML file gets the HTML badge, so the person knows it opens in a browser', () => {
  assert.equal(resourceChip({ label: 'Spec', kind: 'path', target: '/w/specs/s1/spec.html', pathKind: 'file', role: 'x' }).badge, 'HTML')
  assert.equal(resourceChip({ label: 'Spec', kind: 'path', target: '/w/specs/s1/spec.md', pathKind: 'file', role: 'x' }).badge, 'MD')
})
