// D129–D133: gate answers sorted by kind, the gate question check, the person's past answers for the next spec, and
// the floor under auto-approval (rubber stamps do not count, an audit sample keeps asking).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { answerClass, auditDue, auditRevert, gateHistory, gateProposals, gateStats, lintQuestion } from '../lib/gates.ts'
import type { GateRecord } from '../lib/gates.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const MSG = '[User did not answer this question — they sent a message instead. Treat that message as their response; do not re-ask.]'

let n = 0
function gate(answer: string | null, over: Partial<GateRecord> = {}): GateRecord {
  n += 1
  return {
    at: 1_800_000_000_000 + n * 60_000,
    project: 'app',
    session_id: 's',
    stage: 'spec-review',
    kind: 'spec-review',
    floor: false,
    question: `Where does the export button go? (${n})`,
    options: ['In the header (Recommended)', 'In the menu'],
    recommended: 'In the header (Recommended)',
    answer,
    waited_ms: 60_000,
    ...over,
  }
}

test('D129: each answer gets one of seven classes', () => {
  assert.equal(answerClass(gate('In the header (Recommended)')), 'picked')
  assert.equal(answerClass(gate('In the menu')), 'other')
  assert.equal(answerClass(gate('추천안으로 하되 트레이니도 기록이 보여야 한다.')), 'edited')
  assert.equal(answerClass(gate('제안대로 합니다. 다만 은색판은 디자인 위치에 있어야 해요')), 'edited')
  assert.equal(answerClass(gate('As recommended, but keep the old label')), 'edited')
  assert.equal(answerClass(gate('Standing도 이번에 적용')), 'own')
  assert.equal(answerClass(gate('무슨 소리인지 알 수가 없다 쉽게 설명해주고 다시 선택하겠어')), 'clarify')
  assert.equal(answerClass(gate('material_ui는 이 프로젝트에서 안 쓰는 것 같은데 확인해볼래')), 'clarify')
  assert.equal(answerClass(gate('Which one is simpler?')), 'clarify')
  assert.equal(answerClass(gate(MSG)), 'message')
  assert.equal(answerClass(gate(null)), 'none')
  // A gate without a recommended option: an option is other, never picked.
  assert.equal(answerClass(gate('In the menu', { recommended: null })), 'other')
})

test('D129: stats give agreement over answered decisions and the question failure rate', () => {
  const rs = [
    gate('In the header (Recommended)'), gate('In the header (Recommended)'), gate('In the menu'), gate('Standing도 이번에 적용'),
    gate(MSG), gate('무슨 뜻인가?'), gate(null),
    gate('In the header (Recommended)', { kind: 'slice', stage: 'slice' }),
  ]
  const spec = gateStats(rs).find((s) => s.kind === 'spec-review')!
  assert.equal(spec.total, 7)
  assert.deepEqual(spec.classes, { picked: 2, other: 1, edited: 0, own: 1, clarify: 1, message: 1, none: 1 })
  assert.equal(spec.agreement, 2 / 4)
  assert.equal(spec.questionFailure, 2 / 7)
  // The old rate stays: picked over all.
  assert.equal(spec.recommendedPicked, 2)
  assert.equal(spec.rate, 2 / 7)
  const none = gateStats([gate(MSG)])[0]
  assert.equal(none.agreement, null)
})

test('D130: the question check names bundles, long questions and codes without their meaning', () => {
  assert.deepEqual(lintQuestion('스펙의 남은 결정 O1~O5를 모두 권장안대로 정할까요?'), ['bundle'])
  assert.deepEqual(lintQuestion('나머지 정할 일은 권장안대로 진행할까요?'), ['bundle'])
  assert.deepEqual(lintQuestion('Approve all open decisions as recommended?'), ['bundle'])
  assert.deepEqual(lintQuestion('Where does the export button go?'), [])
  assert.deepEqual(lintQuestion('x'.repeat(401)), ['long'])
  assert.deepEqual(lintQuestion('O3를 어떻게 할까요?'), ['bare-code'])
  assert.deepEqual(lintQuestion('O3(내보내기 버튼 위치)를 어떻게 할까요?'), [])
  assert.deepEqual(lintQuestion('결정2: 버튼 위치를 어디에 둘까요?'), [])
  // Each reason is counted with the failure rate of the questions that had it.
  const rs = [gate(MSG, { question: '남은 결정을 모두 추천안대로 승인할까요?' }), gate('In the header (Recommended)', { question: '모두 권장안대로 할까요?' }), gate('In the menu')]
  const lint = gateStats(rs)[0].lint
  assert.deepEqual(lint.bundle, { total: 2, failed: 1 })
})

test('D132: history lists answers that differ from the recommendation, newest first, masked and cut', () => {
  const rs = [
    gate('In the header (Recommended)'),
    gate('Standing도 이번에 적용', { question: 'Standing 화면에도 적용할까요?' }),
    gate('use token ghp_abcdefghijklmnopqrstuvwxyz0123456789 there'),
    gate(MSG),
    gate('In the menu', { kind: 'other', stage: null }),
    gate('추천안으로 하되 A도', { kind: 'interview', stage: 'interview', question: 'q'.repeat(300) }),
  ]
  const lines = gateHistory(rs, { kinds: ['spec-review', 'interview'], limit: 20 })
  assert.equal(lines.length, 3)
  assert.match(lines[0], /^\d{4}-\d{2}-\d{2} interview Q: q{120} → A: 추천안으로 하되 A도$/)
  assert.ok(lines.some((l) => l.includes('Q: Standing 화면에도 적용할까요? → A: Standing도 이번에 적용')))
  assert.ok(!lines.join('\n').includes('ghp_abcdefghijklmnopqrstuvwxyz0123456789'))
  assert.equal(gateHistory(rs, { kinds: ['spec-review'], limit: 1 }).length, 1)
})

test('D133: rubber stamps do not count, a failing question kind is not proposed', () => {
  const quick = Array.from({ length: 12 }, () => gate('In the header (Recommended)', { kind: 'slice', stage: 'slice', waited_ms: 2_000 }))
  assert.deepEqual(gateProposals(gateStats(quick), [], { before: 0, after: 0 }), [])
  const read = Array.from({ length: 12 }, () => gate('In the header (Recommended)', { kind: 'slice', stage: 'slice', waited_ms: 40_000 }))
  assert.equal(gateProposals(gateStats(read), [], { before: 0, after: 0 })[0]?.action, 'auto-approve')
  // waited_ms 0 is "not measured", not a stamp.
  const unknown = Array.from({ length: 12 }, () => gate('In the header (Recommended)', { kind: 'slice', stage: 'slice', waited_ms: 0 }))
  assert.equal(gateProposals(gateStats(unknown), [], { before: 0, after: 0 })[0]?.action, 'auto-approve')
  const failing = [...read, ...Array.from({ length: 6 }, () => gate(MSG, { kind: 'slice', stage: 'slice' }))]
  assert.deepEqual(gateProposals(gateStats(failing), [], { before: 0, after: 0 }), [])
})

test('D133: every fifth check of an auto kind asks; low audit agreement proposes a revert', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 8, 9].map(auditDue), [false, false, false, false, true, false, false, true])
  const since = 1_800_000_000_000
  const audits = [
    gate('In the menu', { kind: 'slice', stage: 'slice' }), gate('In the menu', { kind: 'slice', stage: 'slice' }),
    gate('In the header (Recommended)', { kind: 'slice', stage: 'slice' }), gate('In the header (Recommended)', { kind: 'slice', stage: 'slice' }),
    gate('In the header (Recommended)', { kind: 'slice', stage: 'slice' }),
  ]
  assert.deepEqual(auditRevert(audits, { slice: since }).map((p) => p.kind), ['slice'])
  assert.deepEqual(auditRevert(audits.slice(0, 4), { slice: since }), [])
  assert.deepEqual(auditRevert(audits, { slice: Date.now() + 1e12 }), [])
})

function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-gates-'))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'app')
  fs.mkdirSync(repo)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('remote', 'add', 'origin', 'https://github.com/me/app.git')
  fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
  fs.mkdirSync(path.join(home, 'app'), { recursive: true })
  fs.writeFileSync(
    path.join(home, 'adapters', 'app.json'),
    JSON.stringify({ project: 'app', match: { remote: 'https://github.com/me/app.git' }, status: 'approved', stage_map: [], graph: { nodes: [{ id: 'intake', label: 'Intake' }], routes: [] }, git: { base: 'main', allowed_remotes: ['origin'], sensitive_paths: [] } }),
  )
  const env: Record<string, string | undefined> = { ...process.env, BAKE_HOME: home, BAKE_NO_NOTIFY: '1' }
  delete env.BAKE_ADAPTERS_DIR
  const run = (args: string[]) => spawnSync(process.execPath, [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: repo, encoding: 'utf8', env })
  return { home, repo, run }
}

test('D130, D133 CLI: check prints lint lines and the audit; history prints the past answers', () => {
  const c = project()
  const bundled = c.run(['gates', 'check', 'slice', '--text', '남은 결정을 모두 추천안대로 승인할까요?'])
  assert.deepEqual(bundled.stdout.trim().split('\n'), ['ask', 'lint: bundle: one decision per question; do not ask to approve several as recommended'])
  assert.equal(c.run(['gates', 'accept', 'slice']).status, 0)
  const results = Array.from({ length: 5 }, () => c.run(['gates', 'check', 'slice']).stdout.trim())
  assert.deepEqual(results, ['auto', 'auto', 'auto', 'auto', 'ask\naudit: 1 in 5'])
  const log = fs.readFileSync(path.join(c.home, 'app', 'gate-checks.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.deepEqual(log.map((l: { result: string }) => l.result), ['auto', 'auto', 'auto', 'auto', 'audit'])
  fs.writeFileSync(path.join(c.home, 'app', 'gates.jsonl'), [gate('In the header (Recommended)'), gate('Standing도 이번에 적용')].map((r) => JSON.stringify(r)).join('\n') + '\n')
  const h = c.run(['gates', 'history'])
  assert.equal(h.status, 0, h.stderr)
  assert.match(h.stdout, /spec-review Q: .* → A: Standing도 이번에 적용/)
  const stats = JSON.parse(c.run(['gates', 'stats']).stdout)
  assert.equal(stats.stats[0].agreement, 0.5)
})

test('D129: metrics carry the spec gate agreement and question failure, and a fall is a regression', async () => {
  const { computeMetrics, regressed } = await import('../lib/metrics.ts')
  const base = { since: 0, runs: [], corrections: [], candidates: [], tasks: [], stageLog: [], answerLatencyMs: [] }
  const m = computeMetrics({ ...base, gates: [gate('In the header (Recommended)'), gate('In the menu'), gate(MSG), gate('In the header (Recommended)', { kind: 'slice', stage: 'slice' })] })
  assert.deepEqual(m.specGate, { total: 3, agreement: 0.5, questionFailure: 1 / 3 })
  const empty = computeMetrics({ ...base, gates: [] })
  assert.deepEqual(empty.specGate, { total: 0, agreement: null, questionFailure: null })
  assert.ok(empty.unmeasured.specGate)
  assert.deepEqual(regressed(m, { ...m, specGate: { total: 3, agreement: 0.2, questionFailure: 1 / 3 } }), ['spec gate agreement fell'])
  assert.deepEqual(regressed(m, { ...m, specGate: { total: 3, agreement: 0.5, questionFailure: 0.6 } }), ['spec gate question failure rose'])
})
