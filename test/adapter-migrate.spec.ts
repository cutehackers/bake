// spec 2026-11-12 D13: when a new version loads, adapters move their spec location from `specs_dir` to `layout`
// by themselves, so `layout` is the only place that states it. Only lossless moves happen.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { migrateLocation } from '../lib/speclayout.ts'
import { migrateAdapterFiles } from '../lib/node/project.ts'
import type { Adapter } from '../lib/types.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const base = { project: 'p', match: { remote: 'x' }, status: 'approved', stage_map: [] } as unknown as Adapter

test('D13 migrateLocation moves specs_dir into layout.spec and nothing else', () => {
  const m = migrateLocation({ ...base, specs_dir: 'docs/specs' })
  assert.ok(m)
  assert.deepEqual(m!.next.layout, { spec: 'docs/specs/{id}/spec.md' })
  assert.equal(m!.next.specs_dir, undefined)
  assert.deepEqual(m!.changes, ['specs_dir: docs/specs -> layout.spec: docs/specs/{id}/spec.md'])
  // Trailing slash and ./ are normalized; the rest of the adapter is kept as is.
  assert.deepEqual(migrateLocation({ ...base, specs_dir: './design/specs/' })!.next.layout, { spec: 'design/specs/{id}/spec.md' })
  assert.equal(migrateLocation({ ...base, specs_dir: 'docs/specs', verify: { command: 'x', approved: true } })!.next.verify?.command, 'x')
})

test('D13 migrateLocation leaves adapters it cannot move without loss', () => {
  assert.equal(migrateLocation(base), null) // nothing to move
  assert.equal(migrateLocation({ ...base, layout: { spec: 'a/{id}.md' } }), null) // already layout
  assert.equal(migrateLocation({ ...base, specs_dir: 'docs/specs', layout: { spec: 'a/{id}.md' } }), null) // layout wins already (D9)
  assert.equal(migrateLocation({ ...base, specs_dir: 'docs/specs', artifacts: { spec: '^x$' } }), null) // a layout would silence artifacts
  assert.equal(migrateLocation({ ...base, specs_dir: '/abs/specs' }), null) // a layout template cannot be absolute
  assert.equal(migrateLocation({ ...base, specs_dir: '../out' }), null)
  assert.equal(migrateLocation({ ...base, specs_dir: 'docs\\specs' }), null) // a backslash is a file name character here
  assert.equal(migrateLocation({ ...base, specs_dir: 'docs/specs', skill: 'team-flow' }), null) // a project skill's files are elsewhere
  // D93: no fixed folder: the template would make the whole repository the edit scope.
  for (const d of ['.', './', './.', './/', '././']) assert.equal(migrateLocation({ ...base, specs_dir: d }), null, d)
})

test('D13 migrateAdapterFiles rewrites only adapters that move, atomically, and reports them', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-migrate-'))
  const a = path.join(dir, 'a.json')
  const b = path.join(dir, 'b.json')
  const c = path.join(dir, 'c.json')
  fs.writeFileSync(a, JSON.stringify({ ...base, project: 'a', specs_dir: 'docs/specs' }, null, 2) + '\n')
  const bText = JSON.stringify({ ...base, project: 'b' }, null, 2) + '\n'
  fs.writeFileSync(b, bText)
  fs.writeFileSync(c, '{ not json')
  const before = fs.statSync(b).mtimeMs
  const r = migrateAdapterFiles(dir)
  assert.deepEqual(r.map((x) => path.basename(x.file)), ['a.json'])
  const next = JSON.parse(fs.readFileSync(a, 'utf8'))
  assert.deepEqual(next.layout, { spec: 'docs/specs/{id}/spec.md' })
  assert.equal(next.specs_dir, undefined)
  assert.equal(fs.readFileSync(b, 'utf8'), bText)
  assert.equal(fs.statSync(b).mtimeMs, before)
  assert.equal(fs.readFileSync(c, 'utf8'), '{ not json')
  assert.deepEqual(fs.readdirSync(dir).sort(), ['a.json', 'b.json', 'c.json'])
  // Running again changes nothing.
  assert.deepEqual(migrateAdapterFiles(dir), [])
})

test('D13 setup.refresh migrates adapters on session start, silently, even before bake setup', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-migrate-home-'))
  fs.mkdirSync(path.join(home, 'adapters'))
  const a = path.join(home, 'adapters', 'a.json')
  fs.writeFileSync(a, JSON.stringify({ ...base, project: 'a', specs_dir: 'docs/specs' }))
  const env: NodeJS.ProcessEnv = { ...process.env, BAKE_HOME: home, CLAUDE_PLUGIN_ROOT: ROOT }
  delete env.BAKE_ADAPTERS_DIR
  delete env.BAKE_DEV
  const r = spawnSync('node', [path.join(ROOT, 'hooks', 'setup-refresh.ts')], { input: '{}', encoding: 'utf8', env })
  assert.equal(r.status, 0)
  assert.equal(r.stdout, '')
  assert.deepEqual(JSON.parse(fs.readFileSync(a, 'utf8')).layout, { spec: 'docs/specs/{id}/spec.md' })
})

// Review 2026-11-12 (blocking): every place that locates spec files reads one function, so a moved adapter
// behaves exactly as before. These compare the old adapter with its moved form, field by field.
import { artifactPatterns, layoutRoots, specLocation } from '../lib/speclayout.ts'
const where = { repo: '/repo', homeSpecs: '/home/p/specs' }
const cases: Adapter[] = [
  { ...base, specs_dir: 'docs/specs' },
  { ...base, specs_dir: './design/specs/' },
  { ...base, specs_dir: 'docs/specs', skill: 'bake' },
]
test('D13 a moved adapter locates specs, tasks, research, edit roots and artifacts exactly as before', () => {
  for (const before of cases) {
    const after = migrateLocation(before)!.next
    assert.deepEqual(specLocation(after, '2026-11-12-x', where), specLocation(before, '2026-11-12-x', where), JSON.stringify(before))
    assert.deepEqual(layoutRoots(after, where), layoutRoots(before, where))
    assert.deepEqual(artifactPatterns(after), artifactPatterns(before))
  }
  assert.deepEqual(specLocation(cases[0], '2026-11-12-x', where), { spec: '/repo/docs/specs/2026-11-12-x/spec.md', tasks: '/repo/docs/specs/2026-11-12-x/tasks', research: '/repo/docs/specs/2026-11-12-x/research' })
  assert.deepEqual(layoutRoots(cases[0], where), ['/repo/docs/specs'])
})

test('specLocation and layoutRoots follow a flat layout and the home default', () => {
  const flat = { ...base, skill: 'team-flow', layout: { spec: 'docs/design/specs/{id}.md', tasks: '.tasks/{id}/vs-{n}-{slug}.md' } } as Adapter
  assert.deepEqual(specLocation(flat, '2026-11-12-x', where), { spec: '/repo/docs/design/specs/2026-11-12-x.md', tasks: '/repo/.tasks/2026-11-12-x', research: null })
  assert.deepEqual(layoutRoots(flat, where).sort(), ['/repo/.tasks', '/repo/docs/design/specs'])
  assert.deepEqual(specLocation(base, '2026-11-12-x', where)!.spec, '/home/p/specs/2026-11-12-x/spec.md')
  assert.deepEqual(layoutRoots(base, where), ['/home/p/specs'])
  // A repository template with no known repository: unknown, never a guess.
  assert.equal(specLocation(flat, '2026-11-12-x', { repo: null, homeSpecs: '/home/p/specs' }), null)
  // Artifact regexes come from a layout only for a project skill (main:D68); /bake knows its spec from the task record.
  assert.deepEqual(artifactPatterns({ ...flat, skill: undefined }), {})
  assert.ok(artifactPatterns(flat).spec)
})

// Review note (2026-11-12): a `bake dev` session loads this checkout while an older version stays installed. The
// older version does not know `layout`, so the move waits for the installed version (BAKE_DEV marks a dev session).
test('D13 setup.refresh does not move adapters in a bake dev session', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-migrate-dev-'))
  fs.mkdirSync(path.join(home, 'adapters'))
  const a = path.join(home, 'adapters', 'a.json')
  const text = JSON.stringify({ ...base, project: 'a', specs_dir: 'docs/specs' })
  fs.writeFileSync(a, text)
  const env: NodeJS.ProcessEnv = { ...process.env, BAKE_HOME: home, CLAUDE_PLUGIN_ROOT: ROOT, BAKE_DEV: '1' }
  delete env.BAKE_ADAPTERS_DIR
  const r = spawnSync('node', [path.join(ROOT, 'hooks', 'setup-refresh.ts')], { input: '{}', encoding: 'utf8', env })
  assert.equal(r.status, 0)
  assert.equal(fs.readFileSync(a, 'utf8'), text)
})

test('D13 adapters that do not move stay byte for byte on disk', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-migrate-keep-'))
  const keep: Record<string, string> = {
    'layout.json': JSON.stringify({ ...base, project: 'l', specs_dir: 'docs/specs', layout: { spec: 'a/{id}.md' } }, null, 2),
    'artifacts.json': JSON.stringify({ ...base, project: 'r', specs_dir: 'docs/specs', artifacts: { spec: '^x$' } }, null, 2),
    'abs.json': JSON.stringify({ ...base, project: 'b', specs_dir: '/abs/specs' }, null, 2),
    'up.json': JSON.stringify({ ...base, project: 'u', specs_dir: '../out' }, null, 2),
    'team-flow.json': JSON.stringify({ ...base, project: 's', skill: 'team-flow', specs_dir: 'docs/specs' }, null, 2),
  }
  for (const [n, t] of Object.entries(keep)) fs.writeFileSync(path.join(dir, n), t)
  assert.deepEqual(migrateAdapterFiles(dir), [])
  for (const [n, t] of Object.entries(keep)) assert.equal(fs.readFileSync(path.join(dir, n), 'utf8'), t, n)
})
