// spec 2026-11-12-spec-format-units A14: every block-format spec in this repository passes `bake spec check`.
// The layout is this repository's own (docs/specs/{id}/spec.md, `main` = docs/SPEC.md), so the test does not
// depend on the adapter in $BAKE_HOME.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { INDEX_START, checkSpec, formatIssue, parseSpec, parseTask } from '../lib/specblocks.ts'
import type { ParsedSpec, SourceFile } from '../lib/specblocks.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const SPECS = path.join(ROOT, 'docs', 'specs')
const rel = (p: string) => path.relative(ROOT, p).split(path.sep).join('/')
const source = (p: string): SourceFile => ({ path: rel(p), text: fs.readFileSync(p, 'utf8') })
const mdIn = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.md')).sort().map((n) => path.join(dir, n)) : [])

function load(): { specs: ParsedSpec[]; block: string[] } {
  const specs: ParsedSpec[] = [parseSpec('main', source(path.join(ROOT, 'docs', 'SPEC.md')))]
  const block: string[] = []
  for (const id of fs.readdirSync(SPECS).sort()) {
    const file = path.join(SPECS, id, 'spec.md')
    if (!fs.existsSync(file)) continue
    const s = source(file)
    specs.push(parseSpec(id, s, mdIn(path.join(SPECS, id, 'research')).map(source)))
    if (s.text.includes(INDEX_START)) block.push(id)
  }
  return { specs, block }
}

test('A14 every block-format spec in docs/specs passes check (errors only; size warnings allowed)', () => {
  const { specs, block } = load()
  assert.ok(block.includes('2026-11-12-spec-format-units'), 'the format spec itself is in block format')
  for (const id of block) {
    const spec = specs.find((s) => s.id === id)!
    // Task files in number order, as `bake spec index` reads them (lib/node/specs.ts taskFiles): 2 before 10.
    const num = (p: string) => Number(path.basename(p).split('-')[0])
    const tasks = mdIn(path.join(SPECS, id, 'tasks'))
      .sort((a, b) => num(a) - num(b) || a.localeCompare(b))
      .map((p) => parseTask(rel(p), fs.readFileSync(p, 'utf8')))
    const r = checkSpec(spec, { others: specs.filter((s) => s !== spec), tasks, exists: (p) => fs.existsSync(path.join(ROOT, p)) })
    assert.equal(r.exitCode, 0, `${id}:\n${r.errors.map(formatIssue).join('\n')}`)
  }
})
