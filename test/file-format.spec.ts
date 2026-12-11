// D51, D78, D85 spec and task file format: SPEC §4.4.2 defines the spec sections, the block kinds with their
// fields, and the task fields once. The agent prompts copy those lists (agents in other projects cannot read
// the bake SPEC), and this test checks that the copies match the SPEC exactly.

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

/** Cells of each data row, per table (a table is a run of lines starting with `|`). Backticks around a cell are dropped. */
function tables(lines: string[]): string[][][] {
  const out: string[][] = []
  let rows: string[] | null = null
  for (const l of lines) {
    if (!l.startsWith('|')) { rows = null; continue }
    if (!rows) { rows = []; out.push(rows) }
    rows.push(l)
  }
  return out.map((t) => t.slice(2).map((r) => r.split('|').slice(1, -1).map((c) => c.trim().replace(/^`|`$/g, ''))))
}

/** One block kind as `<letter> | <name> | <place> | <fields> | <required>`. */
const kindRow = (cells: string[]) => cells.join(' | ')

/**
 * From SPEC §4.4.2, in order: the spec sections, the block kinds, the task fields (first table column, except
 * block kinds, which keep five columns). Throws "SPEC §4.4.2 not found".
 */
function specFormat(spec: string): { sections: string[]; kinds: string[]; fields: string[] } {
  const part = slice(spec, '### 4.4.2', '### ')
  const t = part ? tables(part) : []
  if (t.length < 3 || t.some((rows) => rows.length === 0)) throw new Error('SPEC §4.4.2 not found')
  return {
    sections: t[0].map((r) => r[0]),
    kinds: t[1].map((r) => kindRow(r.slice(0, 5))),
    fields: t[2].map((r) => r[0]),
  }
}

/** The numbered lists of a prompt, in order. A list is a run of `^\d+\. ` lines; any other line ends it. */
function numberedLists(prompt: string): string[][] {
  const out: string[][] = []
  let list: string[] | null = null
  for (const l of prompt.split('\n')) {
    if (!/^\d+\. /.test(l)) { list = null; continue }
    if (!list) { list = []; out.push(list) }
    list.push(l.replace(/^\d+\. /, ''))
  }
  return out
}

/** Section names: the specifier's first list, each item up to the first ` (`. */
function specifierSections(prompt: string): string[] {
  return (numberedLists(prompt)[0] ?? []).map((l) => {
    const k = l.indexOf(' (')
    return (k < 0 ? l : l.slice(0, k)).trim()
  })
}

/** Block kinds: the specifier's second list. A line that does not parse is kept as written, so it cannot match. */
function specifierKinds(prompt: string): string[] {
  return (numberedLists(prompt)[1] ?? []).map((l) => {
    const m = l.match(/^`([A-Z])` ([^,]+), in ([^:]+): (.+) \(required: ([^)]+)\)$/)
    return m ? kindRow(m.slice(1, 6)) : l
  })
}

/** Field names from the tasker prompt: the first `...` on each item of its first list. */
function taskerFields(prompt: string): string[] {
  return (numberedLists(prompt)[0] ?? []).map((l) => l.match(/`([^`]+)`/)?.[1] ?? '')
}

/** null when `actual` equals `expected` (length, order, text) and holds `required`; otherwise the reason. */
function compare(expected: string[], actual: string[], required: string, key = (s: string) => s): string | null {
  if (!actual.map(key).includes(required)) return `missing ${required}: ${JSON.stringify(actual)}`
  if (expected.length !== actual.length || expected.some((e, i) => e !== actual[i])) {
    return `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
  }
  return null
}

const letter = (row: string) => row.split(' | ')[0]

/** Check the SPEC text against both prompts. Throws on the first mismatch. */
function checkFormat(spec: string, specifier: string, tasker: string): void {
  const { sections, kinds, fields } = specFormat(spec)
  const a = compare(sections, specifierSections(specifier), 'Intent')
  if (a) throw new Error(`specifier sections: ${a}`)
  const k = compare(kinds, specifierKinds(specifier), 'D', letter)
  if (k) throw new Error(`specifier block kinds: ${k}`)
  const b = compare(fields, taskerFields(tasker), 'units')
  if (b) throw new Error(`tasker fields: ${b}`)
}

const SECTIONS = ['Problem', 'Intent', 'Non-goals', 'Design', 'Decisions', 'Failure and boundary behavior',
  'What could be wrong', 'Acceptance criteria', 'Open decisions']
// D78 (spec D1): kind, name, place, fields in order, required fields.
const KINDS = [
  'D | decision | Decisions | by, status, area, basis, depends, replaces | by, status',
  'I | invariant | Design | by, area, basis, replaces | by',
  'A | acceptance criterion | Acceptance criteria | covers, check, evidence | covers, check',
  'F | failure or boundary case | Failure and boundary behavior | basis | basis',
  'R | risk | What could be wrong | basis | basis',
  'X | fact | a research file of this spec or in Problem | source, basis | source',
  'O | open decision | Open decisions | decides | decides',
  'M | map relation | Design | from, rel, to, at, by | from, rel, to',
]
// D85 (spec D8): `units` replaces `acceptance`.
const FIELDS = ['id', 'title', 'goal', 'units', 'files', 'blockers', 'checks', 'done-when']

test('SPEC §4.4.2 lists the 9 spec sections, the 8 block kinds with their fields, and the 8 task fields', () => {
  const f = specFormat(read('docs/SPEC.md'))
  assert.deepEqual(f.sections, SECTIONS)
  assert.deepEqual(f.kinds, KINDS)
  assert.deepEqual(f.fields, FIELDS)
})

test('the specifier prompt lists the SPEC §4.4.2 sections, Intent included', () => {
  const { sections } = specFormat(read('docs/SPEC.md'))
  assert.equal(compare(sections, specifierSections(read('agents/bake-specifier.md')), 'Intent'), null)
})

test('the specifier prompt lists the SPEC §4.4.2 block kinds with the same fields', () => {
  const { kinds } = specFormat(read('docs/SPEC.md'))
  assert.equal(compare(kinds, specifierKinds(read('agents/bake-specifier.md')), 'D', letter), null)
})

test('the tasker prompt lists the SPEC §4.4.2 fields, goal and units included', () => {
  const { fields } = specFormat(read('docs/SPEC.md'))
  const actual = taskerFields(read('agents/bake-tasker.md'))
  assert.equal(compare(fields, actual, 'goal'), null)
  assert.equal(compare(fields, actual, 'units'), null)
})

test('the comparison rejects prompts with Intent, a block kind, a field or units removed', () => {
  const spec = read('docs/SPEC.md')
  const specifier = read('agents/bake-specifier.md')
  const tasker = read('agents/bake-tasker.md')
  checkFormat(spec, specifier, tasker)
  const drop = (text: string, re: RegExp) => {
    const out = text.split('\n').filter((l) => !re.test(l)).join('\n')
    assert.notEqual(out, text)
    return out
  }
  const noIntent = drop(specifier, /^\d+\. Intent\b/)
  const noKind = drop(specifier, /^\d+\. `D` /)
  const noUnits = drop(tasker, /^\d+\. `units`/)
  const fewerFields = specifier.replace(/(^\d+\. `D` .*), replaces \(/m, '$1 (')
  assert.notEqual(fewerFields, specifier)
  assert.throws(() => checkFormat(spec, noIntent, tasker), /specifier sections: missing Intent/)
  assert.throws(() => checkFormat(spec, noKind, tasker), /specifier block kinds: missing D/)
  assert.throws(() => checkFormat(spec, fewerFields, tasker), /specifier block kinds: expected/)
  assert.throws(() => checkFormat(spec, specifier, noUnits), /tasker fields: missing units/)
  // Removing the name from the SPEC side breaks the equality instead.
  const specNoIntent = drop(spec, /^\| Intent \|/)
  const specNoX = drop(spec, /^\| `X` \|/)
  const specNoGoal = drop(spec, /^\| `?goal`? \|/)
  assert.throws(() => checkFormat(specNoIntent, specifier, tasker), /specifier sections: expected/)
  assert.throws(() => checkFormat(specNoX, specifier, tasker), /specifier block kinds: expected/)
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

test('the reviewer prompt checks evidence per criterion ID, reports it, and edits no file (D85)', () => {
  const r = read('agents/bake-reviewer.md').replace(/\s+/g, ' ')
  assert.match(r, /Do not edit files\./)
  assert.match(r, /for every acceptance criterion block .*check its evidence and write one line that starts with the criterion ID under a heading `## 수용 근거` in your report/)
  assert.match(r, /never write evidence into the spec/)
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
