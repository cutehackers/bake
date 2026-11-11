// D77: which settings layer decides whether bake@bake is on, and the doctor lines that say so.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pluginEnabled } from '../lib/plugins.ts'
import { readPluginLayers, worktreeIncludeMissing } from '../lib/node/plugins.ts'

const on = { enabledPlugins: { 'bake@bake': true } }
const off = { enabledPlugins: { 'bake@bake': false } }

test('pluginEnabled: local beats project beats user', () => {
  assert.deepEqual(pluginEnabled({ user: on, project: off }), { enabled: false, layer: 'project' })
  assert.deepEqual(pluginEnabled({ user: on, project: off, local: on }), { enabled: true, layer: 'local' })
  assert.deepEqual(pluginEnabled({ user: off, project: on }), { enabled: true, layer: 'project' })
  assert.deepEqual(pluginEnabled({ user: on }), { enabled: true, layer: 'user' })
})

test('pluginEnabled: a layer that does not list bake@bake is skipped, none listed is unset', () => {
  assert.deepEqual(pluginEnabled({ user: on, project: { enabledPlugins: {} }, local: { enabledPlugins: { 'other@x': false } } }), { enabled: true, layer: 'user' })
  assert.deepEqual(pluginEnabled({}), { enabled: null, layer: null })
  assert.deepEqual(pluginEnabled({ user: null, project: 'x', local: { enabledPlugins: 5 } }), { enabled: null, layer: null })
  // Only booleans count.
  assert.deepEqual(pluginEnabled({ user: { enabledPlugins: { 'bake@bake': 'no' } } }), { enabled: null, layer: null })
})

test('readPluginLayers reads the three settings files and never writes', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-plugins-'))
  const repo = path.join(d, 'repo')
  const cfg = path.join(d, 'cfg')
  fs.mkdirSync(path.join(repo, '.claude'), { recursive: true })
  fs.mkdirSync(cfg)
  fs.writeFileSync(path.join(repo, '.claude', 'settings.json'), JSON.stringify(off))
  fs.writeFileSync(path.join(repo, '.claude', 'settings.local.json'), '{ not json')
  fs.writeFileSync(path.join(cfg, 'settings.json'), JSON.stringify(on))
  const before = fs.readdirSync(path.join(repo, '.claude')).sort()
  const layers = readPluginLayers(repo, cfg)
  assert.deepEqual(layers.project, off)
  assert.deepEqual(layers.user, on)
  assert.equal(layers.local, null)
  assert.deepEqual(pluginEnabled(layers), { enabled: false, layer: 'project' })
  assert.deepEqual(fs.readdirSync(path.join(repo, '.claude')).sort(), before)
  assert.deepEqual(readPluginLayers(null, cfg).project, null)
})

test('worktreeIncludeMissing: true only when .worktreeinclude exists and lacks the local settings file', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-wti-'))
  assert.equal(worktreeIncludeMissing(d), false)
  fs.writeFileSync(path.join(d, '.worktreeinclude'), 'config/dev.json\n')
  assert.equal(worktreeIncludeMissing(d), true)
  fs.writeFileSync(path.join(d, '.worktreeinclude'), '# local\n.claude/settings.local.json\n')
  assert.equal(worktreeIncludeMissing(d), false)
})
