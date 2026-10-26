// bake doctor output: version first, aligned labels, paths under the home folder shortened to ~.
// The skills read `no adapter: /bake` from it, so that text stays.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { doctorText } from '../lib/node/commands/f0.ts'

const ROOT = path.resolve(import.meta.dirname, '..')

test('doctor text: version first, two groups, aligned labels, ~ paths', () => {
  const text = doctorText(
    {
      version: '0.3.0',
      root: '/Users/me/.claude/plugins/cache/bake/bake/0.3.0',
      home: '/Users/me/.bake',
      writable: true,
      node: 'v26.10.0',
      launcher: '/Users/me/.bake/bin/bake',
      project: 'my-app',
      adapter: null,
      skill: 'bake',
      remote: 'git@github.com:acme/my-app.git',
      launchd: 'loaded',
      specs: '/Users/me/work/my-app/docs/specs',
    },
    '/Users/me',
  )
  assert.equal(
    text,
    [
      'bake 0.3.0',
      '',
      '  plugin     ~/.claude/plugins/cache/bake/bake/0.3.0',
      '  data       ~/.bake (writable)',
      '  node       v26.10.0',
      '  setup      done (~/.bake/bin/bake)',
      '',
      '  project    my-app (no adapter: /bake)',
      '  skill      bake',
      '  remote     git@github.com:acme/my-app.git',
      '  launchd    loaded',
      '  specs      ~/work/my-app/docs/specs',
    ].join('\n'),
  )
})

test('doctor text: problems and an adapter keep their wording', () => {
  const text = doctorText(
    {
      version: '0.3.0',
      root: '/opt/bake',
      home: '/data/bake',
      writable: false,
      node: 'v26.10.0',
      launcher: null,
      project: 'my-app',
      adapter: 'my-app.json',
      skill: 'flow',
      remote: null,
      launchd: 'n/a',
      specs: '/data/bake/my-app/specs',
    },
    '/Users/me',
  )
  assert.match(text, /^ {2}data {7}\/data\/bake \(NOT writable\)$/m)
  assert.match(text, /^ {2}setup {6}not yet: run \/bake-setup or bake setup$/m)
  assert.match(text, /^ {2}project {4}my-app \(adapter my-app\.json\)$/m)
  assert.match(text, /^ {2}remote {5}none$/m)
  // A path that only starts with the home folder's name is not shortened.
  assert.equal(doctorText({ version: '1', root: '/Users/meow/x', home: '/Users/me', writable: true, node: 'v', launcher: null, project: 'p', adapter: null, skill: 'bake', remote: null, launchd: 'n/a', specs: '/Users/me' }, '/Users/me').split('\n')[2], '  plugin     /Users/meow/x')
})

test('bake doctor prints the plugin version on its first line', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-doctor-'))
  const r = spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'doctor'], { cwd: home, encoding: 'utf8', env: { ...process.env, BAKE_HOME: home } })
  assert.equal(r.status, 0, r.stderr)
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).version
  assert.equal(r.stdout.split('\n')[0], `bake ${version}`)
  assert.match(r.stdout, /no adapter: \/bake/)
})
