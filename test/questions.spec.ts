// D56: a gate question must be answerable from the question window alone. The /bake skill tells the
// model how to write one, and the specifier writes each open decision with the same parts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8')

/** Text from the `## <name>` heading up to the next `## ` heading. */
function section(text: string, name: string): string {
  const i = text.indexOf(`\n## ${name}\n`)
  assert.ok(i >= 0, `## ${name} not found`)
  const j = text.indexOf('\n## ', i + 1)
  return text.slice(i, j < 0 ? text.length : j)
}

test('A88: /bake Gates tells how to write a self-contained question', () => {
  const gates = section(read('skills/bake/SKILL.md'), 'Gates')
  for (const part of ['what it decides', 'background', 'what the answer changes']) {
    assert.ok(gates.includes(part), `Gates misses "${part}"`)
  }
  assert.match(gates, /in parentheses on first use/, 'names from the conversation or spec are explained on first use')
  assert.match(gates, /not in the conversation text before/, 'background stays out of the text before the question')
})

test('A89: the specifier and SPEC §4.4.2 ask each open decision for background and what the answer changes', () => {
  const item = read('agents/bake-specifier.md').split('\n').find((l) => l.startsWith('9. Open decisions'))
  assert.ok(item, '9. Open decisions not found')
  for (const part of ['background', 'what the answer changes']) assert.ok(item.includes(part), `specifier misses "${part}"`)
  const row = read('docs/SPEC.md').split('\n').find((l) => l.startsWith('| Open decisions |'))
  assert.ok(row, 'SPEC Open decisions row not found')
  for (const part of ['배경', '답이 바꾸는 것', 'D56']) assert.ok(row.includes(part), `SPEC row misses "${part}"`)
})

test('A90: SPEC §5 has D56', () => {
  assert.ok(read('docs/SPEC.md').split('\n').some((l) => l.startsWith('| D56 |')))
})
