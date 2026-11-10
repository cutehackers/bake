// skill-delegation spec A-1: /bake hands the request to the project skill that bake doctor names (D65, D66, D72).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const skill = fs.readFileSync(path.join(ROOT, 'skills', 'bake', 'SKILL.md'), 'utf8')

function section(heading: string): string {
  const start = skill.indexOf(`\n${heading}\n`)
  assert.ok(start >= 0, `${heading} missing`)
  const rest = skill.slice(start + heading.length + 2)
  const end = rest.search(/^## /m)
  return end < 0 ? rest : rest.slice(0, end)
}

test('SKILL.md: section 0 Delegate comes before section 1 Intake', () => {
  const zero = skill.indexOf('\n## 0. Delegate\n')
  const one = skill.indexOf('\n## 1. Intake\n')
  assert.ok(zero >= 0 && one >= 0 && zero < one)
})

test('SKILL.md: one sentence in section 0 runs bake doctor, calls Skill with args, and stops', () => {
  const sentences = section('## 0. Delegate').replace(/\s+/g, ' ').split(/(?<=\.)\s+(?=[A-Z`])/)
  const hit = sentences.find((s) => s.includes('`bake doctor`') && s.includes('`Skill`') && s.includes('`args`') && /\bstop\b/.test(s))
  assert.ok(hit, 'no sentence names bake doctor, Skill, args and stop together')
})

test('SKILL.md: section 0 is skipped in an unattended run and stops on a Skill error (D72)', () => {
  const zero = section('## 0. Delegate').replace(/\s+/g, ' ')
  assert.match(zero, /unattended/)
  assert.match(zero, /skip/i)
  assert.match(zero, /error[^.]*report[^.]*stop|report[^.]*stop[^.]*error/i)
})

test('SKILL.md: project rules override only bake defaults, delegation is section 0', () => {
  const intro = skill.slice(0, skill.indexOf('\n## '))
  assert.match(intro, /CLAUDE\.md, AGENTS\.md/)
  assert.match(intro, /default/)
  assert.match(intro, /section 0/)
  assert.doesNotMatch(intro, /override anything here/)
})

test('SKILL.md: section 0 names no project or team skill', () => {
  const zero = section('## 0. Delegate')
  // The skill name comes only from bake doctor's output, never from this file.
  const commands = [...zero.matchAll(/(?:^|[\s`(])\/([a-z][\w-]*)/g)].map((m) => m[1])
  assert.deepEqual(commands.filter((c) => c !== 'bake'), [])
  assert.doesNotMatch(zero, /\bship\b/)
})
