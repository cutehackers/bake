// spec 2026-11-12 A17, A19: `layout` beside old location fields (F10), and `bake adapter infer`/`approve` (D12, F11).
// The hook side of A17 (no artifact line for old-only paths, silent hook, stage_map used) is in stagefile-layout.spec.ts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { validateAdapter } from '../lib/adapter.ts'
import { loadAdapters } from '../lib/node/project.ts'
import type { Adapter } from '../lib/types.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const FLAT = { spec: 'plans/specs/{id}.md', tasks: '.work/{id}/vs-{n}-{slug}.md' }
const OLD: Record<string, Record<string, unknown>> = {
  specs_dir: { specs_dir: 'old/specs' },
  'artifacts.spec': { artifacts: { spec: '^old/specs/[^/]+\\.md$' } },
  'artifacts.tasks': { artifacts: { tasks: '^old/tasks/[^/]+\\.md$' } },
}

function world(files: string[] = []) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-adlayout-')))
  const home = path.join(dir, 'user')
  const bakeHome = path.join(home, '.bake')
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo, { recursive: true })
  fs.mkdirSync(home, { recursive: true })
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('remote', 'add', 'origin', 'https://github.com/me/tool.git')
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true })
    fs.writeFileSync(path.join(repo, f), '# x\n')
  }
  if (files.length) g('add', '.')
  const env = { HOME: home, BAKE_HOME: bakeHome, BAKE_NO_NOTIFY: '1', BAKE_NO_LAUNCHCTL: '1' }
  const bake = (args: string[]) => {
    const e: Record<string, string | undefined> = { ...process.env, ...env }
    delete e.BAKE_ADAPTERS_DIR
    return spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: repo, encoding: 'utf8', env: e as NodeJS.ProcessEnv })
  }
  const file = path.join(bakeHome, 'adapters', 'tool.json')
  const read = (): Adapter => JSON.parse(fs.readFileSync(file, 'utf8'))
  const write = (a: unknown) => {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(a, null, 2))
  }
  return { bakeHome, repo, bake, file, read, write }
}

function teamAdapter(extra: Record<string, unknown>): Adapter {
  const a = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/adapters/team-app.json'), 'utf8'))
  return { ...a, project: 'tool', match: { remote: 'github.com/me/tool' }, layout: FLAT, ...extra }
}

test('A17: layout with each old field is valid, loaded, and validate warns with exit 0', () => {
  for (const [field, extra] of Object.entries(OLD)) {
    const a = teamAdapter(extra)
    assert.deepEqual(validateAdapter(a), [], field)
    const w = world()
    w.write(a)
    const loaded = loadAdapters(path.dirname(w.file))
    assert.equal(loaded.length, 1, field)
    assert.equal(loaded[0].adapter.skill, 'team-flow')
    assert.ok(loaded[0].adapter.verify?.command)
    assert.ok(loaded[0].adapter.stage_map.length > 0)
    const r = w.bake(['adapter', 'validate'])
    assert.equal(r.status, 0, r.stderr)
    assert.ok(r.stdout.split('\n').includes(`adapter: layout이 있어 무시함: ${field}`), r.stdout)
  }
  // All three at once: one line, in field order.
  const w = world()
  w.write(teamAdapter({ specs_dir: 'old/specs', artifacts: { spec: '^a', tasks: '^b' } }))
  const r = w.bake(['adapter', 'validate'])
  assert.equal(r.status, 0)
  assert.ok(r.stdout.includes('adapter: layout이 있어 무시함: specs_dir, artifacts.spec, artifacts.tasks'), r.stdout)
  // No layout: no warning.
  const n = world()
  n.write({ ...teamAdapter({ specs_dir: 'old/specs' }), layout: undefined })
  const rn = n.bake(['adapter', 'validate'])
  assert.equal(rn.status, 0)
  assert.ok(!rn.stdout.includes('무시함'), rn.stdout)
})

test('A17/D12: approve keeps the draft layout, removes the old fields and prints them', () => {
  const w = world()
  w.write({ ...teamAdapter({ specs_dir: 'old/specs', artifacts: { spec: '^old/a$', tasks: '^old/b$' } }), status: 'inferred' })
  const r = w.bake(['adapter', 'approve'])
  assert.equal(r.status, 0, r.stderr)
  const a = w.read()
  assert.equal(a.status, 'approved')
  assert.deepEqual(a.layout, FLAT)
  assert.equal(a.specs_dir, undefined)
  assert.equal(a.artifacts, undefined)
  assert.match(r.stdout, /removed specs_dir: old\/specs/)
  assert.match(r.stdout, /removed artifacts\.spec: \^old\/a\$/)
  assert.match(r.stdout, /removed artifacts\.tasks: \^old\/b\$/)
  assert.match(r.stdout, /specs: project \(plans\/specs\/\{id\}\.md/)
})

test('D12: approve --specs project and --specs-dir write layout.spec as a folder layout', () => {
  const w = world()
  assert.equal(w.bake(['adapter', 'infer']).status, 0)
  assert.equal(w.read().layout, undefined)
  const r = w.bake(['adapter', 'approve', '--specs', 'project'])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(w.read().layout, { spec: 'docs/specs/{id}/spec.md' })
  assert.equal(w.read().specs_dir, undefined)
  assert.match(r.stdout, /specs: project \(docs\/specs\/\{id\}\/spec\.md/)

  const d = world()
  d.write({ ...teamAdapter({ specs_dir: 'old/specs' }), layout: undefined })
  const rd = d.bake(['adapter', 'approve', '--specs-dir', 'design/specs/'])
  assert.equal(rd.status, 0, rd.stderr)
  assert.deepEqual(d.read().layout, { spec: 'design/specs/{id}/spec.md' })
  assert.equal(d.read().specs_dir, undefined)
  assert.match(rd.stdout, /removed specs_dir: old\/specs/)

  // --specs project with an existing old specs_dir keeps that place.
  const o = world()
  o.write({ ...teamAdapter({ specs_dir: 'old/specs' }), layout: undefined })
  assert.equal(o.bake(['adapter', 'approve', '--specs', 'project']).status, 0)
  assert.deepEqual(o.read().layout, { spec: 'old/specs/{id}/spec.md' })

  // --specs user: no layout and no specs_dir.
  const u = world()
  u.write(teamAdapter({ specs_dir: 'old/specs' }))
  const ru = u.bake(['adapter', 'approve', '--specs', 'user'])
  assert.equal(ru.status, 0, ru.stderr)
  assert.equal(u.read().layout, undefined)
  assert.equal(u.read().specs_dir, undefined)
  assert.match(ru.stdout, /specs: user/)
})

test('A19 (1): a flat repo infers the flat spec and task templates', () => {
  const w = world([
    'README.md',
    'plans/specs/2026-10-01-alpha.md',
    'plans/specs/2026-10-05-beta.md',
    'plans/specs/2026-10-09-gamma.md',
    '.work/2026-10-01-alpha/vs-1-one.md',
    '.work/2026-10-01-alpha/vs-2-two.md',
    '.work/2026-10-05-beta/vs-1-x.md',
    '.work/2026-10-05-beta/notes.md',
    'other/2026-01-01-log.md',
  ])
  const r = w.bake(['adapter', 'infer'])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(w.read().layout, FLAT)
  assert.match(r.stdout, /layout\.spec: plans\/specs\/\{id\}\.md \(3 files\)/)
  assert.match(r.stdout, /other\/\{id\}\.md: 1 files?, not chosen/)
  assert.match(r.stdout, /layout\.tasks: \.work\/\{id\}\/vs-\{n\}-\{slug\}\.md \(3 files\)/)
  assert.deepEqual(validateAdapter(w.read()), [])
})

test('A19 (2): a folder repo infers only layout.spec; tasks and research are the defaults', () => {
  const w = world([
    'design/2026-10-01-alpha/spec.md',
    'design/2026-10-01-alpha/tasks/1-a.md',
    'design/2026-10-01-alpha/tasks/2-b.md',
    'design/2026-10-02-beta/spec.md',
    'design/2026-10-02-beta/research/facts.md',
  ])
  const r = w.bake(['adapter', 'infer'])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(w.read().layout, { spec: 'design/{id}/spec.md' })
  assert.match(r.stdout, /layout\.spec: design\/\{id\}\/spec\.md \(2 files\)/)
})

test('A19 (3)/F11: no dated file means no layout and the reason', () => {
  const w = world(['README.md', 'docs/guide.md', 'notes/b.md'])
  const r = w.bake(['adapter', 'infer'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(w.read().layout, undefined)
  assert.match(r.stdout, /layout: not written: no markdown file or spec\.md folder starts with a date/)
})

test('F11: a tie between templates writes no layout and prints each count', () => {
  const w = world(['a/2026-10-01-x.md', 'a/2026-10-02-y.md', 'b/2026-10-03-z/spec.md', 'b/2026-10-04-w/spec.md'])
  const r = w.bake(['adapter', 'infer'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(w.read().layout, undefined)
  assert.match(r.stdout, /a\/\{id\}\.md: 2 files, not chosen: tie/)
  assert.match(r.stdout, /b\/\{id\}\/spec\.md: 2 files, not chosen: tie/)
})

test('F11: task files with different paths or prefixes leave out layout.tasks only', () => {
  const w = world([
    'plans/specs/2026-10-01-alpha.md',
    'plans/specs/2026-10-05-beta.md',
    '.work/2026-10-01-alpha/vs-1-one.md',
    '.work/2026-10-05-beta/t-1-x.md',
  ])
  const r = w.bake(['adapter', 'infer'])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(w.read().layout, { spec: FLAT.spec })
  assert.match(r.stdout, /layout\.tasks: not written: task files differ in path or prefix/)
  assert.match(r.stdout, /\.work\/\{id\}\/vs-\{n\}-\{slug\}\.md: 1 file/)
  assert.match(r.stdout, /\.work\/\{id\}\/t-\{n\}-\{slug\}\.md: 1 file/)
})

test('F10/F7: bake doctor warns about the old fields layout ignores and shows adapter validation errors', () => {
  const w = world()
  w.write(teamAdapter({ specs_dir: 'old/specs', artifacts: { tasks: '^b' } }))
  const r = w.bake(['doctor'])
  assert.equal(r.status, 0, r.stderr)
  assert.ok(r.stdout.split('\n').includes('adapter: layout이 있어 무시함: specs_dir, artifacts.tasks'), r.stdout)
  assert.match(r.stdout, /specs\s+.*plans\/specs$/m)
  // No layout: no warning.
  const n = world()
  n.write({ ...teamAdapter({ specs_dir: 'old/specs' }), layout: undefined })
  assert.ok(!n.bake(['doctor']).stdout.includes('무시함'))
  // An invalid adapter is not read; doctor names the file, the field and the reason.
  const bad = world()
  bad.write(teamAdapter({ layout: { spec: '../specs/{id}.md' } }))
  const b = bad.bake(['doctor'])
  assert.equal(b.status, 0, b.stderr)
  assert.match(b.stdout, /^adapter: tool\.json: layout\.spec: must not contain a "\.\." segment$/m)
})

test('A19 (4): approve --named writes layout.named; a missing file or a path outside the repo exits 1', () => {
  const w = world(['docs/SPEC.md', 'docs/OTHER.md'])
  w.write({ ...teamAdapter({}), status: 'inferred' })
  const r = w.bake(['adapter', 'approve', '--named', 'main=docs/SPEC.md', '--named', 'other=docs/OTHER.md'])
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.deepEqual(w.read().layout, { ...FLAT, named: { main: 'docs/SPEC.md', other: 'docs/OTHER.md' } })
  // Kept on a later approve and merged with a new alias.
  assert.equal(w.bake(['adapter', 'approve', '--named', 'x=docs/OTHER.md']).status, 0)
  assert.deepEqual(w.read().layout?.named, { main: 'docs/SPEC.md', other: 'docs/OTHER.md', x: 'docs/OTHER.md' })

  for (const bad of ['main=docs/NOPE.md', 'main=../outside.md', 'main=/etc/hosts', 'main=docs', 'main=', '=docs/SPEC.md', 'docs/SPEC.md', 'a:b=docs/SPEC.md']) {
    const before = fs.readFileSync(w.file, 'utf8')
    const b = w.bake(['adapter', 'approve', '--named', bad])
    assert.equal(b.status, 1, bad)
    assert.equal(fs.readFileSync(w.file, 'utf8'), before, bad)
  }

  // No layout: layout.spec is made from the current place (specs_dir), and specs_dir is removed.
  const o = world(['docs/SPEC.md'])
  o.write({ ...teamAdapter({ specs_dir: 'old/specs' }), layout: undefined })
  const ro = o.bake(['adapter', 'approve', '--named', 'main=docs/SPEC.md'])
  assert.equal(ro.status, 0, ro.stdout + ro.stderr)
  assert.deepEqual(o.read().layout, { spec: 'old/specs/{id}/spec.md', named: { main: 'docs/SPEC.md' } })
  assert.equal(o.read().specs_dir, undefined)
})

// spec 2026-11-24 A10 (D9, F11): with an adapter already there, infer only shows a layout draft; approve --layout adds it.
const FLAT_FILES = [
  'plans/specs/2026-10-01-alpha.md',
  'plans/specs/2026-10-05-beta.md',
  '.work/2026-10-01-alpha/vs-1-one.md',
  '.work/2026-10-05-beta/vs-1-x.md',
]

test('A10/D9: infer on an existing adapter without layout prints the draft, notes and approve hint; the file stays', () => {
  const w = world(FLAT_FILES)
  w.write({ ...teamAdapter({ specs_dir: 'old/specs' }), layout: undefined })
  const before = fs.readFileSync(w.file, 'utf8')
  const r = w.bake(['adapter', 'infer'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(fs.readFileSync(w.file, 'utf8'), before)
  assert.ok(r.stdout.includes(JSON.stringify({ layout: FLAT }, null, 2)), r.stdout)
  assert.match(r.stdout, /layout\.spec: plans\/specs\/\{id\}\.md \(2 files\)/)
  assert.match(r.stdout, /layout\.tasks: \.work\/\{id\}\/vs-\{n\}-\{slug\}\.md \(2 files\)/)
  assert.match(r.stdout, /bake adapter approve --layout/)
})

test('A10/D9: approve --layout adds only layout; skill, stage_map and every other field stay the same', () => {
  const w = world(FLAT_FILES)
  const cur = { ...teamAdapter({ specs_dir: 'old/specs', artifacts: { spec: '^old/a$' } }), layout: undefined }
  w.write(cur)
  const r = w.bake(['adapter', 'approve', '--layout'])
  assert.equal(r.status, 0, r.stdout + r.stderr)
  const a = w.read()
  assert.deepEqual(a.layout, FLAT)
  const { layout: _l, ...rest } = a
  assert.deepEqual(rest, JSON.parse(JSON.stringify(cur)))
  assert.equal(a.skill, 'team-flow')
  assert.match(r.stdout, /layout\.spec: plans\/specs\/\{id\}\.md/)
})

test('A10/F11: infer and approve --layout leave the file as it is when the layout cannot be inferred', () => {
  for (const files of [['README.md', 'docs/guide.md'], ['a/2026-10-01-x.md', 'a/2026-10-02-y.md', 'b/2026-10-03-z/spec.md', 'b/2026-10-04-w/spec.md']]) {
    const w = world(files)
    w.write({ ...teamAdapter({}), layout: undefined })
    const before = fs.readFileSync(w.file, 'utf8')
    const i = w.bake(['adapter', 'infer'])
    assert.equal(i.status, 0, i.stderr)
    assert.match(i.stdout, /layout: not written/)
    assert.doesNotMatch(i.stdout, /approve --layout/)
    assert.equal(fs.readFileSync(w.file, 'utf8'), before)
    const r = w.bake(['adapter', 'approve', '--layout'])
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.match(r.stdout + r.stderr, /layout: not written/)
    assert.equal(fs.readFileSync(w.file, 'utf8'), before)
  }
})

test('D9: approve --layout does not replace a layout that is already there', () => {
  const w = world(FLAT_FILES)
  w.write(teamAdapter({ layout: { spec: 'design/{id}/spec.md' } }))
  const before = fs.readFileSync(w.file, 'utf8')
  const r = w.bake(['adapter', 'approve', '--layout'])
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.equal(fs.readFileSync(w.file, 'utf8'), before)
})
