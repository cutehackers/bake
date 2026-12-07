import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseDiff, scan, globToRegex, formatFindings } from '../lib/pushgate.ts'
import { parseVerdict, isReviewerAgent } from '../lib/review.ts'
import { validateProposals, d9Allows } from '../lib/retro.ts'
import type { Proposal, RetroContext } from '../lib/retro.ts'
import { gateRecords, gateStats, gateProposals } from '../lib/gates.ts'
import { computeMetrics, regressed } from '../lib/metrics.ts'
import { projectRecord } from '../lib/record/record.ts'
import type { Correction } from '../lib/types.ts'

test('parseDiff collects added lines per file across commits', () => {
  const diff = [
    'diff --git a/a.ts b/a.ts', '--- a/a.ts', '+++ b/a.ts', '@@', '+const k = "AKIAABCDEFGHIJKLMNOP"', ' ctx',
    'diff --git a/a.ts b/a.ts', '--- a/a.ts', '+++ b/a.ts', '-const k = "AKIAABCDEFGHIJKLMNOP"', '+const k = env()',
    'diff --git a/gone.txt b/gone.txt', '--- a/gone.txt', '+++ /dev/null', '-x',
  ].join('\n')
  const files = parseDiff(diff)
  // A deleted file stays listed so path rules still see it.
  assert.deepEqual(files.map((f) => f.path), ['a.ts', 'gone.txt'])
  assert.equal(files[0].added.length, 2)
  // A secret added in one commit and removed in the next is still found.
  assert.deepEqual(scan(files, []).map((f) => f.name), ['AWS access key'])
})

test('sensitive paths and test-path exemption for code patterns', () => {
  const files = [
    { path: 'lib/auth/login.dart', added: ['x'] },
    { path: 'test/fixtures/creds.dart', added: ['password = "supersecret1"'] },
    { path: 'lib/config.dart', added: ['password = "supersecret1"'] },
  ]
  const f = scan(files, ['**/auth/**', '*.pem'])
  assert.deepEqual(f.map((x) => `${x.category}:${x.path}`), ['sensitive-path:lib/auth/login.dart', 'secret:lib/config.dart'])
  assert.ok(!formatFindings(f).includes('supersecret1'))
  assert.ok(globToRegex('*.pem').test('keys/server.pem'))
  assert.ok(!globToRegex('lib/*.dart').test('lib/a/b.dart'))
})

test('parseVerdict reads 판정 lines with decoration', () => {
  const v = parseVerdict('리뷰 끝.\n- `판정: Ready to merge`\n민감 변경: 없음')
  assert.equal(v?.ready, true)
  assert.equal(v?.sensitive, '없음')
  assert.equal(parseVerdict('판정: Changes required')?.ready, false)
  assert.equal(parseVerdict('판정: Ready to merge | Changes required')?.ready, false)
  assert.equal(parseVerdict('no verdict'), null)
  assert.equal(parseVerdict(null), null)
  assert.ok(isReviewerAgent('bake:bake-reviewer'))
  assert.ok(!isReviewerAgent('reviewer'))
})

test('A-6: 수용 근거 k/n blocks ready unless every criterion has evidence', () => {
  const ready = (evidence: string | null) => parseVerdict(`리뷰 끝.\n판정: Ready to merge\n민감 변경: 없음${evidence === null ? '' : `\n${evidence}`}`)?.ready
  assert.equal(ready('수용 근거: 2/3'), false)
  assert.equal(ready('수용 근거: 3/3'), true)
  assert.equal(ready('수용 근거: 해당 없음'), true)
  assert.equal(ready(null), true)
  assert.equal(ready('수용 근거: 모름'), false)
  assert.equal(ready('수용 근거: 4/3'), false)
  assert.equal(ready('- `수용 근거: 2/3`'), false)
  assert.equal(ready('* **수용 근거: 2/3**'), false)
  assert.equal(ready('`수용 근거: 3/3`'), true)
  assert.equal(ready('- `수용 근거: 해당 없음`'), true)
  assert.equal(ready('* 수용 근거: 모름'), false)
  // 해당 없음 or a full count never makes a Changes required verdict ready.
  assert.equal(parseVerdict('판정: Changes required\n수용 근거: 3/3')?.ready, false)
  assert.equal(parseVerdict('판정: Changes required\n수용 근거: 해당 없음')?.ready, false)
  assert.deepEqual(parseVerdict('판정: Ready to merge\n민감 변경: 없음\n수용 근거: 2/3')?.lines, ['판정: Ready to merge', '민감 변경: 없음', '수용 근거: 2/3'])
})

const corr = (id: string, severity: Correction['severity'] = 'major', status: Correction['status'] = 'open'): Correction => ({
  id, created_at: '2026-10-21T00:00:00Z', project: 'p', stage: 'implement', target: 'implementer', source: 'human', severity, status, refs: [], produced: 'a', corrected_to: 'b', reason: 'c',
})

const ctx = (over: Partial<RetroContext> = {}): RetroContext => ({
  corrections: [corr('c1'), corr('c2'), corr('b1', 'blocker'), corr('m1', 'minor'), corr('done', 'major', 'promoted')],
  nominated: new Set(),
  projectProposalPaths: ['docs/CODING_STANDARDS.md', 'tools/arch_lints/**'],
  forbiddenNames: ['team-app', 'team-flow'],
  ...over,
})

const prop = (over: Partial<Proposal>): Proposal => ({ id: 'p', correction_ids: ['c1', 'c2'], layer: 'project', rung: 'check', target_path: 'tools/arch_lints/enum.dart', summary: 's', change: 'c', ...over })

test('D9: one non-blocker needs nomination (A8); blockers and pairs pass', () => {
  assert.equal(d9Allows(['c1'], ctx()), false)
  assert.equal(d9Allows(['c1'], ctx({ nominated: new Set(['c1']) })), true)
  assert.equal(d9Allows(['b1'], ctx()), true)
  assert.equal(d9Allows(['c1', 'c2'], ctx()), true)
  const r = validateProposals([prop({ id: 'single', correction_ids: ['m1'] })], ctx())
  assert.equal(r.accepted.length, 0)
  assert.match(r.rejected[0].reason, /D9/)
})

test('proposal checks: open ids, project paths, personal paths without project names, rung order', () => {
  const r = validateProposals(
    [
      prop({ id: 'prompt', rung: 'prompt', layer: 'personal', target_path: 'agents/bake-implementer.md', change: 'prefer Type suffix' }),
      prop({ id: 'lint', rung: 'check' }),
      prop({ id: 'outside', target_path: 'lib/main.dart' }),
      prop({ id: 'named', layer: 'personal', target_path: 'skills/bake/SKILL.md', change: 'in team-app use Type' }),
      prop({ id: 'stale', correction_ids: ['done', 'c1'] }),
    ],
    ctx(),
  )
  assert.deepEqual(r.accepted.map((p) => p.id), ['lint', 'prompt'])
  const reasons = Object.fromEntries(r.rejected.map((x) => [x.id, x.reason]))
  assert.match(reasons.outside, /outside project_layer/)
  assert.match(reasons.named, /names "team-app"/)
  assert.match(reasons.stale, /not open/)
})

test('gate records, stats, and D29 proposals honor the floor', () => {
  const recs = gateRecords(
    { questions: [{ question: 'Approve the spec?', options: [{ label: 'Approve (Recommended)' }, { label: 'Change' }] }], answers: { 'Approve the spec?': 'Approve (Recommended)' } },
    { at: 1, project: 'p', session_id: 's', stage: 'slice', waited_ms: 5000 },
  )
  assert.equal(recs[0].kind, 'slice')
  assert.equal(recs[0].recommended, 'Approve (Recommended)')
  const many = Array.from({ length: 10 }, () => recs[0])
  const stats = gateStats(many)
  assert.equal(stats[0].rate, 1)
  assert.deepEqual(gateProposals(stats, [], { before: 0, after: 0 }).map((p) => p.action + ':' + p.kind), ['auto-approve:slice'])
  const boundary = gateRecords({ questions: [{ question: 'New package boundary ok?', options: [{ label: 'Yes (Recommended)' }] }], answers: { 'New package boundary ok?': 'Yes (Recommended)' } }, { at: 1, project: 'p', session_id: 's', stage: 'spec-review', waited_ms: 0 })
  assert.equal(boundary[0].floor, true)
  assert.deepEqual(gateProposals(gateStats(Array(12).fill(boundary[0])), [], { before: 0, after: 0 }), [])
  assert.deepEqual(gateProposals([], ['slice'], { before: 0.1, after: 0.5 }).map((p) => p.action), ['revert'])
})

test('A-4: interview is never proposed for auto-approval; slice still is (D47)', () => {
  const ask = (stage: 'interview' | 'slice') =>
    gateRecords(
      { questions: [{ question: 'Goal?', options: [{ label: 'A (Recommended)' }, { label: 'B' }] }], answers: { 'Goal?': 'A (Recommended)' } },
      { at: 1, project: 'p', session_id: 's', stage, waited_ms: 0 },
    )[0]
  const stats = gateStats([...Array(12).fill(ask('interview')), ...Array(12).fill(ask('slice'))])
  assert.equal(stats.find((s) => s.kind === 'interview')?.rate, 1)
  assert.deepEqual(gateProposals(stats, [], { before: 0, after: 0 }).map((p) => p.action + ':' + p.kind), ['auto-approve:slice'])
})

test('metrics from records', () => {
  const m = computeMetrics({
    since: 0,
    runs: [
      { at: 1, project: 'p', session_id: 's', agent_type: 'implementer', agent_id: 'a' },
      { at: 2, project: 'p', session_id: 's', agent_type: 'bake:bake-reviewer', agent_id: 'b' },
      { at: 3, project: 'p', session_id: 's', agent_type: 'bake:bake-reviewer', agent_id: 'c' },
    ],
    corrections: [corr('c1'), { ...corr('ci1'), source: 'ci' }],
    candidates: [],
    gates: [],
    tasks: [{ merged: true, record: projectRecord('t', [{ type: 'started', at: 0, session_id: 's' }, { type: 'verify', at: 1, code: 0, tests: 3 }, { type: 'pr', at: 2, url: 'u' }, { type: 'exited', at: 120_000, code: 0, tokens: 50 }]) }],
    stageLog: [{ at: 1, session_id: 's', stage: 'implement', uncertain: true }, { at: 2, session_id: 's', stage: 'verify', uncertain: false }],
    answerLatencyMs: [60_000],
  })
  assert.equal(m.shippedPrs, 1)
  assert.equal(m.taskTimeMinutes, 2)
  assert.equal(m.myTimeMinutes, 1)
  assert.equal(m.escapedDefects, 1)
  assert.equal(m.rework, 1)
  assert.equal(m.firstVerifyPassRate, 1)
  assert.equal(m.uncertainRate, 0.5)
  assert.equal(m.tokens, 50)
  // D124: corrections without a session count in correctionsByStage only.
  assert.equal(m.stageCorrectionRate.implement, 0)
  assert.deepEqual(regressed(m, { ...m, uncertainRate: 0.9 }), ["stage '?' rate rose"])
})

test('D124: my time caps each answer at 5 minutes; stage rate is a 0-1 share of sessions; unmeasured values are null with a reason', () => {
  const H = 3_600_000
  const gate = (waited: number, at: number) => ({ at, project: 'p', session_id: 's1', stage: 'spec-review' as const, kind: 'spec-review' as const, floor: false, question: 'Q', options: ['A', 'B'], recommended: 'A', answer: 'A', waited_ms: waited })
  const c = (id: string, session: string | undefined, created: string, over: Partial<Correction> = {}): Correction => ({ ...corr(id), session_id: session, created_at: created, ...over })
  const m = computeMetrics({
    since: 0,
    runs: [],
    corrections: [
      c('a', 's1', '2026-10-01T00:00:00Z', { status: 'promoted' }),
      c('b', 's1', '2026-10-02T00:00:00Z'),
      c('d', 's2', '2026-10-03T00:00:00Z'),
      c('e', 'gone', '2026-10-04T00:00:00Z', { target: 'reviewer' }),
      c('f', 's2', '2026-10-05T00:00:00Z', { stage: 'conversation' }),
    ],
    candidates: [{ source: 'revert', at: '2026-10-06T00:00:00Z' }, { source: 'gate', at: '2026-10-06T00:00:00Z' }],
    gates: [gate(10 * H, 1), gate(2 * 60_000, 2)],
    tasks: [],
    stageLog: [
      { at: 1, session_id: 's1', stage: 'implement', uncertain: false },
      { at: 2, session_id: 's2', stage: 'implement', uncertain: false },
      { at: 3, session_id: 's3', stage: 'implement', uncertain: false },
      { at: 4, session_id: 's3', stage: 'implement', uncertain: false },
    ],
    answerLatencyMs: [30 * 24 * H],
  })
  assert.equal(m.myTimeMinutes, 5 + 2 + 5)
  assert.equal(m.stageCorrectionRate.implement, 2 / 3)
  assert.equal(m.stageCorrectionRate.conversation, null)
  assert.ok(m.unmeasured['stageCorrectionRate.conversation'])
  assert.equal(m.taskTimeMinutes, null)
  assert.equal(m.tokens, null)
  assert.equal(m.firstVerifyPassRate, null)
  for (const k of ['taskTimeMinutes', 'tokens', 'firstVerifyPassRate', 'revertRate']) assert.ok(typeof m.unmeasured[k] === 'string' && m.unmeasured[k].length > 0, k)
  assert.equal(m.revertRate, null)
  // b, d and f share target implementer with the promoted a and came after it; e has another target.
  assert.equal(m.recurrence, 3)
  for (const v of Object.values(m.stageCorrectionRate)) assert.ok(v === null || (v >= 0 && v <= 1))
})

test('D124: revertRate is revert candidates per merged task', () => {
  const m = computeMetrics({
    since: 1000,
    runs: [],
    corrections: [],
    candidates: [{ source: 'revert', at: '2026-10-06T00:00:00Z' }, { source: 'revert', at: '1970-01-01T00:00:00Z' }],
    gates: [],
    tasks: [{ merged: true, record: projectRecord('t1', [{ type: 'pr', at: 2, url: 'u' }]) }, { merged: true, record: projectRecord('t2', [{ type: 'pr', at: 2, url: 'u' }]) }],
    stageLog: [],
    answerLatencyMs: [],
  })
  assert.equal(m.revertRate, 0.5)
  assert.equal(m.unmeasured.revertRate, undefined)
})
