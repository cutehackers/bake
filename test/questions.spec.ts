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

test('D131: /bake offers spike-first and tries the design on a throwaway branch before any spec', () => {
  const skill = read('skills/bake/SKILL.md')
  assert.match(skill, /- \*\*spike-first\*\*:/)
  const spike = skill.slice(skill.indexOf('### spike-first'), skill.indexOf('### design-first'))
  for (const part of ['bake/spike-<slug>', 'Never merge', 'spike.md', 'path:line-range@<spike sha>', 'always ask the plan gate', 'bake route design-first', 'No spec']) {
    assert.ok(spike.includes(part), `spike-first misses "${part}"`)
  }
})

test('D130, D132: /bake asks one decision per question, reads the lint lines, and puts past answers in the brief', () => {
  const skill = read('skills/bake/SKILL.md')
  assert.match(skill, /Never ask to approve several decisions "all as recommended"/)
  assert.match(skill, /`lint:` lines/)
  assert.match(skill, /`bake gates history`/)
  assert.match(skill, /`지난 답` section/)
})

test('D132: the specifier checks before it asks, notes what it checked, and follows past answers', () => {
  const check = section(read('agents/bake-specifier.md'), 'Check before you ask')
  for (const part of ['not a question', '`X` block', 'class="checked"', '지난 답', 'One `O` block per decision']) {
    assert.ok(check.includes(part), `specifier misses "${part}"`)
  }
})

test('D135: SPEC §4.10 lists each mechanism with the weakness it covers and the signal to remove it', () => {
  const spec = read('docs/SPEC.md')
  const ledger = spec.slice(spec.indexOf('### 4.10 Mechanism ledger'), spec.indexOf('## 5. Decisions'))
  assert.match(ledger, /\| 장치 \| 메우는 약점 \| 뺄 때 볼 신호 \|/)
  for (const d of ['D59', 'D120', 'D125', 'D130', 'D131', 'D132', 'D133', 'D134']) assert.ok(ledger.includes(d), `ledger misses ${d}`)
  assert.ok(spec.split('\n').some((l) => l.startsWith('| D135 |')))
})
