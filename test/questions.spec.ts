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

test('D131, D136: /bake tries first, deletes the spike code, and writes a short spec with a minimap', () => {
  const skill = read('skills/bake/SKILL.md')
  assert.match(skill, /- \*\*spike-first\*\*:/)
  const spike = skill.slice(skill.indexOf('### spike-first'), skill.indexOf('### design-first'))
  for (const part of ['bake spike start', 'bake spike drop', 'bake spec skeleton', '`X` block', '`by: 시험 (X<n>)`', '`M` block', 'from, rel, to, at', 'always ask the plan gate', '`O` blocks', 'spec gate']) {
    assert.ok(spike.includes(part), `spike-first misses "${part}"`)
  }
  for (const gone of ['spike.md', 'bake/spike-<slug>']) assert.ok(!spike.includes(gone), `spike-first still has "${gone}"`)
  assert.match(skill, /`at` of each `M` block/)
})

test('D136: the spike code goes before the spec folder is made, and the minimap `at` is set before the review', () => {
  const skill = read('skills/bake/SKILL.md')
  const spike = skill.slice(skill.indexOf('### spike-first'), skill.indexOf('### design-first'))
  // In project mode `bake spec new` makes an untracked folder in the repository; `git clean -fd` would delete it.
  assert.ok(spike.indexOf('bake spike drop') >= 0 && spike.indexOf('bake spike drop') < spike.indexOf('bake spec new'), 'spike-first deletes the spike code before `bake spec new`')
  assert.ok(!/git (?:-C \S+ )?clean|git restore/.test(spike), 'D138: the spike is deleted only through bake spike drop')
  // An `at` change is not an evidence-only commit: after the review it leaves HEAD without verify and review records.
  const deliver = skill.slice(skill.indexOf('`bake stage verify`: run `bake verify` once'), skill.indexOf('`bake stage review`: dispatch'))
  assert.match(deliver, /`at` of each `M` block/, 'the `at` is set in the commit step, before the review')
  const handoff = skill.slice(skill.indexOf('`bake stage handoff`: when this change'))
  assert.ok(!/`at` of each `M` block/.test(handoff.slice(0, handoff.indexOf('bake handoff --title'))), 'handoff no longer edits `at`')
})

test('D137: /bake judges each spike question in one line and switches to design-first on a fixed criterion', () => {
  const skill = read('skills/bake/SKILL.md')
  const spike = skill.slice(skill.indexOf('### spike-first'), skill.indexOf('### design-first')).replace(/\s+/g, ' ')
  for (const part of ['`시험 <n>/<N>: <질문> → 답: <결과>. 계속`', 'without asking', 'public contract, a module boundary, security, or an existing dependency', 'more than one module', 'twice', '`bake route design-first`', '`[확인]`', 'no time limit']) {
    assert.ok(spike.includes(part), `spike-first misses "${part}"`)
  }
  // The spike code goes before the switch is announced.
  const sw = spike.slice(spike.indexOf('without asking'))
  assert.ok(sw.indexOf('bake spike drop') >= 0 && sw.indexOf('bake spike drop') < sw.indexOf('`bake route design-first`'), 'the switch deletes the spike code first')
  // A163: the brief carries the command and its result; a new library goes to research-first.
  assert.match(spike, /`\[확인\]` items, each with the command it ran and what it printed/)
  assert.match(spike, /new external library or technology[^.]*`bake route research-first`/)
  assert.match(spike, /not a reason to switch/, 'what the person chooses stays an `O` block')
})

test('D137 A163: the specifier writes an X block for each [확인] item of a switched spike', () => {
  const spec = read('agents/bake-specifier.md').replace(/\s+/g, ' ')
  assert.match(spec, /write an `X` block in Problem for each item \(source: its command and result\)/)
})

test('D137: a design gap found in plan or implement does not go to spike-first', () => {
  const skill = read('skills/bake/SKILL.md').replace(/\s+/g, ' ')
  assert.match(skill, /not to spike-first: `bake spike drop` would delete the implementation/)
})

test('D136: the specifier writes the minimap and knows by: 시험', () => {
  const spec = read('agents/bake-specifier.md')
  for (const part of ['`M` map relation', '시험 (<X ID>)', 'lowerCamel']) assert.ok(spec.includes(part), `specifier misses "${part}"`)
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
  for (const d of ['D59', 'D120', 'D125', 'D130', 'D131', 'D132', 'D133', 'D134', 'D136', 'D137', 'D138']) assert.ok(ledger.includes(d), `ledger misses ${d}`)
  assert.ok(spec.split('\n').some((l) => l.startsWith('| D135 |')))
})
