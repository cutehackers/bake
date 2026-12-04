// A13 (D11, F8): /bake runs `bake spec check` before the spec gate and before implement, implementers get a
// `bake spec show` slice, and an unattended run may call only the reading `bake spec` subcommands. Also checks
// that the agent prompts teach the block format and keep the old section format only where scoped to it.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { effectiveAllowed, headlessBakeAllowed, isAllowed } from '../lib/headless.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8')
/** The text with each run of whitespace made one space, so a phrase may wrap across lines. */
const flat = (s: string) => s.replace(/\s+/g, ' ')

/** Text from the first line that starts with `from` up to the next line that starts with `to`. */
function slice(text: string, from: string, to: string): string {
  const i = text.indexOf(`\n${from}`)
  assert.ok(i >= 0, `${from} not found`)
  const j = text.indexOf(`\n${to}`, i + from.length + 1)
  return text.slice(i, j < 0 ? text.length : j)
}

/** Numbered items of a markdown list, each with its indented continuation lines. */
function items(text: string): string[] {
  const out: string[] = []
  for (const l of text.split('\n')) {
    if (/^\d+\. /.test(l)) out.push(l)
    else if (out.length && l.startsWith('   ')) out[out.length - 1] += '\n' + l
  }
  return out
}

/** Paragraphs and list items: runs of lines split at blank lines and at new list markers. */
function paragraphs(text: string): string[] {
  const out: string[] = []
  let cur: string[] = []
  const flush = () => { if (cur.length) out.push(cur.join('\n')); cur = [] }
  for (const l of text.split('\n')) {
    if (!l.trim()) { flush(); continue }
    if (/^\s*(\d+\.|-) /.test(l)) flush()
    cur.push(l)
  }
  flush()
  return out
}

const SPEC_SUBS = ['show', 'check', 'impact', 'index', 'evidence']
const BLOCKED_SUBS = ['new', 'mark', 'list']

test('A13 (D11): an unattended run may call the reading bake spec subcommands', () => {
  for (const s of SPEC_SUBS) assert.equal(headlessBakeAllowed('spec', s), true, s)
  const A = effectiveAllowed(undefined)
  for (const c of [
    'bake spec show 2026-11-12-x D1 A2', 'bake spec check 2026-11-12-x', 'bake spec impact 2026-11-12-x:D3',
    'bake spec index 2026-11-12-x', 'bake spec evidence 2026-11-12-x A1 "test/a.spec.ts: passes"',
  ]) assert.equal(isAllowed(A, 'Bash', { command: c }), true, c)
})

test('A13 (F8): headless.guard still blocks bake spec new, mark and list', () => {
  for (const s of [...BLOCKED_SUBS, undefined, 'approve']) assert.equal(headlessBakeAllowed('spec', s), false, String(s))
  const A = effectiveAllowed(undefined)
  for (const c of [
    'bake spec new x', 'bake spec mark x approved', 'bake spec list', 'bake spec',
    'bake spec check x && bake spec mark x approved', "bake spec 'new' check", 'bake spec show x; bake spec list',
    'bake spec check x --project other',
  ]) assert.equal(isAllowed(A, 'Bash', { command: c }), false, c)
})

test('A13 (F8): bin/bake under BAKE_HEADLESS refuses bake spec new, mark and list', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-spec-headless-'))
  const run = (...a: string[]) => spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...a], { cwd: home, encoding: 'utf8', env: { ...process.env, BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_HEADLESS: '1' } })
  try {
    for (const a of [['spec', 'new', 'x'], ['spec', 'mark', 'x', 'approved'], ['spec', 'list']]) {
      const r = run(...a)
      assert.equal(r.status, 3, a.join(' '))
      assert.match(r.stderr, /not an unattended run/, a.join(' '))
    }
    for (const s of SPEC_SUBS) assert.doesNotMatch(run('spec', s, 'nope').stderr, /not an unattended run/, s)
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
})

const skill = () => read('skills/bake/SKILL.md')
const designFirst = () => slice(skill(), '### design-first', '### ')

test('A13 (D11): design-first runs index and check after the specifier, before the spec gate', () => {
  const df = designFirst()
  const step2 = slice(df, '2. `bake stage spec`', '3. ')
  const index = step2.indexOf('bake spec index')
  const check = step2.indexOf('bake spec check')
  assert.ok(index >= 0 && check > index, 'index, then check, after the specifier')
  assert.ok(step2.indexOf('`bake-specifier`') < index, 'the check follows the specifier dispatch')
  const after = flat(step2.slice(check))
  assert.match(after, /do not open the spec gate/, 'an error keeps the gate closed')
  assert.match(after, /dispatch `bake-specifier` again/, 'an error sends the specifier back')
  assert.match(after, /check output/, 'with the check output')
  assert.match(after, /[Ww]arning/, 'warnings are mentioned')
  assert.match(slice(df, '3. `bake stage spec-review`', '4. '), /warning/, 'the gate summary shows the warnings')
})

test('A13 (D11): design-first checks again after the task files and before implement', () => {
  const step4 = slice(designFirst(), '4. `bake stage slice`', '5. ')
  const files = step4.indexOf('bake task files')
  const check = step4.indexOf('bake spec check')
  assert.ok(files >= 0 && check > files, 'check runs after the task files are written')
  assert.match(step4.slice(check), /before `bake stage implement`|do not start implement/)
})

test('A13 (D6): the implementer dispatch gives a bake spec show command and the task file path, not spec sections', () => {
  const step6 = slice(designFirst(), '6. `bake stage implement`', '7. ')
  const dispatch = items(designFirst()).find((p) => p.includes('`bake-implementer`'))
  assert.ok(dispatch, 'no implementer dispatch step')
  assert.match(step6, /`bake spec show <spec-id> <units>`/)
  assert.match(step6, /task file path/)
  assert.doesNotMatch(step6, /spec sections/)
  const impl = read('agents/bake-implementer.md')
  assert.match(impl, /bake spec show/)
  assert.match(impl, /task file/)
  assert.doesNotMatch(impl, /spec sections/)
})

test('A13 (D8): the handoff writes each criterion evidence with bake spec evidence', () => {
  const handoff = slice(skill(), '5. `bake stage handoff`', '### After the pull request')
  assert.match(handoff, /bake spec evidence <spec-id> <A-id>/)
})

test('A13 (D11): the project skill delegation has no bake spec check', () => {
  assert.doesNotMatch(slice(skill(), '## 0. Delegate', '## '), /bake spec check/)
})

test('bake-setup tells the person to adopt the drafted layout', () => {
  const setup = read('skills/bake-setup/SKILL.md')
  const p = paragraphs(setup).find((x) => x.includes('bake adapter infer'))
  assert.ok(p)
  assert.match(p, /`layout`/)
  assert.match(p, /bake adapter approve/)
})

test('the specifier writes blocks, the index marker lines, and keeps save-as-you-go', () => {
  const s = read('agents/bake-specifier.md')
  for (const part of ['### <ID>. <title>', '- <field>: <value>', '<!-- bake: index -->', '<!-- bake: index end -->', '<!-- bake: pending -->',
    '`basis`', '`depends`', '`covers`', '`replaces`', '`decides`', '`area: global`', '<spec-id>:<ID>']) {
    assert.ok(s.includes(part), `specifier misses ${part}`)
  }
  assert.match(s, /`check`.*test file path/)
  assert.match(s, /`evidence`.*empty/)
})

test('the tasker writes units and test-file checks, and checks that every criterion has a task', () => {
  const raw = read('agents/bake-tasker.md')
  const t = flat(raw)
  const fields = items(raw).map((l) => l.match(/`([^`]+)`/)?.[1])
  assert.ok(fields.includes('units'))
  assert.ok(!fields.includes('acceptance'))
  assert.doesNotMatch(t, /focused check commands/)
  assert.match(t, /test file path/)
  assert.match(t, /every acceptance criterion/)
})

test('the reviewer checks each criterion ID, reports it, and does not write the spec', () => {
  const r = flat(read('agents/bake-reviewer.md'))
  assert.match(r, /for every acceptance criterion block/)
  assert.match(r, /criterion ID/)
  assert.match(r, /bake spec impact/)
  assert.match(r, /Do not edit files/)
  assert.match(r, /never write evidence into the spec/)
})

// Old-format guidance (rows per situation, A-1 IDs, the `acceptance` task field, check commands) stays only
// in a paragraph scoped to an existing section-format spec.
const OLD = [/A-1/, /one row per situation/, /^\d+\. `acceptance`/m, /focused check commands/, /\| <ID> \|/]
const SCOPE = /existing section-format spec/

for (const f of ['agents/bake-specifier.md', 'agents/bake-tasker.md', 'agents/bake-reviewer.md', 'agents/bake-implementer.md', 'skills/bake/SKILL.md']) {
  test(`${f}: old section-format guidance only where scoped to an existing section-format spec`, () => {
    for (const p of paragraphs(read(f))) {
      if (OLD.some((re) => re.test(p))) assert.match(p, SCOPE, `unscoped old-format text in ${f}:\n${p}`)
    }
  })
}

test('A157 (D119): design-first writes the HTML skeleton before the first specifier dispatch and gives the HTML path at the gate', () => {
  const df = designFirst()
  const step2 = slice(df, '2. `bake stage spec`', '3. ')
  const skel = step2.indexOf('bake spec skeleton')
  assert.ok(skel >= 0, 'no bake spec skeleton')
  assert.ok(skel < step2.indexOf('dispatch `bake-specifier`'), 'skeleton before the dispatch')
  assert.match(flat(slice(df, '3. `bake stage spec-review`', '4. ')), /HTML/)
  assert.match(flat(slice(df, '3. `bake stage spec-review`', '4. ')), /browser/)
})

test('A157 (D120): the interview asks at most three questions, once, only for purpose, limits and success', () => {
  const step1 = flat(slice(designFirst(), '1. ', '2. `bake stage spec`'))
  assert.match(step1, /at most three questions/)
  assert.match(step1, /once/)
  assert.match(step1, /purpose, limits (and|or) success/)
  assert.match(step1, /spec gate/)
})

test('A157 (D119, D120): the specifier writes HTML blocks and turns unanswered interview items into O blocks', () => {
  const s = flat(read('agents/bake-specifier.md'))
  for (const part of ['<article class="block" id="<ID>"', 'data-<field>="<value>"', '</article>', 'bake spec skeleton', 'bake spec text', 'data-role="tldr"', 'data-role="glossary"']) {
    assert.ok(s.includes(part), `specifier misses ${part}`)
  }
  assert.match(s, /interview/)
  assert.match(s, /no answer/)
  assert.match(s, /`O` block/)
  assert.match(s, /[Nn]ever ask the person/)
})

test('A157 (D119): tasker and reviewer read the text form of an HTML spec, not its tags', () => {
  for (const f of ['agents/bake-tasker.md', 'agents/bake-reviewer.md']) assert.match(flat(read(f)), /bake spec text/, f)
})
