// D44 spec folders: one /bake spec is specs/<spec-id>/; its status is status.jsonl, appended only by
// `bake spec mark` and always kept in $BAKE_HOME, even when adapter specs_dir points into the repository.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { specStatus, specSlug, SPEC_STATUSES } from '../lib/spec.ts'

const ROOT = path.resolve(import.meta.dirname, '..')

function world(adapter?: Record<string, unknown>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-spec-'))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('remote', 'add', 'origin', 'https://github.com/me/tool.git')
  if (adapter) {
    fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
    fs.writeFileSync(path.join(home, 'adapters', 'tool.json'), JSON.stringify({ project: 'tool', match: { remote: 'github.com/me/tool' }, status: 'approved', stage_map: [], graph: { nodes: [], routes: [] }, ...adapter }))
  }
  const bake = (...args: string[]) => spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: repo, encoding: 'utf8', env: { ...process.env, BAKE_HOME: home, BAKE_NO_NOTIFY: '1' } })
  return { home, repo, bake }
}

const today = () => new Date().toISOString().slice(0, 10)

test('specStatus: last readable line wins; none -> draft; broken lines are skipped', () => {
  assert.deepEqual([...SPEC_STATUSES], ['draft', 'approved', 'implemented', 'abandoned'])
  assert.equal(specStatus(''), 'draft')
  assert.equal(specStatus('{"status":"approved"}\n{"status":"implemented","branch":"b"}\n'), 'implemented')
  assert.equal(specStatus('{"status":"approved"}\n{broken\n'), 'approved')
  assert.equal(specStatus('{"status":"nonsense"}\n'), 'draft')
  assert.equal(specSlug('File Lifecycle / D44!'), 'file-lifecycle-d44')
})

test('bake spec new: one folder per spec, -2 when the id is taken; paths names both roots', () => {
  const w = world()
  const a = JSON.parse(w.bake('spec', 'new', 'File lifecycle').stdout)
  const id = `${today()}-file-lifecycle`
  assert.equal(a.id, id)
  assert.equal(a.dir, path.join(w.home, 'tool', 'specs', id))
  assert.equal(a.spec, path.join(a.dir, 'spec.html'))
  assert.equal(a.research, path.join(a.dir, 'research'))
  assert.equal(a.tasks, path.join(a.dir, 'tasks'))
  assert.ok(fs.statSync(a.dir).isDirectory())
  const b = JSON.parse(w.bake('spec', 'new', 'file lifecycle').stdout)
  assert.equal(b.id, `${id}-2`)
  const p = JSON.parse(w.bake('paths').stdout)
  assert.equal(p.specs, path.join(w.home, 'tool', 'specs'))
  assert.equal(p.spec_status, path.join(w.home, 'tool', 'specs'))
  assert.notEqual(w.bake('spec', 'new').status, 0)
})

// A31: the folders `bake spec new` prints exist, in user mode and in specs_dir mode.
test('bake spec new makes research/ and tasks/ (A31)', () => {
  for (const w of [world(), world({ specs_dir: 'docs/specs' })]) {
    const r = w.bake('spec', 'new', 'sub folders')
    assert.equal(r.status, 0, r.stderr)
    const a = JSON.parse(r.stdout)
    assert.ok(fs.statSync(a.research).isDirectory())
    assert.ok(fs.statSync(a.tasks).isDirectory())
  }
})

// A32 (spec A-2): the brief path is always in $BAKE_HOME, even when specs_dir points into the repository; the
// command prints the path and does not make the file.
test('bake spec new prints brief in $BAKE_HOME and does not make it (A32)', () => {
  for (const w of [world(), world({ specs_dir: 'docs/specs' })]) {
    const r = w.bake('spec', 'new', 'brief path')
    assert.equal(r.status, 0, r.stderr)
    const a = JSON.parse(r.stdout)
    assert.equal(a.brief, path.join(w.home, 'tool', 'specs', a.id, 'brief.md'))
    assert.equal(fs.existsSync(a.brief), false)
  }
})

test('bake spec mark appends status lines; list reads the last one, flat files as -', () => {
  const w = world()
  const { id, dir } = JSON.parse(w.bake('spec', 'new', 'one').stdout)
  fs.writeFileSync(path.join(w.home, 'tool', 'specs', '2026-01-01-old.md'), '# old\n')
  assert.match(w.bake('spec', 'list').stdout, new RegExp(`${id}\\s+draft`))
  let r = w.bake('spec', 'mark', id, 'approved')
  assert.equal(r.status, 0, r.stderr)
  r = w.bake('spec', 'mark', id, 'implemented', '--branch', 'bake/one', '--pr', 'https://github.com/me/tool/pull/7')
  assert.equal(r.status, 0, r.stderr)
  const lines = fs.readFileSync(path.join(dir, 'status.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(lines.length, 2)
  assert.equal(lines[0].status, 'approved')
  assert.deepEqual({ status: lines[1].status, branch: lines[1].branch, pr: lines[1].pr }, { status: 'implemented', branch: 'bake/one', pr: 'https://github.com/me/tool/pull/7' })
  assert.ok(Date.parse(lines[1].at))
  const list = w.bake('spec', 'list').stdout
  assert.match(list, new RegExp(`${id}\\s+implemented`))
  assert.match(list, /2026-01-01-old\.md\s+-/)
  assert.notEqual(w.bake('spec', 'mark', id, 'done').status, 0)
  assert.notEqual(w.bake('spec', 'mark', 'no-such-spec', 'approved').status, 0)
})

test('specs_dir in the repository: spec folder there, status.jsonl in $BAKE_HOME (D2)', () => {
  const w = world({ specs_dir: 'docs/specs' })
  const a = JSON.parse(w.bake('spec', 'new', 'repo spec').stdout)
  assert.equal(a.dir, path.join(fs.realpathSync(w.repo), 'docs', 'specs', a.id))
  const r = w.bake('spec', 'mark', a.id, 'approved')
  assert.equal(r.status, 0, r.stderr)
  assert.ok(fs.existsSync(path.join(w.home, 'tool', 'specs', a.id, 'status.jsonl')))
  assert.equal(fs.existsSync(path.join(a.dir, 'status.jsonl')), false)
  assert.equal(JSON.parse(w.bake('paths').stdout).spec_status, path.join(w.home, 'tool', 'specs'))
  assert.match(w.bake('spec', 'list').stdout, new RegExp(`${a.id}\\s+approved`))
})
