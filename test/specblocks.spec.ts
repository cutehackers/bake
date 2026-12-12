// D1–D7, D10 (spec 2026-11-12-spec-format-units): 블록 형식 spec을 읽고, 쓰인 관계를 검사하고, 색인을 만들고,
// 조각(closure)과 영향 범위(dependents)를 관계로 계산하는 순수 함수(lib/specblocks.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import {
  formatIssue,
  INDEX_START,
  INDEX_END,
  parseSpec, parseTask, checkSpec, renderIndex, replaceIndex, closure, renderFragment, dependents, renderImpact,
  setEvidence, resolveRef, parseRef, utf8Length, blockHash, type ParsedSpec, type TaskFile,
} from '../lib/specblocks.ts'

const ROOT = path.resolve(import.meta.dirname, '..')

const ALPHA = '2026-01-01-alpha'
const BETA = '2026-01-02-beta'
const GAMMA = '2026-01-03-gamma'
const DELTA = '2026-01-04-delta'

const alphaText = `# Spec: alpha

<!-- bake: index -->
<!-- bake: index end -->

## 1. Problem

문제 문장. 사실은 X1, X2에 있다.

## 2. Intent

의도 문장 INTENT.

## 3. Non-goals

- 하지 않을 일 NONGOAL.

## 4. Design

### 4.1 불변 조건

### I1. 전역 불변
- by: 사람 (brief)
- area: global
- basis: X1

불변 본문 GLOBALI.

## 5. Decisions

### D1. 첫 결정
- by: 사람 (brief)
- status: decided
- basis: X2

D1 본문 BODYD1.

### D2. 둘째 결정
- by: 가정
- status: proposed
- basis: D1

D2 본문 BODYD2.

### D3. 셋째 결정
- by: 사람 (gate, O1)
- status: decided
- area: refs
- basis: D2
- depends: ${BETA}:D1

D3 본문 BODYD3.

### D4. 순환 하나
- by: 가정
- status: decided
- depends: D5

D4 본문 BODYD4.

### D5. 순환 둘
- by: 가정
- status: decided
- depends: D4

D5 본문 BODYD5.

### D6. 외딴 결정
- by: 사람 (brief), 가정 (줄 문법)
- status: decided

외딴 본문 SECRET6.

## 6. Failure and boundary behavior

### F1. 실패
- basis: D1

실패 본문 BODYF1.

## 7. What could be wrong

### R1. 위험
- basis: D2

위험 본문 BODYR1.

## 8. Acceptance criteria

### A1. 조건 하나
- covers: D1, D2, I1, F1
- check: test/x.spec.ts
- evidence:

조건 본문 BODYA1.

### A2. 조건 둘
- covers: D3, D4, D5, D6
- check: test/x.spec.ts
- evidence:

조건 본문 BODYA2.

## 9. Open decisions

### O1. 질문
- decides: D3

답 BODYO1.
`

const alphaFacts = `# 사실

### X1. 전역이 기대는 사실
- source: wc

사실 본문 GLOBALX.

### X2. 사실 둘
- source: ls

사실 본문 BODYX2.
`

const betaText = `# Spec: beta

<!-- bake: index -->
<!-- bake: index end -->

## 2. Intent

베타 의도.

## 5. Decisions

### D1. 베타 결정 하나
- by: 가정
- status: decided
- depends: ${ALPHA}:D3

베타 본문 BETAD1.

### D2. 베타 결정 둘
- by: 가정
- status: decided
- basis: ${ALPHA}:D2

베타 본문 BETAD2.

## 8. Acceptance criteria

### A1. 베타 조건
- covers: D1, D2
- check: test/x.spec.ts
- evidence:

베타 조건.
`

const gammaText = `# Spec: gamma

<!-- bake: index -->
<!-- bake: index end -->

## 5. Decisions

### D1. 감마 결정 하나
- by: 가정
- status: decided
- basis: ${BETA}:D2

감마 본문.

### D2. 감마 결정 둘
- by: 가정
- status: decided

감마 본문 둘.

## 8. Acceptance criteria

### A1. 감마 조건 하나
- covers: D1
- check: test/x.spec.ts
- evidence:

### A2. 감마 조건 둘
- covers: D2
- check: test/x.spec.ts
- evidence:
`

const deltaText = `# Spec: delta

<!-- bake: index -->
<!-- bake: index end -->

## 5. Decisions

### D1. 알파 D1을 대체
- by: 가정
- status: decided
- replaces: ${ALPHA}:D1

델타 본문.

## 8. Acceptance criteria

### A1. 델타 조건
- covers: D1
- check: test/x.spec.ts
- evidence:
`

const mainText = `# SPEC

## 5. Decisions

| # | 결정 | 내용 |
|---|---|---|
| D14 | core는 프로젝트를 모른다 | 본문 |
| D51 | 절 형식 | 본문 |

### D60. 제목으로 된 결정

본문.

## 6. Phases

| F0 | 구현 묶음 0 |
`

const alpha = (text = alphaText, facts = alphaFacts) =>
  parseSpec(ALPHA, { path: `specs/${ALPHA}/spec.md`, text }, [{ path: `specs/${ALPHA}/research/facts.md`, text: facts }])
const beta = (text = betaText) => parseSpec(BETA, { path: `specs/${BETA}/spec.md`, text })
const gamma = () => parseSpec(GAMMA, { path: `specs/${GAMMA}/spec.md`, text: gammaText })
const delta = (text = deltaText) => parseSpec(DELTA, { path: `specs/${DELTA}/spec.md`, text })
const main = () => parseSpec('main', { path: 'docs/SPEC.md', text: mainText })

// 색인을 새로 채운 본문 (bake spec index 다음 check의 흐름).
function indexed(text: string, id = ALPHA, facts = alphaFacts, tasks?: TaskFile[]): string {
  const s = id === ALPHA ? alpha(text, facts) : parseSpec(id, { path: `specs/${id}/spec.md`, text })
  const out = replaceIndex(text, renderIndex(s, tasks))
  assert.ok(out !== null)
  return out
}

function checkAlpha(text: string, facts = alphaFacts, opts: { tasks?: TaskFile[]; exists?: (p: string) => boolean; others?: ParsedSpec[] } = {}) {
  const fresh = indexed(text, ALPHA, facts, opts.tasks)
  return checkSpec(alpha(fresh, facts), { others: opts.others ?? [beta(), gamma(), main()], tasks: opts.tasks, exists: opts.exists })
}

function errorsOf(r: ReturnType<typeof checkSpec>) {
  return r.errors.map((e) => `${e.file}:${e.line}: ${e.id}: ${e.reason}`)
}

// --- A1: 블록과 참조를 읽는다 ---

test('A1 parseSpec reads seven block kinds with id, title, fields and line range from spec and research', () => {
  const s = alpha()
  assert.equal(s.format, 'blocks')
  const kinds = new Set(s.blocks.map((b) => b.kind))
  assert.deepEqual([...kinds].sort(), ['A', 'D', 'F', 'I', 'O', 'R', 'X'])
  const d3 = s.blocks.find((b) => b.id === 'D3')!
  assert.equal(d3.title, '셋째 결정')
  assert.equal(d3.file, `specs/${ALPHA}/spec.md`)
  assert.deepEqual(d3.fields.map((f) => f.name), ['by', 'status', 'area', 'basis', 'depends'])
  assert.equal(d3.fields.find((f) => f.name === 'depends')!.value, `${BETA}:D1`)
  const lines = alphaText.split('\n')
  assert.equal(lines[d3.line - 1], '### D3. 셋째 결정')
  assert.equal(lines[d3.end - 1], 'D3 본문 BODYD3.')
  const x1 = s.blocks.find((b) => b.id === 'X1')!
  assert.equal(x1.file, `specs/${ALPHA}/research/facts.md`)
  assert.equal(x1.kind, 'X')
  assert.match(s.intent!, /INTENT/)
  assert.match(s.nonGoals!, /NONGOAL/)
})

test('A1 the three D2 reference forms resolve; shortened spec ids and A- forms do not', () => {
  const set = [alpha(), beta(), main()]
  assert.equal(resolveRef(set, ALPHA, 'D2')?.id, 'D2')
  assert.equal(resolveRef(set, ALPHA, 'X1')?.file, `specs/${ALPHA}/research/facts.md`)
  assert.equal(resolveRef(set, ALPHA, `${BETA}:D1`)?.spec, BETA)
  assert.equal(resolveRef(set, ALPHA, 'main:D14')?.title, 'core는 프로젝트를 모른다')
  assert.equal(resolveRef(set, ALPHA, 'beta:D1'), null)
  assert.equal(resolveRef(set, ALPHA, '01-02-beta:D1'), null)
  assert.equal(resolveRef(set, ALPHA, 'A-1'), null)
  assert.equal(parseRef('A-1'), null)
  assert.deepEqual(parseRef(`${BETA}:D1`), { spec: BETA, id: 'D1' })
})

// --- 통과하는 fixture ---

test('A3 the fixed fixture passes with exit 0', () => {
  const r = checkAlpha(alphaText)
  assert.deepEqual(errorsOf(r), [])
  assert.equal(r.exitCode, 0)
  const b = checkSpec(beta(indexed(betaText, BETA)), { others: [alpha(), gamma()] })
  assert.deepEqual(errorsOf(b), [])
})

// --- A2: 문장에만 있는 관계 ---

test('A2 a body mention missing from the relation fields is an error until it is added to basis or depends', () => {
  const bad = alphaText.replace('D2 본문 BODYD2.', 'D2 본문 BODYD2. D6를 본다.')
  const r = checkAlpha(bad)
  assert.equal(r.exitCode, 1)
  assert.equal(r.errors.length, 1)
  assert.match(errorsOf(r)[0], /^specs\/2026-01-01-alpha\/spec\.md:\d+: D2: .*D6/)
  const fixed = bad.replace('- basis: D1\n\nD2 본문', '- basis: D1\n- depends: D6\n\nD2 본문')
  assert.deepEqual(errorsOf(checkAlpha(fixed)), [])
})

test('A2 mentions of another spec, a fact and an invariant follow the same rule', () => {
  for (const [ref, field] of [[`${BETA}:D2`, 'depends'], ['X1', 'basis'], ['I1', 'basis']] as const) {
    const bad = alphaText.replace('D2 본문 BODYD2.', `D2 본문 BODYD2. ${ref} 참고.`)
    const r = checkAlpha(bad)
    assert.equal(r.errors.length, 1, `${ref}: ${errorsOf(r).join('\n')}`)
    assert.ok(errorsOf(r)[0].includes(ref))
    const fixed = field === 'basis'
      ? bad.replace('- basis: D1\n\nD2 본문', `- basis: D1, ${ref}\n\nD2 본문`)
      : bad.replace('- basis: D1\n\nD2 본문', `- basis: D1\n- depends: ${ref}\n\nD2 본문`)
    assert.deepEqual(errorsOf(checkAlpha(fixed)), [], ref)
  }
})

test('A2 a question in by passes only when that question decides this block', () => {
  assert.deepEqual(errorsOf(checkAlpha(alphaText)), [])
  const bad = alphaText.replace('### D1. 첫 결정\n- by: 사람 (brief)', '### D1. 첫 결정\n- by: 사람 (gate, O1)')
  const r = checkAlpha(bad)
  assert.equal(r.errors.length, 1)
  assert.match(errorsOf(r)[0], /D1: .*O1/)
})

test('A2 supersedes field and status: superseded are unknown field and value errors', () => {
  const f = checkAlpha(alphaText.replace('- basis: D1\n\nD2 본문', '- basis: D1\n- supersedes: D6\n\nD2 본문'))
  assert.ok(errorsOf(f).some((l) => /D2: .*모르는 필드.*supersedes/.test(l)), errorsOf(f).join('\n'))
  const v = checkAlpha(alphaText.replace('- status: proposed', '- status: superseded'))
  assert.equal(v.errors.length, 1)
  assert.match(errorsOf(v)[0], /D2: .*모르는 값.*superseded/)
})

// --- A3: (4)(5)(6) ---

test('A3 each (4)(5)(6) violation is one error line', () => {
  const cases: [string, string, RegExp][] = [
    ['결정을 덮는 조건 없음', alphaText.replace('- covers: D3, D4, D5, D6', '- covers: D3, D4, D5'), /D6: 덮는 수용 조건이 없다/],
    ['불변 조건을 덮는 조건 없음', alphaText.replace('- covers: D1, D2, I1, F1', '- covers: D1, D2, F1'), /I1: 덮는 수용 조건이 없다/],
    ['covers 없는 조건', alphaText.replace('- covers: D3, D4, D5, D6', '- covers:').replace('- covers: D1, D2, I1, F1', '- covers: D1, D2, I1, F1, D3, D4, D5, D6'), /A2: 필수 필드가 없다: covers/],
    ['기대는 결정 없는 실패 행', alphaText.replace('### F1. 실패\n- basis: D1', '### F1. 실패\n- basis: X2'), /F1: 기대는 결정이 없다/],
    ['덮는 조건 없는 실패 행', alphaText.replace('- covers: D1, D2, I1, F1', '- covers: D1, D2, I1'), /F1: 덮는 수용 조건이 없다/],
    ['basis 없는 위험', alphaText.replace('### R1. 위험\n- basis: D2\n', '### R1. 위험\n'), /R1: 필수 필드가 없다: basis/],
    ['decides 없는 질문', alphaText.replace('### O1. 질문\n- decides: D3\n', '### O1. 질문\n').replace('- by: 사람 (gate, O1)', '- by: 사람 (gate)'), /O1: 필수 필드가 없다: decides/],
    ['필수 필드 누락', alphaText.replace('### D5. 순환 둘\n- by: 가정\n', '### D5. 순환 둘\n'), /D5: 필수 필드가 없다: by/],
    ['모르는 필드', alphaText.replace('### D5. 순환 둘\n- by: 가정\n', '### D5. 순환 둘\n- by: 가정\n- owner: 나\n'), /D5: 모르는 필드: owner/],
    ['순서 어긋남', alphaText.replace('### D5. 순환 둘\n- by: 가정\n- status: decided', '### D5. 순환 둘\n- status: decided\n- by: 가정'), /D5: 필드 순서가 어긋난다: by/],
    ['중복 ID', alphaText.replace('## 6. Failure', '### D6. 또 외딴 결정\n- by: 가정\n- status: decided\n\n## 6. Failure'), /D6: 중복 ID/],
    ['자리와 맞지 않는 종류', alphaText.replace('## 6. Failure and boundary behavior\n\n### F1.', '## 6. Failure and boundary behavior\n\n### D7. 자리 틀림\n- by: 가정\n- status: decided\n\n### F1.').replace('- covers: D3, D4, D5, D6', '- covers: D3, D4, D5, D6, D7'), /D7: 자리와 맞지 않는 종류/],
  ]
  for (const [name, text, re] of cases) {
    const r = checkAlpha(text)
    assert.equal(r.exitCode, 1, name)
    assert.equal(r.errors.length, 1, `${name}:\n${errorsOf(r).join('\n')}`)
    assert.match(errorsOf(r)[0], re, name)
  }
})

// --- A4: 끊긴 참조와 대체된 참조 ---

test('A4 missing block, spec and alias refs and a stray F word are errors', () => {
  for (const ref of ['D9', `2026-01-09-nope:D1`, 'main:D99', 'beta:D1', 'F7']) {
    const r = checkAlpha(alphaText.replace('D2 본문 BODYD2.', `D2 본문 BODYD2. ${ref} 참고.`))
    assert.equal(r.errors.length, 1, `${ref}: ${errorsOf(r).join('\n')}`)
    assert.match(errorsOf(r)[0], new RegExp(`D2: 풀리지 않는 참조: ${ref}`))
  }
  const prose = checkAlpha(alphaText.replace('문제 문장.', '문제 문장. D9를 본다.'))
  assert.equal(prose.errors.length, 1)
  assert.match(errorsOf(prose)[0], /spec\.md:\d+: D9: 풀리지 않는 참조/)
})

test('A4 a decision replaced by a second spec makes basis pointing to it an error without editing the first file', () => {
  const r = checkAlpha(alphaText, alphaFacts, { others: [beta(), gamma(), main(), delta()] })
  const lines = errorsOf(r)
  assert.ok(lines.some((l) => /: D2: 대체된 블록을 가리킨다: D1/.test(l)), lines.join('\n'))
  assert.ok(lines.some((l) => /: F1: 대체된 블록을 가리킨다: D1/.test(l)), lines.join('\n'))
  assert.equal(r.exitCode, 1)
  assert.deepEqual(errorsOf(checkAlpha(alphaText)), [])
  const d = checkSpec(delta(indexed(deltaText, DELTA)), { others: [alpha(), beta()] })
  assert.deepEqual(errorsOf(d), [])
})

// --- A5: 크기 경고 ---

function withD6Bytes(target: number): string {
  const head = '### D6. 외딴 결정\n- by: 사람 (brief), 가정 (줄 문법)\n- status: decided\n\n'
  const base = utf8Length(head)
  const korean = Math.floor((target - base) / 3)
  const body = '가'.repeat(korean) + 'a'.repeat(target - base - korean * 3)
  assert.equal(utf8Length(head + body), target)
  assert.ok((head + body).length < 2000)
  return alphaText.replace('### D6. 외딴 결정\n- by: 사람 (brief), 가정 (줄 문법)\n- status: decided\n\n외딴 본문 SECRET6.', head + body)
}

test('A5 a 2,001-byte Korean block warns, a 2,000-byte block does not, both exit 0', () => {
  const over = checkAlpha(withD6Bytes(2001))
  assert.equal(over.exitCode, 0)
  assert.deepEqual(over.warnings.map((w) => `${w.id}: ${w.reason}`), ['D6: 2001 bytes > 2000'])
  assert.ok(over.lines.some((l) => /spec\.md:\d+: D6: 2001 bytes > 2000$/.test(l)))
  const at = checkAlpha(withD6Bytes(2000))
  assert.deepEqual(at.warnings, [])
})

test('A5 a 40,001-byte research file warns with exit 0', () => {
  const big = alphaFacts + '\n' + 'b'.repeat(40001 - utf8Length(alphaFacts) - 2) + '\n'
  assert.equal(utf8Length(big), 40001)
  const r = checkSpec(alpha(indexed(alphaText, ALPHA, big), big), { others: [beta(), gamma()] })
  assert.equal(r.exitCode, 0)
  assert.deepEqual(r.warnings.filter((w) => w.id === 'file').map((w) => `${w.file}:${w.line}: ${w.id}: ${w.reason}`), [`specs/${ALPHA}/research/facts.md:1: file: 40001 bytes > 40000`])
})

// --- A6: 색인 ---

test('A6 renderIndex passes; a changed decision body is stale with re-check lines; an evidence change passes', () => {
  const fresh = indexed(alphaText)
  const others = [beta(), gamma()]
  assert.equal(checkSpec(alpha(fresh), { others }).exitCode, 0)

  const before = fresh.split('<!-- bake: index -->')[0]
  const after = fresh.split('<!-- bake: index end -->')[1]
  assert.equal(before, alphaText.split('<!-- bake: index -->')[0])
  assert.equal(after, alphaText.split('<!-- bake: index end -->')[1])

  const changed = checkSpec(alpha(fresh.replace('D1 본문 BODYD1.', 'D1 본문이 바뀌었다.')), { others })
  assert.equal(changed.exitCode, 1)
  const lines = errorsOf(changed)
  assert.ok(lines.some((l) => /: D1: 색인 오래됨/.test(l)), lines.join('\n'))
  for (const dep of ['D2', 'D3', 'F1', 'R1']) assert.ok(lines.some((l) => new RegExp(`: ${dep}: 다시 확인: D1`).test(l)), `${dep}\n${lines.join('\n')}`)
  assert.ok(lines.some((l) => new RegExp(`${BETA}/spec\\.md:\\d+: D2: 다시 확인: ${ALPHA}:D1`).test(l)), lines.join('\n'))
  assert.ok(!lines.some((l) => /: D6: /.test(l)))

  const ev = setEvidence(fresh, 'A1', 'test/x.spec.ts 통과')
  assert.ok(ev)
  assert.equal(checkSpec(alpha(ev), { others }).exitCode, 0)
})

test('A6 the index holds only this spec blocks with hashes; the task column appears only with a task template', () => {
  const s = alpha()
  const idx = renderIndex(s)
  for (const b of s.blocks) assert.ok(idx.includes(`| ${b.id} |`) && idx.includes(blockHash(b)), b.id)
  assert.ok(!idx.includes('베타'))
  assert.ok(!/\| tasks \|/.test(idx))
  const t = parseTask('specs/t/tasks/1-one.md', '# 1\n\n## id\n1\n\n## units\nD1, A1\n')
  const withTasks = renderIndex(s, [t])
  assert.match(withTasks, /\| tasks \|/)
  assert.match(withTasks, /\| D1 \|.*1-one\.md/)
  assert.equal(blockHash(s.blocks[0]).length, 8)
})

// --- A7: closure ---

test('A7 show closes over basis and depends across specs, cuts cycles, and keeps the D6 order', () => {
  const set = [alpha(), beta(), gamma()]
  const f = closure(set, ALPHA, ['D3'])
  assert.deepEqual(f.notFound, [])
  assert.deepEqual(f.global.map((b) => b.id), ['I1'])
  const closed = f.closure.map((b) => `${b.spec}:${b.id}`)
  for (const k of [`${ALPHA}:D2`, `${ALPHA}:D1`, `${ALPHA}:X2`, `${BETA}:D1`, `${ALPHA}:X1`]) assert.ok(closed.includes(k), k)
  assert.equal(closed.length, new Set(closed).size)
  assert.deepEqual(f.requested.map((b) => b.id), ['D3'])
  assert.deepEqual(f.covering.map((b) => `${b.spec}:${b.id}`).sort(), [`${ALPHA}:A1`, `${ALPHA}:A2`])

  const out = renderFragment(f)
  const order = ['INTENT', 'NONGOAL', 'GLOBALI', 'BODYD2', 'GLOBALX', 'BODYD3', 'BODYA2']
  let at = -1
  for (const mark of order) {
    const i = out.indexOf(mark)
    assert.ok(i > at, `${mark} out of order`)
    at = i
  }
  assert.ok(out.includes('BETAD1'))
  // spec D6 (2026-11-12 사람): show는 위 방향만 낸다. 가리키는 블록 목록은 impact의 일이다.
  assert.ok(!out.includes('referenced by') && !out.includes('O1.'), 'no referenced-by list')
  for (const outside of ['SECRET6', 'BODYD4', 'BODYD5', 'BODYF1', 'BODYR1', 'BODYO1', 'BETAD2']) assert.ok(!out.includes(outside), outside)
  for (const once of ['BODYD1', 'BODYD2', 'BETAD1', 'GLOBALX', 'BODYD3']) assert.equal(out.split(once).length, 2, once)
})

test('A7 a cycle is cut by visit marks and each block appears once', () => {
  const f = closure([alpha()], ALPHA, ['D4'])
  assert.deepEqual(f.closure.map((b) => b.id).filter((id) => id.startsWith('D')), ['D5'])
  const out = renderFragment(f)
  assert.equal(out.split('BODYD4').length, 2)
  assert.equal(out.split('BODYD5').length, 2)
})

test('F2 show lists unknown refs as not found and keeps the rest', () => {
  const f = closure([alpha()], ALPHA, ['D99', 'D1'])
  assert.deepEqual(f.notFound, ['D99'])
  const out = renderFragment(f)
  assert.match(out, /^D99: not found$/m)
  assert.ok(out.includes('BODYD1'))
})

// --- A8: impact ---

test('A8 dependents walks across three specs and lists covering conditions and task files per spec', () => {
  const tasks: Record<string, TaskFile[]> = {
    [GAMMA]: [
      parseTask(`specs/${GAMMA}/tasks/1-one.md`, '# 1\n\n## units\nD1, A1\n'),
      parseTask(`specs/${GAMMA}/tasks/2-two.md`, '# 2\n\n## units\nD2, A2\n'),
    ],
  }
  const imp = dependents([alpha(), beta(), gamma()], ALPHA, ['D1'], tasks)
  assert.deepEqual(imp.notFound, [])
  const by = Object.fromEntries(imp.specs.map((s) => [s.spec, s]))
  assert.deepEqual(by[ALPHA].blocks.map((b) => b.id).sort(), ['D2', 'D3', 'F1', 'R1'])
  assert.deepEqual(by[ALPHA].covering.map((b) => b.id).sort(), ['A1', 'A2'])
  assert.deepEqual(by[BETA].blocks.map((b) => b.id).sort(), ['D1', 'D2'])
  assert.deepEqual(by[GAMMA].blocks.map((b) => b.id), ['D1'])
  assert.deepEqual(by[GAMMA].covering.map((b) => b.id), ['A1'])
  assert.deepEqual(by[GAMMA].tasks, [`specs/${GAMMA}/tasks/1-one.md`])
  const out = renderImpact(imp)
  assert.ok(!out.includes('D6'))
  assert.ok(!out.includes('2-two.md'))
  assert.ok(!out.includes('감마 결정 둘'))

  const none = dependents([alpha()], ALPHA, ['D9'])
  assert.deepEqual(none.notFound, ['D9'])
  assert.match(renderImpact(none), /^D9: not found$/m)
})

// --- A11 (node 부분): task 규칙과 evidence ---

test('D4 (8) unresolved units, a condition in no task and a check path missing everywhere are each an error', () => {
  const ok = [
    parseTask(`specs/${ALPHA}/tasks/1-a.md`, '# 1\n\n## units\nD1, D2, I1, F1, A1\n\n## files\n- `lib/a.ts`\n- `test/x.spec.ts`\n\n## checks\n- `test/x.spec.ts`\n'),
    parseTask(`specs/${ALPHA}/tasks/2-b.md`, '# 2\n\n## units\nD3, A2 (일부)\n\n## files\n- `lib/b.ts`\n\n## checks\n- `test/x.spec.ts`\n- 수동: scratch에서 돌린다\n'),
  ]
  const exists = (p: string) => p === 'test/x.spec.ts'
  assert.deepEqual(errorsOf(checkAlpha(alphaText, alphaFacts, { tasks: ok, exists })), [])

  const units = [parseTask(ok[0].path, '# 1\n\n## units\nD1, D99, A1\n'), ok[1]]
  const u = checkAlpha(alphaText, alphaFacts, { tasks: units, exists })
  assert.deepEqual(errorsOf(u), [`specs/${ALPHA}/tasks/1-a.md:4: D99: 풀리지 않는 unit`])

  const missing = [ok[0], parseTask(ok[1].path, '# 2\n\n## units\nD3\n')]
  const m = checkAlpha(alphaText, alphaFacts, { tasks: missing, exists })
  assert.equal(m.errors.length, 1)
  assert.match(errorsOf(m)[0], /spec\.md:\d+: A2: 어느 task의 units에도 없다/)

  const checks = [ok[0], parseTask(ok[1].path, '# 2\n\n## units\nA2\n\n## files\n- `lib/b.ts`\n\n## checks\n- `node --test test/x.spec.ts`\n- `test/new.spec.ts`\n')]
  const c = checkAlpha(alphaText, alphaFacts, { tasks: checks, exists })
  assert.deepEqual(errorsOf(c), [
    `specs/${ALPHA}/tasks/2-b.md:10: node --test test/x.spec.ts: checks 경로가 저장소와 files에 없다`,
    `specs/${ALPHA}/tasks/2-b.md:11: test/new.spec.ts: checks 경로가 저장소와 files에 없다`,
  ])
  const inFiles = [ok[0], parseTask(ok[1].path, '# 2\n\n## units\nA2\n\n## files\n- `test/new.spec.ts`\n\n## checks\n- `test/new.spec.ts`\n')]
  assert.deepEqual(errorsOf(checkAlpha(alphaText, alphaFacts, { tasks: inFiles, exists })), [])
})

test('setEvidence changes only the evidence line of that condition', () => {
  const text = alphaText.replace(/\n/g, '\r\n')
  const out = setEvidence(text, 'A2', 'ok\nnext')
  assert.ok(out)
  const a = text.split('\r\n')
  const b = out.split('\r\n')
  assert.equal(a.length, b.length)
  const diff = a.map((l, i) => [l, b[i]]).filter(([x, y]) => x !== y)
  assert.deepEqual(diff, [['- evidence:', '- evidence: ok next']])
  assert.equal(setEvidence(alphaText, 'A9', 'x'), null)
  assert.equal(setEvidence(alphaText, 'D1', 'x'), null)
})

// --- A12: 절 형식과 옛 task 파일 ---

test('A12 a file without index markers is format: sections with exit 0; table rows and ### headings resolve main: refs', () => {
  const m = main()
  assert.equal(m.format, 'sections')
  const r = checkSpec(m, {})
  assert.deepEqual(r.lines, ['format: sections'])
  assert.equal(r.exitCode, 0)
  const set = [alpha(), m]
  assert.equal(resolveRef(set, ALPHA, 'main:D14')?.text, '| D14 | core는 프로젝트를 모른다 | 본문 |')
  assert.equal(resolveRef(set, ALPHA, 'main:D51')?.title, '절 형식')
  assert.match(resolveRef(set, ALPHA, 'main:D60')!.text, /^### D60\. 제목으로 된 결정\n\n본문\.$/)
  const f = closure(set, ALPHA, ['main:D14'])
  assert.deepEqual(f.requested.map((b) => b.id), ['D14'])
  assert.deepEqual(f.closure.filter((b) => b.spec === 'main'), [])
})

test('A12 existing docs/specs spec files without markers are format: sections with exit 0', () => {
  const dir = path.join(ROOT, 'docs', 'specs')
  let seen = 0
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name, 'spec.md')
    if (!fs.existsSync(file)) continue
    const text = fs.readFileSync(file, 'utf8')
    if (text.includes('<!-- bake: index -->')) continue
    const r = checkSpec(parseSpec(name, { path: file, text }), {})
    assert.deepEqual(r.lines, ['format: sections'], name)
    assert.equal(r.exitCode, 0)
    seen++
  }
  assert.ok(seen >= 3)
})

test('A12 task files without goal or with acceptance are read without error', () => {
  const old = parseTask('t/1-old.md', '# 1. old\n\n## id\n\n1\n\n## title\n\n옛 task\n\n## files\n\n- lib/a.ts\n\n## blockers\n\n없음\n\n## acceptance\n\n- A-1 (A111)\n\n## checks\n\n- `node --test test/a.spec.ts`\n\n## done-when\n\n- [ ] 끝\n')
  assert.equal(old.goal, null)
  assert.equal(old.units, null)
  assert.deepEqual(old.acceptance?.map((i) => i.text), ['A-1 (A111)'])
  assert.deepEqual(old.files.map((i) => i.path), ['lib/a.ts'])
  assert.equal(old.id, '1')
  assert.equal(old.title, '옛 task')
  const real = path.join(ROOT, 'docs/specs/2026-11-11-multi-spec-progress/tasks/1-taskrecord-task-files.md')
  const t = parseTask(real, fs.readFileSync(real, 'utf8'))
  assert.ok(t.acceptance && t.acceptance.length > 0)
  assert.equal(checkSpec(main(), { tasks: [old, t] }).exitCode, 0)
})

test('lib/specblocks.ts imports no node built-in module', () => {
  const src = fs.readFileSync(path.join(ROOT, 'lib', 'specblocks.ts'), 'utf8')
  assert.ok(!/from ['"]node:/.test(src))
  assert.ok(!/require\(/.test(src))
})

// --- bake spec 명령(task 4): 순수 함수를 부르고, 배치로 찾은 파일을 읽고 쓴다 ---

function specWorld(layout: Record<string, unknown> = { spec: 'specs/{id}/spec.md', named: { main: 'docs/SPEC.md' } }) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-speccmd-')))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo, { recursive: true })
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('remote', 'add', 'origin', 'https://github.com/me/tool.git')
  fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
  fs.writeFileSync(path.join(home, 'adapters', 'tool.json'), JSON.stringify({ project: 'tool', match: { remote: 'github.com/me/tool' }, status: 'approved', stage_map: [], graph: { nodes: [], routes: [] }, layout }))
  const write = (rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true })
    fs.writeFileSync(path.join(repo, rel), text)
  }
  const read = (rel: string) => fs.readFileSync(path.join(repo, rel), 'utf8')
  const bake = (...args: string[]) => {
    const env: Record<string, string | undefined> = { ...process.env, HOME: dir, BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_NO_LAUNCHCTL: '1' }
    delete env.BAKE_ADAPTERS_DIR
    delete env.BAKE_HEADLESS
    return spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: repo, encoding: 'utf8', env: env as NodeJS.ProcessEnv })
  }
  return { home, repo, write, read, bake }
}

const alphaFile = `specs/${ALPHA}/spec.md`

// 폴더 배치에는 task 틀이 있으므로 색인은 task 칸을 가진다(빈 task 목록).
function fixtureWorld() {
  const w = specWorld()
  w.write(alphaFile, indexed(alphaText, ALPHA, alphaFacts, []))
  w.write(`specs/${ALPHA}/research/facts.md`, alphaFacts)
  w.write(`specs/${BETA}/spec.md`, betaText)
  w.write(`specs/${GAMMA}/spec.md`, gammaText)
  w.write('docs/SPEC.md', mainText)
  return w
}

test('bake spec check prints checkSpec lines as <file>:<line>: <ID>: <reason> and exits 1 on errors', () => {
  const w = fixtureWorld()
  const ok = w.bake('spec', 'check', ALPHA)
  assert.equal(ok.status, 0, ok.stdout + ok.stderr)
  assert.equal(ok.stdout, '')
  // A body mention missing from the relation fields.
  w.write(alphaFile, indexed(alphaText.replace('D1 본문 BODYD1.', 'D1 본문 BODYD1, D6 참조.'), ALPHA, alphaFacts, []))
  const r = w.bake('spec', 'check', ALPHA)
  assert.equal(r.status, 1)
  const lines = r.stdout.trim().split('\n')
  assert.ok(lines.length >= 1)
  for (const l of lines) assert.match(l, /^[^:]+:\d+: [A-Za-z0-9.-]+: .+$/)
  assert.ok(lines.some((l) => /^specs\/2026-01-01-alpha\/spec\.md:\d+: D1: 관계 필드에 없는 참조: D6$/.test(l)), r.stdout)
})

test('bake spec index writes only between the markers; a changed body is stale until index runs again', () => {
  const w = fixtureWorld()
  const changed = w.read(alphaFile).replace('D2 본문 BODYD2.', 'D2 본문 바뀜.')
  w.write(alphaFile, changed)
  const stale = w.bake('spec', 'check', ALPHA)
  assert.equal(stale.status, 1)
  assert.match(stale.stdout, /: D2: 색인 오래됨: 본문이 바뀌었다/)
  assert.match(stale.stdout, /: D3: 다시 확인: D2에 기댄다/)
  const ix = w.bake('spec', 'index', ALPHA)
  assert.equal(ix.status, 0, ix.stderr)
  const after = w.read(alphaFile)
  assert.equal(after, indexed(changed, ALPHA, alphaFacts, []))
  const strip = (t: string) => t.replace(/<!-- bake: index -->[\s\S]*<!-- bake: index end -->/, '')
  assert.equal(strip(after), strip(changed))
  assert.equal(w.bake('spec', 'check', ALPHA).status, 0)
})

test('bake spec show prints the closed fragment with area: global blocks; F2 not found exits 1 and keeps the rest', () => {
  const w = fixtureWorld()
  const set = [
    parseSpec(ALPHA, { path: alphaFile, text: w.read(alphaFile) }, [{ path: `specs/${ALPHA}/research/facts.md`, text: alphaFacts }]),
    beta(), gamma(), main(),
  ]
  const r = w.bake('spec', 'show', ALPHA, 'D3', 'D99')
  assert.equal(r.status, 1)
  assert.equal(r.stdout, renderFragment(closure(set, ALPHA, ['D3', 'D99'])))
  assert.match(r.stdout, /^D99: not found$/m)
  for (const s of ['GLOBALI', 'GLOBALX', 'BODYD3', 'BETAD1', 'INTENT']) assert.ok(r.stdout.includes(s), s)
  assert.ok(!r.stdout.includes('SECRET6'))
  const ok = w.bake('spec', 'show', ALPHA, 'D1')
  assert.equal(ok.status, 0, ok.stderr)
  assert.ok(ok.stdout.includes('GLOBALI'), 'the global invariant is in every fragment')
})

test('bake spec impact lists relying blocks, covering conditions and task files per spec; F2 not found exits 1', () => {
  const w = fixtureWorld()
  w.write(`specs/${GAMMA}/tasks/1-one.md`, '# 1\n\n## units\nD1, A1\n')
  w.write(`specs/${GAMMA}/tasks/2-two.md`, '# 2\n\n## units\nD2, A2\n')
  const r = w.bake('spec', 'impact', `${ALPHA}:D1`, 'nope:D1')
  assert.equal(r.status, 1)
  assert.match(r.stdout, /^nope:D1: not found$/m)
  assert.match(r.stdout, new RegExp(`^## ${BETA}$`, 'm'))
  assert.ok(r.stdout.includes(`- task specs/${GAMMA}/tasks/1-one.md`), r.stdout)
  assert.ok(!r.stdout.includes('2-two.md'))
  // A spec id first lets bare IDs resolve in that spec.
  const bare = w.bake('spec', 'impact', ALPHA, 'D1')
  assert.equal(bare.status, 0, bare.stdout + bare.stderr)
  assert.equal(bare.stdout, r.stdout.replace(/^nope:D1: not found\n\n/, ''))
})

test('bake spec evidence changes only the evidence line of that condition', () => {
  const w = fixtureWorld()
  const before = w.read(alphaFile)
  const r = w.bake('spec', 'evidence', ALPHA, 'A2', 'test/x.spec.ts:', 'passes')
  assert.equal(r.status, 0, r.stderr)
  const after = w.read(alphaFile)
  const a = before.split('\n')
  const b = after.split('\n')
  assert.equal(a.length, b.length)
  assert.deepEqual(a.map((l, i) => [l, b[i]]).filter(([x, y]) => x !== y), [['- evidence:', '- evidence: test/x.spec.ts: passes']])
  // The evidence line is outside the hash: the index stays fresh.
  assert.equal(w.bake('spec', 'check', ALPHA).status, 0)
  const bad = w.bake('spec', 'evidence', ALPHA, 'A9', 'x')
  assert.equal(bad.status, 1)
  assert.equal(w.read(alphaFile), after)
  assert.equal(w.bake('spec', 'evidence', ALPHA, 'A2').status, 1)
})

test('F4 a section-format spec: check prints format: sections with exit 0; show prints a heading or a table row', () => {
  const w = fixtureWorld()
  const OLD = '2026-01-05-old'
  w.write(`specs/${OLD}/spec.md`, '# old\n\n## 5. Decisions\n\n### D1. 옛 결정\n\n옛 본문 OLDD1.\n\n#### 4수준\n\n아래 OLDSUB.\n\n### D2. 다음\n\n다음 본문 OLDD2.\n\n| D3 | 표 결정 | 표 본문 |\n| D4 | 다른 행 | 행 본문 |\n')
  const c = w.bake('spec', 'check', OLD)
  assert.equal(c.status, 0)
  assert.equal(c.stdout, 'format: sections\n')
  const s = w.bake('spec', 'show', OLD, 'D1', 'D3')
  assert.equal(s.status, 0, s.stderr)
  for (const x of ['OLDD1', 'OLDSUB', '| D3 | 표 결정 | 표 본문 |']) assert.ok(s.stdout.includes(x), x)
  for (const x of ['OLDD2', 'D4 |']) assert.ok(!s.stdout.includes(x), x)
})

test('D4 (8) via the command: unresolved units, a condition in no task and a missing checks path are each an error', () => {
  const w = fixtureWorld()
  w.write(`specs/${ALPHA}/tasks/1-a.md`, '# 1\n\n## units\nD1, D99, A1\n\n## files\n- `lib/a.ts`\n\n## checks\n- `test/missing.spec.ts`\n')
  assert.equal(w.bake('spec', 'index', ALPHA).status, 0)
  const r = w.bake('spec', 'check', ALPHA)
  assert.equal(r.status, 1)
  assert.match(r.stdout, new RegExp(`^specs/${ALPHA}/tasks/1-a\\.md:4: D99: 풀리지 않는 unit$`, 'm'))
  assert.match(r.stdout, new RegExp(`^specs/${ALPHA}/spec\\.md:\\d+: A2: 어느 task의 units에도 없다$`, 'm'))
  assert.match(r.stdout, new RegExp(`^specs/${ALPHA}/tasks/1-a\\.md:10: test/missing\\.spec\\.ts: checks 경로가 저장소와 files에 없다$`, 'm'))
  // A checks path present in the repository passes.
  w.write('test/missing.spec.ts', '')
  assert.doesNotMatch(w.bake('spec', 'check', ALPHA).stdout, /checks 경로/)
})

// D1/D7 (2026-11-12, found by a real specifier run): a layout without a research template has no research
// file, so X fact blocks may also sit in §1 Problem. Anywhere else in the spec file they are misplaced.
test('X blocks are allowed in §1 Problem and in research files, nowhere else in the spec file', () => {
  const inProblem = alphaText.replace('문제 문장. 사실은 X1, X2에 있다.', '문제 문장. 사실은 X1, X2, X9에 있다.\n\n### X9. 문제 절 사실\n- source: todo.ts:1\n\n본문.')
  const ok = checkSpec(alpha(inProblem), { others: [beta(), gamma()] })
  assert.ok(!ok.errors.some((i) => i.id === 'X9' && /자리와 맞지 않는 종류/.test(i.reason)), ok.errors.map(formatIssue).join('\n'))
  const inDesign = alphaText.replace('## 4. Design\n', '## 4. Design\n\n### X9. 설계 절 사실\n- source: todo.ts:1\n\n본문.\n')
  const bad = checkSpec(alpha(inDesign), { others: [beta(), gamma()] })
  assert.ok(bad.errors.some((i) => i.id === 'X9' && /자리와 맞지 않는 종류/.test(i.reason)), bad.errors.map(formatIssue).join('\n'))
})

// D4 (2026-11-12): the file-size warning measures what a person writes. The generated index between the markers
// grows with the number of blocks and lets readers skip the body, so it is not counted.
test('A5 the file-size warning counts bytes outside the index markers', () => {
  const fresh = indexed(alphaText)
  const idx = fresh.slice(fresh.indexOf(INDEX_START), fresh.indexOf(INDEX_END) + INDEX_END.length)
  const outside = utf8Length(fresh) - utf8Length(idx)
  const big = fresh.replace('문제 문장.', '문제 문장. ' + 'b'.repeat(40001 - outside - 1))
  const r = checkSpec(alpha(big), { others: [beta(), gamma()] })
  assert.deepEqual(r.warnings.map((w) => `${w.id}: ${w.reason}`), ['file: 40001 bytes outside the index > 40000'])
  const under = fresh.replace('문제 문장.', '문제 문장. ' + 'b'.repeat(40000 - outside - 1))
  assert.ok(utf8Length(under) > 40000, 'the whole file is over the limit')
  assert.deepEqual(checkSpec(alpha(under), { others: [beta(), gamma()] }).warnings, [])
})

// Review note 4 (2026-11-12): an evidence value stays one inert line: no HTML comment opener that would hide the
// rest of the spec when rendered, no line break that would add lines to the block.
test('D8 setEvidence writes the value as one line with no HTML comment opener', () => {
  const text = indexed(alphaText)
  const a = alpha(text).blocks.find((b) => b.kind === 'A')!
  const out = setEvidence(text, a.id, 'ok <!-- hidden\nsecond line -->')!
  const line = out.split('\n').find((l) => l.startsWith('- evidence:') && l.includes('ok'))!
  assert.equal(line, '- evidence: ok &lt;!-- hidden second line --&gt;')
  assert.equal(out.split('\n').length, text.split('\n').length)
})

// --- D136: 미니맵(M 블록)과 시험이 정한 결정 ---

const MAP = '### M1. 주문은 환불 요청을 가진다\n- from: 주문\n- rel: hasRefund\n- to: 환불 요청\n- at: lib/order.ts#Order, lib/refund.ts:10-30@abc1234\n\n지도 본문.\n'
const withMap = (m = MAP) => alphaText.replace('불변 본문 GLOBALI.\n', `불변 본문 GLOBALI.\n\n${m}`)

test('D136 an M block in Design with from, rel, to and code places passes and is read as kind M', () => {
  const r = checkAlpha(withMap())
  assert.deepEqual(errorsOf(r), [])
  const m = alpha(withMap()).blocks.find((b) => b.id === 'M1')
  assert.equal(m?.kind, 'M')
  assert.equal(m?.section, 4)
})

test('D141 an M block may carry by after at, and by out of place is an order error', () => {
  const withBy = MAP.replace(/(- at: .*\n)/, '$1- by: 사람 (interview 답1: 3번은 결제의 다른 표기)\n')
  assert.deepEqual(errorsOf(checkAlpha(withMap(withBy))), [])
  const early = MAP.replace('- to: 환불 요청\n', '- to: 환불 요청\n- by: 가정\n')
  const r = checkAlpha(withMap(early))
  assert.equal(r.errors.length, 1, errorsOf(r).join('\n'))
  assert.match(errorsOf(r)[0], /M1: 필드 순서가 어긋난다: at/)
  const bad = checkAlpha(withMap(MAP.replace(/(- at: .*\n)/, '$1- by: 누군가\n')))
  assert.equal(bad.errors.length, 1, errorsOf(bad).join('\n'))
  assert.match(errorsOf(bad)[0], /M1: 모르는 값: by: 누군가/)
})

test('D136 each M block violation is one error line', () => {
  const cases: [string, string, RegExp][] = [
    ['자리', alphaText.replace('D1 본문 BODYD1.\n', `D1 본문 BODYD1.\n\n${MAP}`), /M1: 자리와 맞지 않는 종류: M는 §4/],
    ['rel 없음', withMap(MAP.replace('- rel: hasRefund\n', '')), /M1: 필수 필드가 없다: rel/],
    ['rel 꼴', withMap(MAP.replace('hasRefund', 'has refund')), /M1: 모르는 값: rel: has refund/],
    ['from이 경로', withMap(MAP.replace('- from: 주문', '- from: lib/order.ts')), /M1: 개념 이름이 아니다: from: lib\/order\.ts/],
    ['to가 파일', withMap(MAP.replace('- to: 환불 요청', '- to: refund.ts')), /M1: 개념 이름이 아니다: to: refund\.ts/],
    ['at 꼴', withMap(MAP.replace(/- at: .*/, '- at: 코드 어딘가')), /M1: 모르는 값: at: 코드 어딘가/],
  ]
  for (const [name, text, re] of cases) {
    const r = checkAlpha(text)
    assert.equal(r.errors.length, 1, `${name}:\n${errorsOf(r).join('\n')}`)
    assert.match(errorsOf(r)[0], re, name)
  }
})

test('D136 A163: concept names with dots or slashes pass; file paths and code file names do not', () => {
  for (const name of ['Node.js', 'CI/CD', '입력/출력', 'API v1.2']) {
    assert.deepEqual(errorsOf(checkAlpha(withMap(MAP.replace('- from: 주문', `- from: ${name}`)))), [], name)
  }
  for (const file of ['lib/order.ts', 'order.ts', 'lib/order/']) {
    const r = checkAlpha(withMap(MAP.replace('- to: 환불 요청', `- to: ${file}`)))
    assert.equal(r.errors.length, 1, file)
    assert.match(errorsOf(r)[0], /개념 이름이 아니다/, file)
  }
})

test('D136 A163: build files without an extension are code places; prose ending in a dot is not', () => {
  assert.deepEqual(errorsOf(checkAlpha(withMap(MAP.replace(/- at: .*/, '- at: Makefile, Dockerfile, tools/BUILD')))), [])
  const r = checkAlpha(withMap(MAP.replace(/- at: .*/, '- at: e.g.')))
  assert.equal(r.errors.length, 1, errorsOf(r).join('\n'))
  assert.match(errorsOf(r)[0], /모르는 값: at: e\.g\./)
})

test('D138 A163: check is test file paths, then optionally 수동: <할 일>; a shell command is an error', () => {
  const first = alphaText.indexOf('- check: test/x.spec.ts')
  assert.ok(first >= 0)
  const withCheck = (v: string) => alphaText.slice(0, first) + `- check: ${v}` + alphaText.slice(first + '- check: test/x.spec.ts'.length)
  for (const ok of ['test/a.spec.ts, mod/tests/b.test.ts', '수동: 그림 네 장을 직접 본다', 'test/a.spec.ts, 수동: diff에서 화면 코드를 본다']) {
    assert.deepEqual(errorsOf(checkAlpha(withCheck(ok))), [], ok)
  }
  for (const bad of ['node --test test/a.spec.ts', 'claude plugin test (mod/tests/a.test.ts)']) {
    const r = checkAlpha(withCheck(bad))
    assert.equal(r.errors.length, 1, bad)
    assert.match(errorsOf(r)[0], /check는 테스트 파일 경로나 수동: <할 일>이다/, bad)
  }
})

test('D136 text on the at line is a code place, not a block reference', () => {
  assert.deepEqual(errorsOf(checkAlpha(withMap(MAP.replace(/- at: .*/, '- at: src/D9.ts, src/X3.ts#F7')))), [])
})

test('D136 by: 시험 (X1) needs that fact in basis and must name a fact', () => {
  const tried = alphaText.replace('### D2. 둘째 결정\n- by: 가정\n- status: proposed\n- basis: D1', '### D2. 둘째 결정\n- by: 시험 (X1)\n- status: decided\n- basis: D1, X1')
  assert.deepEqual(errorsOf(checkAlpha(tried)), [])
  const noBasis = checkAlpha(tried.replace('- basis: D1, X1', '- basis: D1'))
  assert.equal(noBasis.errors.length, 1, errorsOf(noBasis).join('\n'))
  assert.match(errorsOf(noBasis)[0], /D2: .*X1/)
  const notFact = checkAlpha(tried.replace('- by: 시험 (X1)', '- by: 시험 (D1)').replace('- basis: D1, X1', '- basis: D1'))
  assert.equal(notFact.errors.length, 1, errorsOf(notFact).join('\n'))
  assert.match(errorsOf(notFact)[0], /D2: 시험의 근거가 X 블록이 아니다: D1/)
})

test('D142: a files or checks line that starts with a bare path keeps that path when a later note has backticks', () => {
  const t = parseTask('t/1-a.md', [
    '# 1', '', '## files',
    '- src/lib.rs (one-line `pub mod` only)',
    '- .vg/ (config, `at` fixed)',
    '- `src/a.ts` (new)',
    '- 새 파일 `src/b.ts`',
    '- src/c.ts',
    '', '## checks',
    '- test/a.spec.ts (`npm test`로 돈다)',
    '- `node --test test/b.spec.ts`',
  ].join('\n'))
  assert.deepEqual(t.files.map((f) => f.path), ['src/lib.rs', '.vg/', 'src/a.ts', 'src/b.ts', 'src/c.ts'])
  assert.deepEqual(t.checks.map((c) => c.path), ['test/a.spec.ts', 'node --test test/b.spec.ts'])
})
