// D92: a repository without `origin` is pointed to by `match.path`, the absolute path of its main worktree.
// Before D92 `bake adapter approve` wrote an adapter with no `match` there, and no repository ever selected it
// (docs/acceptance.md A140: `bake verify` failed with "no verify.command").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { builtinAdapter, selectAdapter, validateAdapter } from '../lib/adapter.ts'
import type { Adapter } from '../lib/types.ts'

const ROOT = path.resolve(import.meta.dirname, '..')

function world() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-noremote-')))
  const home = path.join(dir, 'user')
  const bakeHome = path.join(home, '.bake')
  const repo = path.join(dir, 'todo')
  fs.mkdirSync(repo, { recursive: true })
  fs.mkdirSync(home, { recursive: true })
  spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: repo })
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ scripts: { test: 'node --test' } }))
  const env = { HOME: home, BAKE_HOME: bakeHome, BAKE_NO_NOTIFY: '1', BAKE_NO_LAUNCHCTL: '1' }
  const bake = (args: string[], cwd = repo) => {
    const e: Record<string, string | undefined> = { ...process.env, ...env }
    delete e.BAKE_ADAPTERS_DIR
    return spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd, encoding: 'utf8', env: e as NodeJS.ProcessEnv })
  }
  const file = path.join(bakeHome, 'adapters', 'todo.json')
  const read = (): Adapter => JSON.parse(fs.readFileSync(file, 'utf8'))
  return { dir, repo, bake, file, read }
}

test('D92: infer and approve in a repository without origin write match.path, and the repository selects it', () => {
  const w = world()
  assert.equal(w.bake(['adapter', 'infer']).status, 0)
  assert.deepEqual(w.read().match, { path: w.repo })
  const r = w.bake(['adapter', 'approve', '--verify'])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(w.read().match, { path: w.repo })
  const show = w.bake(['adapter', 'show'])
  assert.equal(show.status, 0, show.stderr)
  assert.equal(JSON.parse(show.stdout).verify.command, 'npm test')
  // A worktree of the same repository selects it too: match.path is the main worktree.
  const wt = path.join(w.dir, 'todo-wt')
  spawnSync('git', ['commit', '-q', '--allow-empty', '-m', 'x'], { cwd: w.repo, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } })
  assert.equal(spawnSync('git', ['worktree', 'add', '-q', wt], { cwd: w.repo }).status, 0)
  assert.equal(JSON.parse(w.bake(['adapter', 'show'], wt).stdout).project, 'todo')
})

test('D92: approve adds match.path to an adapter an older bake wrote without match', () => {
  const w = world()
  assert.equal(w.bake(['adapter', 'infer']).status, 0)
  const { match: _gone, ...old } = w.read()
  fs.writeFileSync(w.file, JSON.stringify(old, null, 2))
  assert.match(w.bake(['adapter', 'show']).stdout, /^no adapter for todo/)
  assert.equal(w.bake(['adapter', 'approve', '--verify']).status, 0)
  assert.deepEqual(w.read().match, { path: w.repo })
  assert.equal(JSON.parse(w.bake(['adapter', 'show']).stdout).project, 'todo')
})

test('D92: selectAdapter picks match.path by the main worktree, remote patterns first', () => {
  const byPath = { ...builtinAdapter('a'), match: { path: '/w/a' } }
  const byRemote = { ...builtinAdapter('b'), match: { remote: 'github.com/me/b' } }
  assert.equal(selectAdapter([byPath, byRemote], { remote: null, mainWorktree: '/w/a' }), byPath)
  assert.equal(selectAdapter([byPath, byRemote], { remote: null, mainWorktree: '/w/a/' }), byPath)
  assert.equal(selectAdapter([byPath, byRemote], { remote: null, mainWorktree: '/w/other' }), null)
  assert.equal(selectAdapter([byPath, byRemote], { remote: 'git@github.com:me/b.git', mainWorktree: '/w/a' }), byRemote)
  assert.equal(selectAdapter([byPath], { remote: 'git@github.com:me/b.git', mainWorktree: '/w/a' }), byPath)
})

test('D92: match needs remote or an absolute path', () => {
  const v = (match: unknown) => validateAdapter({ ...builtinAdapter('a'), match }).map((e) => e.path)
  assert.deepEqual(v({ path: '/w/a' }), [])
  assert.deepEqual(v({ remote: 'x' }), [])
  assert.deepEqual(v({ remote: 'x', path: '/w/a' }), [])
  assert.deepEqual(v({}), ['match'])
  assert.deepEqual(v({ path: 'w/a' }), ['match.path'])
  assert.deepEqual(v({ path: 3 }), ['match.path'])
  assert.deepEqual(v({ remote: 3 }), ['match.remote'])
})
