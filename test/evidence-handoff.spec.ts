// spec 2026-11-12 A21 (D8): the reviewer's per-criterion evidence lines are kept in the review record,
// `bake spec evidence <spec>` writes them into the spec, and a commit that changes only those lines uses its
// parent's review and verify records at handoff. Any other change is stopped with today's message.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { evidenceOnlyCommit, parseRawDiff, parseVerdict, blankEvidence } from '../lib/review.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const SPEC_ID = '2026-11-12-thing'
const SPEC_REL = `docs/specs/${SPEC_ID}/spec.md`

const SPEC = `# Thing

<!-- bake: index -->
<!-- bake: index end -->

## 8. Acceptance criteria

### A1. one
- covers: D1
- check: test/a.spec.ts
- evidence:

Body one.

### A2. two
- covers: D1
- check: test/b.spec.ts
- evidence:

Body two.
`

const REPORT = [
  '리뷰 끝.',
  '## 수용 근거',
  '- A1: test/a.spec.ts "one works" passes',
  '**A2** — bake-verify.log: 3 pass',
  '',
  '판정: Ready to merge',
  '민감 변경: 없음',
  '수용 근거: 2/2',
].join('\n')

// --- pure ---

test('A21 (1): parseVerdict keeps one evidence line per criterion ID; the verdict lines are unchanged', () => {
  const v = parseVerdict(REPORT)!
  assert.deepEqual(v.evidence, { A1: 'test/a.spec.ts "one works" passes', A2: 'bake-verify.log: 3 pass' })
  assert.deepEqual(v.lines, ['판정: Ready to merge', '민감 변경: 없음', '수용 근거: 2/2'])
  assert.equal(v.ready, true)
  assert.deepEqual(parseVerdict('판정: Ready to merge')!.evidence, {})
  // A section-format ID is kept as written.
  assert.deepEqual(parseVerdict('## 수용 근거\nA-3: 수동: run it\n판정: Changes required')!.evidence, { 'A-3': '수동: run it' })
})

test('D8: blankEvidence empties only the value of evidence field lines of acceptance blocks', () => {
  const filled = SPEC.replace('- evidence:\n\nBody one', '- evidence: x\n\nBody one')
  assert.equal(blankEvidence(filled), blankEvidence(SPEC))
  assert.equal(blankEvidence(SPEC), SPEC)
  assert.notEqual(blankEvidence(SPEC.replace('Body one', 'Body 1')), blankEvidence(SPEC))
  // A section-format file has no fields: nothing changes.
  const sections = '# S\n\n### A1. x\n- evidence: y\n'
  assert.equal(blankEvidence(sections), sections)
  // An evidence line that is not a field of an acceptance block keeps its value.
  const decision = filled.replace('### A1. one', '### D1. one')
  assert.ok(blankEvidence(decision).includes('- evidence: x'))
})

test('D8: evidenceOnlyCommit is strict: modified spec files with only evidence changes', () => {
  const isSpec = (p: string) => p === SPEC_REL
  const filled = SPEC.replace('- evidence:\n\nBody one', '- evidence: x\n\nBody one')
  const m = { status: 'M', srcMode: '100644', dstMode: '100644', path: SPEC_REL, before: SPEC, after: filled }
  assert.equal(evidenceOnlyCommit([m], isSpec), true)
  assert.equal(evidenceOnlyCommit([], isSpec), false)
  assert.equal(evidenceOnlyCommit([{ ...m, after: filled.replace('Body two', 'Body 2') }], isSpec), false)
  assert.equal(evidenceOnlyCommit([m, { ...m, path: 'README.md' }], isSpec), false)
  for (const status of ['A', 'D', 'R', 'C', 'T']) assert.equal(evidenceOnlyCommit([{ ...m, status }], isSpec), false, status)
  assert.equal(evidenceOnlyCommit([{ ...m, dstMode: '100755' }], isSpec), false)
  assert.equal(evidenceOnlyCommit([{ ...m, srcMode: '120000', dstMode: '120000' }], isSpec), false)
  assert.equal(evidenceOnlyCommit([{ ...m, before: null }], isSpec), false)
  // Review finding 5: adding or moving an evidence line is not "only the value changed" (check rule (6) counts it).
  const added = filled.replace('- evidence: x\n', '- evidence: x\n- evidence: y\n')
  assert.equal(evidenceOnlyCommit([{ ...m, after: added }], isSpec), false)
  const moved = SPEC.replace('- check: test/a.spec.ts\n- evidence:\n\nBody one', '- evidence: x\n- check: test/a.spec.ts\n\nBody one')
  assert.notEqual(moved, SPEC)
  assert.equal(evidenceOnlyCommit([{ ...m, after: moved }], isSpec), false)
})

test('D8: parseRawDiff reads `git diff --raw -z` records', () => {
  const a = 'a'.repeat(40)
  const b = 'b'.repeat(40)
  const raw = `:100644 100644 ${a} ${b} M\0docs/x y.md\0:000000 100644 ${'0'.repeat(40)} ${b} A\0new.md\0`
  assert.deepEqual(parseRawDiff(raw), [
    { srcMode: '100644', dstMode: '100644', srcSha: a, dstSha: b, status: 'M', path: 'docs/x y.md' },
    { srcMode: '000000', dstMode: '100644', srcSha: '0'.repeat(40), dstSha: b, status: 'A', path: 'new.md' },
  ])
})

// --- end to end ---

function world() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-evidence-')))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  const bare = path.join(dir, 'remote.git')
  fs.mkdirSync(repo)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  spawnSync('git', ['init', '-q', '--bare', bare])
  g('remote', 'add', 'origin', bare)
  fs.mkdirSync(path.join(repo, 'docs', 'specs', SPEC_ID), { recursive: true })
  fs.writeFileSync(path.join(repo, SPEC_REL), SPEC)
  fs.writeFileSync(path.join(repo, 'docs', 'notes.md'), '# notes\n- evidence:\n')
  fs.writeFileSync(path.join(repo, 'README.md'), 'x\n')
  g('add', '.')
  g('commit', '-qm', 'init')
  g('push', '-q', 'origin', 'main')
  g('fetch', '-q', 'origin')
  const adapters = path.join(dir, 'adapters')
  fs.mkdirSync(adapters)
  fs.writeFileSync(
    path.join(adapters, 'tool.json'),
    JSON.stringify({ project: 'tool', match: { remote: bare }, status: 'approved', stage_map: [], graph: { nodes: [{ id: 'intake', label: 'Intake' }], routes: [] }, verify: { command: 'echo "ℹ pass 3"', approved: true }, git: { base: 'main', allowed_remotes: ['origin'], sensitive_paths: [] }, layout: { spec: 'docs/specs/{id}/spec.md' } }),
  )
  // No gh: handoff stops after the push with "gh pr create failed", which is past every record check.
  const nogh = path.join(dir, 'nogh')
  fs.mkdirSync(nogh)
  fs.writeFileSync(path.join(nogh, 'gh'), '#!/bin/sh\nexit 1\n')
  fs.chmodSync(path.join(nogh, 'gh'), 0o755)
  const env = { BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_NO_LAUNCHCTL: '1', BAKE_ADAPTERS_DIR: adapters, PATH: `${nogh}:${process.env.PATH}` }
  const bake = (args: string[]) => spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: repo, encoding: 'utf8', env: { ...process.env, ...env } })
  const review = (message: string) => {
    const r = spawnSync('node', [path.join(ROOT, 'hooks', 'review-record.ts')], { input: JSON.stringify({ hook_event_name: 'SubagentStop', agent_type: 'bake:bake-reviewer', cwd: repo, last_assistant_message: message }), encoding: 'utf8', env: { ...process.env, ...env } })
    assert.equal(r.status, 0, r.stderr)
  }
  const head = () => g('rev-parse', 'HEAD').stdout.trim()
  const record = (sha: string) => JSON.parse(fs.readFileSync(path.join(home, 'tool', 'reviews', sha), 'utf8'))
  const remoteHas = (branch: string) => spawnSync('git', ['--git-dir', bare, 'branch', '--list', branch], { encoding: 'utf8' }).stdout.trim() === branch
  return { dir, repo, g, bake, review, head, record, remoteHas }
}

type World = ReturnType<typeof world>

// A feature commit with a passing verify and a Ready review that carries evidence.
function reviewedFeature(w: World, branch: string): string {
  w.g('switch', '-q', '-c', branch)
  fs.writeFileSync(path.join(w.repo, 'a.txt'), 'a\n')
  w.g('add', '.')
  w.g('commit', '-qm', 'feat: a')
  assert.equal(w.bake(['verify']).status, 0)
  w.review(REPORT)
  return w.head()
}

function commitAll(w: World, msg: string) {
  w.g('add', '-A')
  const c = w.g('commit', '-qm', msg)
  assert.equal(c.status, 0, c.stderr)
}

test('A21 (1)(2): the review record keeps evidence by ID and `bake spec evidence <spec>` writes every line', () => {
  const w = world()
  const sha = reviewedFeature(w, 'bake/one')
  const rec = w.record(sha)
  assert.deepEqual(rec.evidence, { A1: 'test/a.spec.ts "one works" passes', A2: 'bake-verify.log: 3 pass' })
  assert.equal(rec.ready, true)
  assert.deepEqual(rec.lines, ['판정: Ready to merge', '민감 변경: 없음', '수용 근거: 2/2'])

  const r = w.bake(['spec', 'evidence', SPEC_ID])
  assert.equal(r.status, 0, r.stdout + r.stderr)
  const after = fs.readFileSync(path.join(w.repo, SPEC_REL), 'utf8')
  const expected = SPEC.replace('- evidence:\n\nBody one', '- evidence: test/a.spec.ts "one works" passes\n\nBody one').replace(
    '- evidence:\n\nBody two',
    '- evidence: bake-verify.log: 3 pass\n\nBody two',
  )
  assert.equal(after, expected)
})

test('A21 (2): `bake spec evidence <spec>` without a review record for HEAD writes nothing and exits 1', () => {
  const w = world()
  w.g('switch', '-q', '-c', 'bake/none')
  const r = w.bake(['spec', 'evidence', SPEC_ID])
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.match(r.stdout, /no review record/)
  assert.equal(fs.readFileSync(path.join(w.repo, SPEC_REL), 'utf8'), SPEC)
})

test('A21 (2): a criterion the record lacks is named, the others are written, exit 1', () => {
  const w = world()
  w.g('switch', '-q', '-c', 'bake/part')
  fs.writeFileSync(path.join(w.repo, 'a.txt'), 'a\n')
  commitAll(w, 'feat: a')
  w.review('## 수용 근거\nA1: only one\n판정: Changes required')
  const r = w.bake(['spec', 'evidence', SPEC_ID])
  assert.equal(r.status, 1)
  assert.match(r.stdout, /A2: no evidence in the review record/)
  assert.ok(fs.readFileSync(path.join(w.repo, SPEC_REL), 'utf8').includes('- evidence: only one\n'))
})

test('A21 (3): a commit with only evidence lines changed passes the handoff checks with the parent records', () => {
  const w = world()
  reviewedFeature(w, 'bake/ev')
  assert.equal(w.bake(['spec', 'evidence', SPEC_ID]).status, 0)
  commitAll(w, 'docs: evidence')
  const h = w.bake(['handoff'])
  assert.doesNotMatch(h.stdout, /no verification ran|no bake-reviewer Ready record/)
  assert.match(h.stdout, /gh pr create failed/)
  assert.equal(w.remoteHas('bake/ev'), true)
})

test('A21 (4): evidence mixed with any other change is stopped as today', () => {
  const cases: [string, (w: World) => void][] = [
    ['one character outside evidence', (w) => fs.writeFileSync(path.join(w.repo, SPEC_REL), fs.readFileSync(path.join(w.repo, SPEC_REL), 'utf8').replace('Body two.', 'Body two!'))],
    ['another file', (w) => fs.writeFileSync(path.join(w.repo, 'README.md'), 'y\n')],
    ['a file outside the layout', (w) => fs.writeFileSync(path.join(w.repo, 'docs', 'notes.md'), '# notes\n- evidence: x\n')],
    ['a new spec file', (w) => {
      fs.mkdirSync(path.join(w.repo, 'docs', 'specs', '2026-11-13-other'), { recursive: true })
      fs.writeFileSync(path.join(w.repo, 'docs', 'specs', '2026-11-13-other', 'spec.md'), SPEC)
    }],
  ]
  for (const [name, change] of cases) {
    const w = world()
    reviewedFeature(w, 'bake/mixed')
    assert.equal(w.bake(['spec', 'evidence', SPEC_ID]).status, 0)
    change(w)
    commitAll(w, 'docs: evidence and more')
    const h = w.bake(['handoff'])
    assert.equal(h.status, 2, name)
    assert.match(h.stdout, /handoff stopped: not pushing bake\/mixed: no verification ran for this commit/, name)
    assert.equal(w.remoteHas('bake/mixed'), false, name)
  }
})

test('A21 (4): with a verify record on HEAD but no review, a mixed commit stops at the review check', () => {
  const w = world()
  reviewedFeature(w, 'bake/rev')
  assert.equal(w.bake(['spec', 'evidence', SPEC_ID]).status, 0)
  fs.writeFileSync(path.join(w.repo, 'README.md'), 'y\n')
  commitAll(w, 'docs: evidence and readme')
  assert.equal(w.bake(['verify']).status, 0)
  const h = w.bake(['handoff'])
  assert.equal(h.status, 2)
  assert.match(h.stdout, /no bake-reviewer Ready record for /)
})

test('A21 (5): an evidence-only commit whose parent has no records is stopped', () => {
  const w = world()
  w.g('switch', '-q', '-c', 'bake/bare')
  fs.writeFileSync(path.join(w.repo, 'a.txt'), 'a\n')
  commitAll(w, 'feat: a')
  // A review without verify on the parent: the parent records are incomplete.
  w.review(REPORT)
  assert.equal(w.bake(['spec', 'evidence', SPEC_ID]).status, 0)
  commitAll(w, 'docs: evidence')
  const h = w.bake(['handoff'])
  assert.equal(h.status, 2)
  assert.match(h.stdout, /no verification ran for this commit/)
  assert.equal(w.remoteHas('bake/bare'), false)
})

// D8 + D41: unattended, the sandbox denies reading review records, so the guard runs
// `bake spec evidence <spec>` itself outside the sandbox, like `bake ask` and `bake handoff`.
import { privilegedBake } from '../lib/headless.ts'
test('D8 the guard runs bake spec evidence <spec> outside the sandbox, only in its plain one-argument form', () => {
  assert.deepEqual(privilegedBake('bake spec evidence 2026-11-12-x'), { sub: 'spec-evidence', args: ['2026-11-12-x'] })
  assert.equal(privilegedBake('bake spec evidence 2026-11-12-x A1 "text"'), null)
  assert.equal(privilegedBake('bake spec evidence'), null)
  assert.equal(privilegedBake('bake spec show 2026-11-12-x D1'), null)
  assert.deepEqual(privilegedBake('bake handoff --title t'), { sub: 'handoff', args: ['--title', 't'] })
})

// Review finding (2026-11-12): evidence text is not a relation. Block IDs inside an evidence line (a test title
// such as "A13 (D6): ...") are not references, so filling evidence can never change what check reports.
import { checkSpec as checkSpecForEvidence, parseSpec as parseSpecForEvidence, setEvidence as setEvidenceForTest } from '../lib/specblocks.ts'
test('D4/D8: IDs inside an evidence line are not references; an evidence-only change leaves check output equal', () => {
  const before = parseSpecForEvidence(SPEC_ID, { path: SPEC_REL, text: SPEC })
  const a = before.blocks.find((b) => b.kind === 'A')!
  const text = setEvidenceForTest(SPEC, a.id, 'test "A9 (D77, Z1): x" passed; see D99')!
  const after = parseSpecForEvidence(SPEC_ID, { path: SPEC_REL, text })
  assert.deepEqual(checkSpecForEvidence(after).lines, checkSpecForEvidence(before).lines)
})

test('D8: a HEAD with its own failing verify record is not rescued by the parent records', () => {
  const w = world()
  const parent = reviewedFeature(w, 'bake/fail')
  assert.equal(w.bake(['spec', 'evidence', SPEC_ID]).status, 0)
  commitAll(w, 'docs: evidence')
  const verifyDir = path.join(w.dir, 'home', 'tool', 'verify')
  const rec = JSON.parse(fs.readFileSync(path.join(verifyDir, `${parent}.json`), 'utf8'))
  fs.writeFileSync(path.join(verifyDir, `${w.head()}.json`), JSON.stringify({ ...rec, sha: w.head(), code: 1 }))
  const h = w.bake(['handoff'])
  assert.equal(h.status, 2)
  assert.match(h.stdout, /verification failed \(exit 1\)/)
  assert.equal(w.remoteHas('bake/fail'), false)
})

test('D8: a passing verify run again on the evidence commit keeps the parent review in use', () => {
  const w = world()
  reviewedFeature(w, 'bake/reverify')
  assert.equal(w.bake(['spec', 'evidence', SPEC_ID]).status, 0)
  commitAll(w, 'docs: evidence')
  assert.equal(w.bake(['verify']).status, 0)
  const h = w.bake(['handoff'])
  assert.doesNotMatch(h.stdout, /no verification ran|no bake-reviewer Ready record/)
  assert.equal(w.remoteHas('bake/reverify'), true)
})

// Review note 3 (2026-11-12): only lines under the report's `## 수용 근거` heading are evidence, so a finding line
// that starts with a criterion ID can never replace it.
test('D8 parseVerdict reads evidence only under the 수용 근거 heading', () => {
  const report = [
    '## 수용 근거',
    '- A1: test/a.spec.ts "one"',
    '- A2: 수동: run it',
    '',
    '## 발견',
    '- A1: this finding line must not replace the evidence',
    '',
    '판정: Ready to merge',
    '민감 변경: 없음',
    '수용 근거: 2/2',
  ].join('\n')
  assert.deepEqual(parseVerdict(report)!.evidence, { A1: 'test/a.spec.ts "one"', A2: '수동: run it' })
  // Without the heading there is no evidence: `bake spec evidence` then names every criterion and exits 1.
  assert.deepEqual(parseVerdict('- A1: x\n판정: Ready to merge\n민감 변경: 없음\n수용 근거: 1/1')!.evidence, {})
})
