// D125: assertions that were removed or changed in existing test files.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { assertionChanges, isTestPath } from '../lib/testguard.ts'

const ROOT = path.resolve(import.meta.dirname, '..')

test('D125: isTestPath knows test folders and test file names', () => {
  for (const p of ['test/a.spec.ts', 'src/__tests__/x.js', 'pkg/foo_test.go', 'lib/x.test.ts', 'Tests/AppTests.swift', 'spec/models/user_spec.rb', 'app/src/test/java/FooTest.java']) assert.ok(isTestPath(p), p)
  for (const p of ['src/main.ts', 'lib/testing.md', 'docs/attest.md', 'contest/x.ts']) assert.ok(!isTestPath(p), p)
})

test('D125: removed and changed assertions in existing test files, with base line numbers; new files and source files ignored', () => {
  const diff = [
    'diff --git a/test/a.spec.ts b/test/a.spec.ts',
    'index 111..222 100644',
    '--- a/test/a.spec.ts',
    '+++ b/test/a.spec.ts',
    '@@ -10,2 +10,1 @@ test(',
    '-  assert.equal(total(), 3)',
    '-  const x = 1',
    '+  const x = 2',
    '@@ -20 +19 @@',
    '-  expect(sum(1, 2)).toBe(3)',
    '+  expect(sum(1, 2)).toBe(4)',
    'diff --git a/test/new.spec.ts b/test/new.spec.ts',
    'new file mode 100644',
    'index 000..333',
    '--- /dev/null',
    '+++ b/test/new.spec.ts',
    '@@ -0,0 +1 @@',
    '+assert.ok(true)',
    'diff --git a/src/x.ts b/src/x.ts',
    '--- a/src/x.ts',
    '+++ b/src/x.ts',
    '@@ -1 +1 @@',
    '-assert(cond)',
    '+check(cond)',
  ].join('\n')
  assert.deepEqual(assertionChanges(diff), [
    { file: 'test/a.spec.ts', line: 10, text: 'assert.equal(total(), 3)' },
    { file: 'test/a.spec.ts', line: 20, text: 'expect(sum(1, 2)).toBe(3)' },
  ])
  assert.deepEqual(assertionChanges(''), [])
})

test('D125: a deleted test file counts its assertions', () => {
  const diff = ['diff --git a/x_test.go b/x_test.go', 'deleted file mode 100644', '--- a/x_test.go', '+++ /dev/null', '@@ -1,2 +0,0 @@', '-func TestX(t *testing.T) {', '-\tassert.Equal(t, 1, f())'].join('\n')
  assert.deepEqual(assertionChanges(diff), [{ file: 'x_test.go', line: 2, text: 'assert.Equal(t, 1, f())' }])
})

test('D125: bake assertions prints each weakened assertion against the base, writes nothing, and the prompts carry the rule', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-assert-'))
  const repo = path.join(dir, 'repo')
  const home = path.join(dir, 'home')
  fs.mkdirSync(path.join(repo, 'test'), { recursive: true })
  fs.mkdirSync(home)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  fs.writeFileSync(path.join(repo, 'test', 'a.spec.ts'), "test('x', () => {\n  assert.equal(f(), 1)\n})\n")
  g('add', '.')
  g('commit', '-qm', 'base')
  g('checkout', '-q', '-b', 'feat')
  const run = () => spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'assertions', '--base', 'main'], { cwd: repo, encoding: 'utf8', env: { ...process.env, BAKE_HOME: home } })
  const none = run()
  assert.equal(none.status, 0, none.stderr)
  assert.equal(none.stdout.trim(), 'assertions: none')
  fs.writeFileSync(path.join(repo, 'test', 'a.spec.ts'), "test('x', () => {\n  f()\n})\n")
  g('commit', '-qam', 'weaken')
  const r = run()
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout.trim(), 'test/a.spec.ts:2: assert.equal(f(), 1)')
  assert.deepEqual(fs.readdirSync(home), [])
  const implementer = fs.readFileSync(path.join(ROOT, 'agents', 'bake-implementer.md'), 'utf8')
  assert.match(implementer, /do not change the test.*stop and report/i)
  const reviewer = fs.readFileSync(path.join(ROOT, 'agents', 'bake-reviewer.md'), 'utf8')
  assert.match(reviewer, /bake assertions/)
  const skill = fs.readFileSync(path.join(ROOT, 'skills', 'bake', 'SKILL.md'), 'utf8')
  assert.match(skill, /do not change the test.*stop and report/i)
})

test('D126 (3): a passing bake verify says whether HEAD has a bake-reviewer Ready record; a failing one does not', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-verify-review-'))
  const repo = path.join(dir, 'repo')
  const home = path.join(dir, 'home')
  fs.mkdirSync(repo)
  fs.mkdirSync(home)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  fs.writeFileSync(path.join(repo, 'a.txt'), 'a')
  g('add', '.')
  g('commit', '-qm', 'base')
  const verify = (command: string) => spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'verify', '--command', command], { cwd: repo, encoding: 'utf8', env: { ...process.env, BAKE_HOME: home, BAKE_HEADLESS: '', BAKE_TASK_ID: '' } })
  const ok = verify('echo "1 passed"')
  assert.match(ok.stdout, /^review: no bake-reviewer Ready record for [0-9a-f]{8}: dispatch bake-reviewer on this commit before the handoff$/m)
  const bad = verify('exit 3')
  assert.doesNotMatch(bad.stdout, /^review:/m)
  const skill = fs.readFileSync(path.join(ROOT, 'skills', 'bake', 'SKILL.md'), 'utf8')
  assert.match(skill, /review: no bake-reviewer Ready record/)
})
