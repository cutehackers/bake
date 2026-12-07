import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  PROMPT_SIGNALS,
  describeCandidate,
  gateCandidates,
  improvementChain,
  lastHumanPrompt,
  openCandidates,
  promptSignal,
  reviewCandidate,
  reworkCandidates,
  revertCommand,
  shortText,
  shownSources,
  skipPrompt,
  unattendedSession,
  verifyFailure,
} from '../lib/candidate.ts'
import type { Candidate, CandidateDraft, TriageLine } from '../lib/candidate.ts'
import type { GateRecord } from '../lib/gates.ts'
import { parseVerdict } from '../lib/review.ts'
import { emptyState } from '../lib/types.ts'
import type { Correction, StageState } from '../lib/types.ts'
import { appendCandidates, appendTriage, readCandidates, readTriage } from '../lib/node/candidates.ts'
import { projectDirs } from '../lib/node/home.ts'
import type { Project } from '../lib/node/project.ts'

const TOKEN = 'ghp_' + 'a'.repeat(36)

// A-1
test('promptSignal names the first pattern that matches a correction or change of direction', () => {
  for (const t of ['아니 그거 말고 enum으로', '하지마', '그건 잘못됐어', 'No, use the adapter', "don't push yet", 'stop', 'revert that']) {
    const s = promptSignal(t)
    assert.equal(typeof s, 'string', t)
    assert.ok(PROMPT_SIGNALS.some((p) => p.name === s), t)
  }
  assert.equal(promptSignal('아니 그거 말고 enum으로'), '아니')
  for (const t of ['에러가 아니라 경고야', '좋아 계속해', 'now add tests', 'notice the log', '']) assert.equal(promptSignal(t), null, t)
})

test('PROMPT_SIGNALS: every pattern has a distinct name', () => {
  const names = PROMPT_SIGNALS.map((p) => p.name)
  assert.ok(names.every((n) => n.length > 0))
  assert.equal(new Set(names).size, names.length)
})

// A-2
test('skipPrompt drops bake commands, question answers and headless prompts', () => {
  for (const t of ['/bake', '/bake-note 아니야', '  /bake-retro', 'Answer to your question: no']) assert.equal(skipPrompt(t, false), true, t)
  assert.equal(skipPrompt('아니 다시 해', true), true)
  assert.equal(skipPrompt('/team-flow 아니', false), false)
  assert.equal(skipPrompt('아니 다시 해', false), false)
})

// D118 (1): text Claude Code injects as a prompt is not the person's words.
test('skipPrompt drops task notifications, system notices and peer session messages', () => {
  for (const t of [
    '<task-notification>\n<summary>wrong file</summary></task-notification>',
    '  <system-reminder>do not stop</system-reminder>',
    '[SYSTEM NOTIFICATION - NOT USER INPUT]\n<task-notification>잘못</task-notification>',
    'Another Claude session sent a message:\n<cross-session-message from="x">아니 그거 말고</cross-session-message>',
    '<cross-session-message from="x">stop</cross-session-message>',
  ]) assert.equal(skipPrompt(t, false), true, t)
  assert.equal(skipPrompt('그 <task-notification> 말고 다른 거', false), false)
})

// D118 (2): sessions nobody types into.
test('unattendedSession: bake headless runs and SDK entrypoints such as claude -p', () => {
  assert.equal(unattendedSession({ BAKE_HEADLESS: '1' }), true)
  assert.equal(unattendedSession({ CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }), true)
  assert.equal(unattendedSession({ CLAUDE_CODE_ENTRYPOINT: 'sdk-ts' }), true)
  assert.equal(unattendedSession({ CLAUDE_CODE_ENTRYPOINT: 'cli' }), false)
  assert.equal(unattendedSession({ CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }), false)
  assert.equal(unattendedSession({}), false)
})

// A-3
test('shortText removes code, masks secrets, shortens HOME, collapses spaces and caps the length', () => {
  const t = shortText('see\n```\nconst x = 1\n```\nand ' + TOKEN + ' in /u/x/repo/a.ts', '/u/x')
  assert.ok(t.includes('[code omitted: see refs]'))
  assert.ok(t.includes('[REDACTED:GitHub token]'))
  assert.ok(!t.includes(TOKEN))
  assert.ok(t.includes('~/repo/a.ts'))
  assert.ok(!t.includes('/u/x'))
  assert.equal(shortText('a   b\n\n c', null), 'a b c')
  const long = shortText('x'.repeat(201), null)
  assert.equal(long.length, 200)
  assert.ok(long.endsWith('…'))
  assert.equal(shortText('y'.repeat(200), null), 'y'.repeat(200))
  // A path that only starts like HOME is not under it.
  assert.equal(shortText('/u/xy/a', '/u/x'), '/u/xy/a')
})

function gate(over: Partial<GateRecord>): GateRecord {
  return {
    at: 1,
    project: 'p',
    session_id: 's1',
    stage: 'spec-review',
    kind: 'spec-review',
    floor: false,
    question: 'Which?',
    options: ['A (Recommended)', 'B'],
    recommended: 'A (Recommended)',
    answer: 'B',
    waited_ms: 0,
    ...over,
  }
}

// A-4
test('gateCandidates: one candidate per answer that differs from the recommendation', () => {
  const [d] = gateCandidates([gate({})], 'tu1')
  assert.equal(d.source, 'gate')
  assert.equal(d.key, 'gate:tu1:1')
  assert.equal(d.text, 'Q: Which? / recommended: A (Recommended) / answer: B')
  assert.equal(gateCandidates([gate({ answer: 'my own words' })], 'tu1').length, 1)
  assert.equal(gateCandidates([gate({ answer: 'A (Recommended)' })], 'tu1').length, 0)
  assert.equal(gateCandidates([gate({ recommended: null, options: ['A', 'B'] })], 'tu1').length, 0)
  assert.equal(gateCandidates([gate({ answer: null })], 'tu1').length, 0)
  const two = gateCandidates([gate({ answer: 'A (Recommended)' }), gate({ question: 'Second?' })], 'tu2')
  assert.equal(two.length, 1)
  assert.equal(two[0].key, 'gate:tu2:2')
})

function reworkState(rounds: Record<string, number>): StageState {
  return { ...emptyState('s1', 'p', 1), stage: 'implement', rounds }
}

// A-5
test('reworkCandidates: one candidate per round not written yet', () => {
  const st = reworkState({ 'review>implement': 2 })
  const both = reworkCandidates(st, 's1', 't1', new Set())
  assert.deepEqual(
    both.map((d) => d.key),
    ['rework:s1:t1:review>implement:1', 'rework:s1:t1:review>implement:2'],
  )
  assert.equal(both[0].text, 'rework review -> implement, round 1')
  const one = reworkCandidates(st, 's1', 't1', new Set(['rework:s1:t1:review>implement:1']))
  assert.deepEqual(
    one.map((d) => d.key),
    ['rework:s1:t1:review>implement:2'],
  )
  assert.equal(reworkCandidates(reworkState({}), 's1', 't1', new Set()).length, 0)
  const other = reworkCandidates(st, 's1', 't2', new Set())
  assert.notEqual(other[0].key, both[0].key)
  assert.equal(reworkCandidates(st, 's1', null, new Set())[0].key, 'rework:s1:-:review>implement:1')
  const capped = reworkCandidates({ ...st, rework: { kind: 'rework', from: 'review', round: 2, max: 3 } }, 's1', 't1', new Set())
  assert.equal(capped[1].text, 'rework review -> implement, round 2 of 3')
})

// D118 (3): the person's last prompt goes with the move back, so retro can tell rework from a new request.
test('reworkCandidates: the last human prompt goes into summary and text', () => {
  const st = reworkState({ 'handoff>verify': 1 })
  const [d] = reworkCandidates(st, 's1', 't1', new Set(), '로그인 화면 버튼도 깨져 있어')
  assert.equal(d.summary, 'handoff에서 verify로 되돌아갔다(1회째). 직전 요청: "로그인 화면 버튼도 깨져 있어"')
  assert.equal(d.text, 'rework handoff -> verify, round 1 / prompt: 로그인 화면 버튼도 깨져 있어')
  assert.equal(d.key, 'rework:s1:t1:handoff>verify:1')
  const [masked] = reworkCandidates(st, 's1', 't1', new Set(), TOKEN + ' ' + 'z'.repeat(300))
  assert.ok(!masked.summary.includes(TOKEN) && !masked.text.includes(TOKEN))
  assert.ok(masked.summary.length <= 120 && masked.text.length <= 200)
  assert.equal(reworkCandidates(st, 's1', 't1', new Set(), null)[0].summary, 'handoff에서 verify로 되돌아갔다(1회째)')
})

test('lastHumanPrompt: the newest prompt a person typed in the main session', () => {
  const line = (o: object) => JSON.stringify(o)
  const jsonl = [
    line({ type: 'user', origin: { kind: 'human' }, message: { role: 'user', content: '첫 요청' } }),
    line({ type: 'user', origin: { kind: 'human' }, message: { role: 'user', content: [{ type: 'text', text: '두 번째 요청' }] } }),
    line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }] } }),
    line({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'out' }] } }),
    line({ type: 'user', isMeta: true, origin: { kind: 'peer' }, message: { role: 'user', content: 'Another Claude session sent a message: stop' } }),
    line({ type: 'user', isMeta: true, message: { role: 'user', content: '<task-notification>wrong</task-notification>' } }),
    line({ type: 'user', isSidechain: true, origin: { kind: 'human' }, message: { role: 'user', content: 'subagent prompt' } }),
    'not json',
    '',
  ].join('\n')
  assert.equal(lastHumanPrompt(jsonl), '두 번째 요청')
  // Older transcripts have no origin: a plain prompt that is not meta and not injected text counts.
  const old = [line({ type: 'user', message: { role: 'user', content: '예전 요청' } }), line({ type: 'user', message: { role: 'user', content: '<task-notification>x</task-notification>' } })].join('\n')
  assert.equal(lastHumanPrompt(old), '예전 요청')
  assert.equal(lastHumanPrompt(''), null)
})

// A-6
test('reviewCandidate: a verdict that is not ready makes a candidate keyed by the reviewer agent', () => {
  const changes = reviewCandidate(parseVerdict('판정: Changes required')!, 'ag1')
  assert.ok(changes)
  assert.equal(changes.key, 'review:ag1')
  assert.equal(changes.run_id, 'ag1')
  assert.equal(changes.source, 'review')
  const partial = reviewCandidate(parseVerdict('판정: Ready to merge\n수용 근거: 2/3')!, 'ag2')
  assert.ok(partial)
  assert.equal(partial.text, '판정: Ready to merge; 수용 근거: 2/3')
  assert.equal(reviewCandidate(parseVerdict('판정: Ready to merge')!, 'ag3'), null)
  assert.equal(reviewCandidate(parseVerdict('판정: Ready to merge\n수용 근거: 3/3')!, 'ag3'), null)
})

function cand(id: string, key: string, at: string, over: Partial<Candidate> = {}): Candidate {
  return {
    id,
    at,
    project: 'p',
    session_id: 's1',
    task_id: null,
    stage: null,
    uncertain: false,
    source: 'prompt',
    signal: '아니',
    key,
    summary: `summary ${id}`,
    text: 't',
    refs: [],
    ...over,
  }
}

// A-7
test('openCandidates drops triaged candidates and repeated keys, newest first', () => {
  const c = [
    cand('a', 'k1', '2026-10-01T00:00:00.000Z'),
    cand('b', 'k2', '2026-10-02T00:00:00.000Z'),
    cand('c', 'k3', '2026-10-03T00:00:00.000Z'),
    cand('d', 'k1', '2026-10-04T00:00:00.000Z'),
    cand('e', 'k5', '2026-10-05T00:00:00.000Z'),
  ]
  const t: TriageLine[] = [
    { at: '2026-10-06T00:00:00.000Z', candidate_id: 'b', outcome: 'noted', correction_id: 'c1' },
    { at: '2026-10-06T00:00:00.000Z', candidate_id: 'c', outcome: 'dropped' },
  ]
  assert.deepEqual(
    openCandidates(c, t).map((x) => x.id),
    ['e', 'a'],
  )
})

// A-23
test('describeCandidate writes one plain sentence per source', () => {
  assert.equal(
    describeCandidate({ source: 'gate', stage: 'spec-review', recommended: 'A (Recommended)', answer: 'B' }),
    'spec-review gate에서 추천 "A" 대신 "B"을 골랐다',
  )
  assert.equal(describeCandidate({ source: 'gate', stage: null, recommended: 'A', answer: 'B' }), 'gate에서 추천 "A" 대신 "B"을 골랐다')
  assert.equal(describeCandidate({ source: 'rework', from: 'review', to: 'implement', round: 1 }), 'review에서 implement로 되돌아갔다(1회째)')
  assert.equal(
    describeCandidate({ source: 'review', verdict: 'Ready to merge', evidence: '2/3' }),
    'reviewer가 결과를 받아들이지 않았다(Ready to merge, 수용 근거 2/3)',
  )
  assert.equal(describeCandidate({ source: 'review', verdict: 'Changes required', evidence: null }), 'reviewer가 결과를 받아들이지 않았다(Changes required)')
  assert.equal(describeCandidate({ source: 'interrupt', stage: 'implement', tool: 'Edit' }), '사람이 implement에서 Edit 실행을 멈췄다')
  assert.equal(describeCandidate({ source: 'interrupt', stage: null, tool: 'Bash' }), '사람이 Bash 실행을 멈췄다')
  assert.equal(describeCandidate({ source: 'prompt', stage: 'plan', signal: '아니' }), '사람이 plan에서 방향을 바꿨다("아니")')
  assert.equal(describeCandidate({ source: 'prompt', stage: null, signal: 'no' }), '사람이 방향을 바꿨다("no")')
  const masked = describeCandidate({ source: 'gate', stage: 'plan', recommended: 'A', answer: TOKEN + ' ' + 'z'.repeat(200) })
  assert.ok(masked.includes('[REDACTED:GitHub token]'))
  assert.ok(!masked.includes(TOKEN))
  assert.ok(masked.length <= 120)
})

test('draft builders fill summary', () => {
  assert.equal(gateCandidates([gate({})], 'tu1')[0].summary, 'spec-review gate에서 추천 "A" 대신 "B"을 골랐다')
  assert.equal(reworkCandidates(reworkState({ 'review>implement': 1 }), 's1', null, new Set())[0].summary, 'review에서 implement로 되돌아갔다(1회째)')
  assert.equal(reviewCandidate(parseVerdict('판정: Changes required')!, 'ag1')!.summary, 'reviewer가 결과를 받아들이지 않았다(Changes required)')
})

function correction(id: string, status: Correction['status'], promoted_to?: string): Correction {
  return {
    id,
    created_at: '2026-10-01T00:00:00.000Z',
    project: 'p',
    stage: 'conversation',
    target: 'x',
    source: 'human',
    severity: 'minor',
    status,
    ...(promoted_to ? { promoted_to } : {}),
    refs: [],
    produced: 'a',
    corrected_to: 'b',
    reason: 'c',
  }
}

// A-25 (pure part)
test('improvementChain links noted candidates to their correction, newest first', () => {
  const c = [cand('a', 'k1', '2026-10-01T00:00:00.000Z'), cand('b', 'k2', '2026-10-02T00:00:00.000Z'), cand('c', 'k3', '2026-10-03T00:00:00.000Z'), cand('d', 'k4', '2026-10-04T00:00:00.000Z')]
  const t: TriageLine[] = [
    { at: '2026-10-05T00:00:00.000Z', candidate_id: 'a', outcome: 'noted', correction_id: 'c-promoted' },
    { at: '2026-10-06T00:00:00.000Z', candidate_id: 'b', outcome: 'noted', correction_id: 'c-open' },
    { at: '2026-10-07T00:00:00.000Z', candidate_id: 'c', outcome: 'dropped' },
    { at: '2026-10-08T00:00:00.000Z', candidate_id: 'd', outcome: 'noted', correction_id: 'c-gone' },
  ]
  const corrections = [correction('c-promoted', 'promoted', 'skills/bake/SKILL.md'), correction('c-open', 'open')]
  const chain = improvementChain(c, t, corrections)
  assert.deepEqual(chain, [
    { candidate_id: 'd', summary: 'summary d', noted_at: '2026-10-08T00:00:00.000Z', correction_id: 'c-gone', correction_status: 'missing' },
    { candidate_id: 'b', summary: 'summary b', noted_at: '2026-10-06T00:00:00.000Z', correction_id: 'c-open', correction_status: 'open' },
    {
      candidate_id: 'a',
      summary: 'summary a',
      noted_at: '2026-10-05T00:00:00.000Z',
      correction_id: 'c-promoted',
      correction_status: 'promoted',
      promoted_to: 'skills/bake/SKILL.md',
    },
  ])
  assert.equal(improvementChain(c, t, corrections, 2).length, 2)
})

// Storage (slice gate 2026-10-30)
function tmpProject(): { project: Project; home: string } {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-cand-'))
  const dirs = projectDirs('p', home)
  return { home, project: { key: 'p', dirs } as Project }
}

function draft(key: string): CandidateDraft {
  return { source: 'prompt', signal: '아니', key, summary: '사람이 방향을 바꿨다("아니")', text: '아니 ' + TOKEN, refs: [], session_id: 's1', task_id: null, stage: null, uncertain: false }
}

test('ProjectDirs has the two candidate files', () => {
  const d = projectDirs('p', '/h')
  assert.equal(d.candidates, path.join('/h', 'p', 'candidates.jsonl'))
  assert.equal(d.candidateTriage, path.join('/h', 'p', 'candidate-triage.jsonl'))
})

test('appendCandidates adds id, at, project, skips keys already written and keeps text masked', () => {
  const { project, home } = tmpProject()
  const prev = process.env.BAKE_HOME
  process.env.BAKE_HOME = home
  try {
    const now = Date.UTC(2026, 9, 30, 12)
    const first = appendCandidates(project, [draft('k1'), draft('k1'), draft('k2')], now)
    assert.equal(first.length, 2)
    assert.match(first[0].id, /^20261030-prompt-[0-9a-f]{6}$/)
    assert.equal(first[0].at, new Date(now).toISOString())
    assert.equal(first[0].project, 'p')
    assert.ok(!first[0].text.includes(TOKEN))
    const again = appendCandidates(project, [draft('k1'), draft('k3')], now)
    assert.deepEqual(
      again.map((c) => c.key),
      ['k3'],
    )
    assert.deepEqual(
      readCandidates('p').map((c) => c.key),
      ['k1', 'k2', 'k3'],
    )
  } finally {
    if (prev === undefined) delete process.env.BAKE_HOME
    else process.env.BAKE_HOME = prev
  }
})

test('appendCandidates skips broken lines when looking for keys', () => {
  const { project } = tmpProject()
  fs.mkdirSync(path.dirname(project.dirs.candidates), { recursive: true })
  fs.writeFileSync(project.dirs.candidates, 'not json\n' + JSON.stringify({ key: 'k1' }) + '\n{"key":\n')
  const out = appendCandidates(project, [draft('k1'), draft('k2')], Date.now())
  assert.deepEqual(
    out.map((c) => c.key),
    ['k2'],
  )
})

test('appendCandidates writes nothing when the file cannot be read', { skip: process.getuid?.() === 0 }, () => {
  const { project } = tmpProject()
  fs.mkdirSync(path.dirname(project.dirs.candidates), { recursive: true })
  fs.writeFileSync(project.dirs.candidates, JSON.stringify({ key: 'k1' }) + '\n')
  fs.chmodSync(project.dirs.candidates, 0o000)
  try {
    assert.deepEqual(appendCandidates(project, [draft('k2')], Date.now()), [])
  } finally {
    fs.chmodSync(project.dirs.candidates, 0o600)
  }
  assert.equal(fs.readFileSync(project.dirs.candidates, 'utf8'), JSON.stringify({ key: 'k1' }) + '\n')
})

test('appendTriage and readTriage round trip', () => {
  const { home } = tmpProject()
  const prev = process.env.BAKE_HOME
  process.env.BAKE_HOME = home
  try {
    assert.deepEqual(readTriage('p'), [])
    const lines: TriageLine[] = [
      { at: '2026-10-30T00:00:00.000Z', candidate_id: 'a', outcome: 'noted', correction_id: 'c1' },
      { at: '2026-10-30T00:00:00.000Z', candidate_id: 'b', outcome: 'dropped' },
    ]
    appendTriage('p', lines)
    assert.deepEqual(readTriage('p'), lines)
  } finally {
    if (prev === undefined) delete process.env.BAKE_HOME
    else process.env.BAKE_HOME = prev
  }
})

// D118 (4): Drop closes only what the person saw.
test('bake-retro skill drops only the ids it showed and does not list candidates twice', () => {
  const skill = fs.readFileSync(path.join(import.meta.dirname, '..', 'skills', 'bake-retro', 'SKILL.md'), 'utf8')
  const part = skill.slice(skill.indexOf('## 1. Candidates'), skill.indexOf('## 2. Prepare'))
  assert.match(part, /Do not run\s+`bake retro candidates` again in this retro/)
  assert.match(part, /--drop` with the ids from the step 4\s+list that were not picked, and no other id/)
  assert.doesNotMatch(part, /with all of them/)
  assert.match(part, /직전 요청/)
})

test('D123: verifyFailure reads the exit code of a failed bake verify only', () => {
  const sha = 'b'.repeat(40)
  assert.equal(verifyFailure('bake verify', `verify: exit 1, 2 test(s) ran at ${sha} clean`), 1)
  assert.equal(verifyFailure('cd x && bin/bake verify', `verify: exit 3, 0 test(s) ran at none dirty`), 3)
  assert.equal(verifyFailure('bake verify', `verify: exit 0, 2 test(s) ran at ${sha} clean`), null)
  assert.equal(verifyFailure('echo bake verifying', `verify: exit 1, 2 test(s) ran at ${sha} clean`), null)
  assert.equal(verifyFailure('bake verify', 'no output'), null)
})

test('D123: revertCommand takes a revert that makes a commit, not one that steers a revert in progress', () => {
  assert.equal(revertCommand('git revert HEAD --no-edit'), true)
  assert.equal(revertCommand('cd repo && git revert abc123'), true)
  assert.equal(revertCommand('git revert --abort'), false)
  assert.equal(revertCommand('git revert --continue'), false)
  assert.equal(revertCommand('git log --grep revert'), false)
})

test('D123: shownSources leaves out prompt candidates unless the source is on', () => {
  const c = [{ source: 'gate' }, { source: 'prompt' }, { source: 'verify' }] as Candidate[]
  assert.deepEqual(shownSources(c, false).map((x) => x.source), ['gate', 'verify'])
  assert.equal(shownSources(c, true).length, 3)
  assert.equal(describeCandidate({ source: 'verify', stage: 'verify', code: 1 }), 'verify에서 bake verify가 실패했다(exit 1)')
  assert.equal(describeCandidate({ source: 'revert', stage: null }), 'commit을 git revert로 되돌렸다')
})
