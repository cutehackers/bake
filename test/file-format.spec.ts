// D51 spec and task file format: SPEC §4.4.2 defines the spec sections and the task fields once. The
// agent prompts copy those lists (agents in other projects cannot read the bake SPEC), and this test
// checks that the copies match the SPEC exactly.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const PENDING = '<!-- bake: pending -->'

/** Lines from `start` (a heading prefix) up to the next heading that starts with `next`. */
function slice(text: string, start: string, next: string): string[] | null {
  const lines = text.split('\n')
  const i = lines.findIndex((l) => l.startsWith(start))
  if (i < 0) return null
  const j = lines.findIndex((l, k) => k > i && l.startsWith(next))
  return lines.slice(i + 1, j < 0 ? lines.length : j)
}

/** First column of each data row, per table (a table is a run of lines starting with `|`). */
function tables(lines: string[]): string[][] {
  const out: string[][] = []
  let rows: string[] | null = null
  for (const l of lines) {
    if (!l.startsWith('|')) { rows = null; continue }
    if (!rows) { rows = []; out.push(rows) }
    rows.push(l)
  }
  return out.map((t) => t.slice(2).map((r) => r.split('|')[1].trim().replace(/^`|`$/g, '')))
}

/** S (spec sections) and T (task fields) from SPEC §4.4.2. Throws "SPEC §4.4.2 not found". */
function specFormat(spec: string): { sections: string[]; fields: string[] } {
  const part = slice(spec, '### 4.4.2', '### ')
  const t = part ? tables(part) : []
  if (t.length < 2 || t[0].length === 0 || t[1].length === 0) throw new Error('SPEC §4.4.2 not found')
  return { sections: t[0], fields: t[1] }
}

/** Section names from the specifier prompt: each `^\d+\. ` line, from after the number to the first ` (`. */
function specifierSections(prompt: string): string[] {
  return prompt.split('\n').filter((l) => /^\d+\. /.test(l)).map((l) => {
    const rest = l.replace(/^\d+\. /, '')
    const k = rest.indexOf(' (')
    return (k < 0 ? rest : rest.slice(0, k)).trim()
  })
}

/** Field names from the tasker prompt: the first `...` on each `^\d+\. ` line. */
function taskerFields(prompt: string): string[] {
  return prompt.split('\n').filter((l) => /^\d+\. /.test(l)).map((l) => l.match(/`([^`]+)`/)?.[1] ?? '')
}

/** null when `actual` equals `expected` (length, order, text) and holds `required`; otherwise the reason. */
function compare(expected: string[], actual: string[], required: string): string | null {
  if (!actual.includes(required)) return `missing ${required}: ${JSON.stringify(actual)}`
  if (expected.length !== actual.length || expected.some((e, i) => e !== actual[i])) {
    return `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
  }
  return null
}

/** Check the SPEC text against both prompts. Throws on the first mismatch. */
function checkFormat(spec: string, specifier: string, tasker: string): void {
  const { sections, fields } = specFormat(spec)
  const a = compare(sections, specifierSections(specifier), 'Intent')
  if (a) throw new Error(`specifier sections: ${a}`)
  const b = compare(fields, taskerFields(tasker), 'goal')
  if (b) throw new Error(`tasker fields: ${b}`)
}

const SECTIONS = ['Problem', 'Intent', 'Non-goals', 'Design', 'Decisions', 'Failure and boundary behavior',
  'What could be wrong', 'Acceptance criteria', 'Open decisions']
const FIELDS = ['id', 'title', 'goal', 'files', 'blockers', 'acceptance', 'checks', 'done-when']

test('SPEC §4.4.2 lists the 9 spec sections and the 8 task fields', () => {
  const f = specFormat(read('docs/SPEC.md'))
  assert.deepEqual(f.sections, SECTIONS)
  assert.deepEqual(f.fields, FIELDS)
})

test('the specifier prompt lists the SPEC §4.4.2 sections, Intent included', () => {
  const { sections } = specFormat(read('docs/SPEC.md'))
  assert.equal(compare(sections, specifierSections(read('agents/bake-specifier.md')), 'Intent'), null)
})

test('the tasker prompt lists the SPEC §4.4.2 fields, goal included', () => {
  const { fields } = specFormat(read('docs/SPEC.md'))
  assert.equal(compare(fields, taskerFields(read('agents/bake-tasker.md')), 'goal'), null)
})

test('the comparison rejects prompts with Intent or goal removed', () => {
  const spec = read('docs/SPEC.md')
  const specifier = read('agents/bake-specifier.md')
  const tasker = read('agents/bake-tasker.md')
  checkFormat(spec, specifier, tasker)
  const noIntent = specifier.split('\n').filter((l) => !/^\d+\. Intent\b/.test(l)).join('\n')
  const noGoal = tasker.split('\n').filter((l) => !/^\d+\. `goal`/.test(l)).join('\n')
  assert.notEqual(noIntent, specifier)
  assert.notEqual(noGoal, tasker)
  assert.throws(() => checkFormat(spec, noIntent, tasker), /specifier sections: missing Intent/)
  assert.throws(() => checkFormat(spec, specifier, noGoal), /tasker fields: missing goal/)
  // Removing the name from the SPEC side breaks the equality instead.
  const specNoIntent = spec.split('\n').filter((l) => !/^\| Intent \|/.test(l)).join('\n')
  const specNoGoal = spec.split('\n').filter((l) => !/^\| `?goal`? \|/.test(l)).join('\n')
  assert.throws(() => checkFormat(specNoIntent, specifier, tasker), /specifier sections: expected/)
  assert.throws(() => checkFormat(specNoGoal, specifier, tasker), /tasker fields: expected/)
})

test('a SPEC without §4.4.2 fails with "SPEC §4.4.2 not found"', () => {
  const spec = read('docs/SPEC.md')
  const without = spec.replace(/^### 4\.4\.2/m, '### 4.4.9')
  assert.throws(() => specFormat(without), /SPEC §4\.4\.2 not found/)
  assert.throws(() => specFormat('### 4.4.2 Spec and task file format\n\nno tables\n\n### 4.5 x\n'),
    /SPEC §4\.4\.2 not found/)
  assert.throws(() => checkFormat('# empty\n', '1. Intent\n', '1. `goal`\n'), /SPEC §4\.4\.2 not found/)
})

test('design-first passes the task goal in the implementer dispatch', () => {
  const part = slice(read('skills/bake/SKILL.md'), '### design-first', '### ')
  assert.ok(part, 'design-first section not found')
  const items: string[] = []
  for (const l of part) {
    if (/^\d+\. /.test(l)) items.push(l)
    else if (items.length && l.startsWith('   ')) items[items.length - 1] += '\n' + l
  }
  const dispatch = items.find((p) => p.includes('`bake-implementer`'))
  assert.ok(dispatch, 'no implementer dispatch step in design-first')
  assert.match(dispatch, /\bgoal\b/)
})

test(`the pending marker ${PENDING} is the same in the specifier prompt and the skill`, () => {
  assert.ok(read('agents/bake-specifier.md').includes(PENDING))
  assert.ok(read('skills/bake/SKILL.md').includes(PENDING))
})
