// D58–D64: how /bake uses subagents. The rules live in prompts (skill and agent definitions), so these
// tests check that each prompt carries its rule and that SPEC records the decisions.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8')

/** Text from the first line that starts with `from` up to the next line that starts with `to`. */
function slice(text: string, from: string, to: string): string {
  const i = text.indexOf(`\n${from}`)
  assert.ok(i >= 0, `${from} not found`)
  const j = text.indexOf(`\n${to}`, i + from.length + 1)
  return text.slice(i, j < 0 ? text.length : j)
}

/** The YAML frontmatter between the first two `---` lines. */
function frontmatter(text: string): string {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/)
  assert.ok(m, 'frontmatter not found')
  return m[1]
}

const skill = () => read('skills/bake/SKILL.md')
const designFirst = () => slice(skill(), '### design-first', '### ')

test('A101 (D58): accept checks the wave write scope, and the tasker keeps shared files out of one wave', () => {
  const accept = slice(skill(), '1. `bake stage accept`', '2. `bake stage verify`')
  assert.match(accept, /git status --porcelain/, 'accept lists changed and untracked files')
  assert.match(accept, /`files`/, 'accept compares them with the task files')
  assert.match(accept, /every task finished so far/, 'earlier uncommitted waves are in scope')
  assert.match(accept, /spec folder/, 'the spec folder is in scope')
  const tasker = read('agents/bake-tasker.md')
  for (const part of ['test helper', 'fixture', 'package manifest', 'lockfile']) {
    assert.ok(tasker.includes(part), `tasker misses "${part}"`)
  }
  assert.match(read('agents/bake-implementer.md'), /outside your write scope fails/, 'implementer reports a failure it does not own')
})

test('A102 (D59): one-task waves and the direct route are implemented in the main session', () => {
  const direct = slice(skill(), '### direct', '### ')
  assert.doesNotMatch(direct, /context is already large/)
  assert.match(direct, /run the TDD loop yourself/)
  const step6 = slice(designFirst(), '6. `bake stage implement`', '7. ')
  assert.match(step6, /A wave with one task: implement it yourself/)
  assert.match(step6, /two or more tasks/)
})

test('A103 (D60): reviewer findings are 막음 or 참고, and only 막음 sets Changes required', () => {
  const reviewer = read('agents/bake-reviewer.md')
  assert.match(reviewer, /`막음`/)
  assert.match(reviewer, /`참고`/)
  assert.match(reviewer, /`참고` never makes the verdict `Changes required`/)
  const review = slice(skill(), '4. `bake stage review`', '5. `bake stage handoff`')
  assert.match(review, /Fix the `막음` findings/)
})

test('A104 (D61): the tasker runs on sonnet, the reviewer keeps its cache for an hour, the rest inherit', () => {
  assert.match(frontmatter(read('agents/bake-tasker.md')), /^model: sonnet$/m)
  const reviewer = frontmatter(read('agents/bake-reviewer.md'))
  assert.match(reviewer, /^experimental:\n {2}cacheTtl: 1h$/m)
  for (const f of ['agents/bake-implementer.md', 'agents/bake-specifier.md', 'agents/bake-reviewer.md']) {
    assert.doesNotMatch(frontmatter(read(f)), /^model:/m, `${f} sets a model`)
  }
})

test('A105 (D62): implementer waves and research agents run at most three at once', () => {
  assert.match(slice(designFirst(), '6. `bake stage implement`', '7. '), /at most three at once/)
  assert.match(slice(skill(), '### research-first', '## 4.'), /at most three at once/)
})

test('A106 (D63): the approved breakdown is saved, and a missing tasker or reviewer is replaced', () => {
  const step4 = slice(designFirst(), '4. `bake stage slice`', '5. ')
  assert.match(step4, /breakdown\.md/)
  assert.match(step4, /dispatch a new `bake-tasker`/)
  assert.match(read('agents/bake-tasker.md'), /approved breakdown file/)
  assert.match(slice(skill(), '4. `bake stage review`', '5. `bake stage handoff`'), /dispatch a new `bake-reviewer`/)
  assert.match(slice(skill(), '## Hand over to another session', '## 6.'), /breakdown\.md/)
  assert.ok(read('docs/SPEC.md').includes('| `specs/<spec-id>/breakdown.md` |'), 'SPEC §4.4.1 has the breakdown row')
})

test('A107 (D64): SPEC §9 records that the reviewer can write through Bash', () => {
  const s9 = slice(read('docs/SPEC.md'), '## 9.', '## 10.')
  assert.match(s9, /`bake-reviewer`.*Bash/)
})

test('A108: SPEC §5 has D58–D64', () => {
  const lines = read('docs/SPEC.md').split('\n')
  for (let n = 58; n <= 64; n++) assert.ok(lines.some((l) => l.startsWith(`| D${n} |`)), `D${n} missing`)
})
