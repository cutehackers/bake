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
  const r = spawnSync('node', [path.join(ROOT, 'hooks', 'setup-refresh.ts')], { input: '{}', encoding: 'utf8', env: { ...process.env, BAKE_HOME: home, CLAUDE_PLUGIN_ROOT: ROOT } })
  assert.equal(r.status, 0)
  assert.equal(r.stdout, '')
  assert.deepEqual(JSON.parse(fs.readFileSync(a, 'utf8')).layout, { spec: 'docs/specs/{id}/spec.md' })
})
