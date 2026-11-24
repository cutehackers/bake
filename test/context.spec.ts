// spec 2026-11-24-arch-restructure A3, A4: resolveContext from probe facts, the D4 input rules, and repoFor.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { adaptersDirFor, dirnamePath, homeFor, joinPath, mainRepoOf, normalizePath, projectDirs, projectNames, repoFor, repoForStat, resolveContext, resolvePath, unattendedKey } from '../lib/context.ts'
import type { ContextFacts, EnvFacts } from '../lib/context.ts'
import { projectDirs as nodeProjectDirs } from '../lib/node/home.ts'
import { probeCwd, probeKey, readAdapters, statOrNull } from '../lib/node/probe.ts'
import { resolveProject, resolveProjectByKey } from '../lib/node/project.ts'
import { projectFor } from '../lib/node/projectfor.ts'
import { CliError } from '../lib/node/cli.ts'
import type { Args } from '../lib/node/cli.ts'
import { builtinAdapter } from '../lib/adapter.ts'
import type { Adapter } from '../lib/types.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const fixture = (name: string): Adapter => JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'adapters', name), 'utf8'))
const TEAM = fixture('team-app.json')

function facts(over: Partial<ContextFacts> = {}): ContextFacts {
  return {
    cwd: '/w/repo-wt',
    base: '/w',
    env: { BAKE_HOME: '/h', HOME: '/u' },
    git: { remote: TEAM.match!.remote!.replace('*', 'x'), commonDir: '/w/repo/.git', topLevel: '/w/repo-wt' },
    adapters: [{ file: '/h/adapters/team-app.json', adapter: TEAM }],
    ...over,
  }
}

function withEnv<T>(env: Record<string, string | undefined>, fn: () => T): T {
  const saved: Record<string, string | undefined> = {}
  for (const k of Object.keys(env)) {
    saved[k] = process.env[k]
    if (env[k] === undefined) delete process.env[k]
    else process.env[k] = env[k]
  }
  try {
    return fn()
  } finally {
    for (const k of Object.keys(saved)) {
      if (saved[k] === undefined) delete process.env[k]
      else process.env[k] = saved[k]
    }
  }
}

test('path rules match node path.resolve, join and dirname', () => {
  for (const p of ['/a/b', '/a/b/', '/a/./b/../c', '/', '//a//b', '/a/..', '/..']) assert.equal(normalizePath(p), path.resolve(p), p)
  for (const [b, p] of [
    ['/w', 'rel'],
    ['/w/x', '../y/'],
    ['/w', '/abs/./z'],
    ['/w', './h '],
  ])
    assert.equal(resolvePath(b, p), path.resolve(b, p))
  for (const [a, b] of [
    ['/h', 'adapters'],
    ['/h/', 'k'],
    ['/', 'k'],
    ['', '.bake'],
    ['/h', '../k'],
  ])
    assert.equal(joinPath(a, b), path.join(a, b))
  for (const p of ['/a/b/.git', '/a/b/.git/', '/a', '/']) assert.equal(dirnamePath(p), path.dirname(p))
})

test('projectDirs gives the same folders as lib/node/home.ts', () => {
  for (const [k, h] of [
    ['team-app', '/h'],
    ['x', '/h/'],
    ['k', '/'],
  ])
    assert.deepEqual(projectDirs(k, h), nodeProjectDirs(k, h))
})

test('resolveContext by cwd: adapter by remote, key, main checkout, toplevel, folders', () => {
  const c = resolveContext(facts())!
  assert.equal(c.home, '/h')
  assert.equal(c.key, TEAM.project)
  assert.equal(c.selected, TEAM)
  assert.equal(c.selectedFile, '/h/adapters/team-app.json')
  assert.equal(c.cwd, '/w/repo-wt')
  assert.equal(c.cwdTop, '/w/repo-wt')
  assert.equal(c.mainRepo, '/w/repo')
  assert.equal(c.dirs.root, `/h/${TEAM.project}`)
  assert.equal(c.dirs.tasks, `/h/${TEAM.project}/tasks`)
  assert.ok(c.adapter.stage_map.length >= TEAM.stage_map.length)
})

test('F1: outside git the key is the cwd folder name and the roots are null', () => {
  const c = resolveContext(facts({ cwd: '/w/My Folder', git: null }))!
  assert.equal(c.key, 'My-Folder')
  assert.equal(c.cwdTop, null)
  assert.equal(c.mainRepo, null)
  assert.equal(c.remote, null)
  assert.equal(c.selected, null)
  assert.deepEqual(c.adapter, builtinAdapter('My-Folder'))
})

test('F7: no adapters gives the built-in /bake adapter and the remote repo name as key', () => {
  const c = resolveContext(facts({ adapters: [], git: { remote: 'git@github.com:o/some-repo.git', commonDir: '/w/r/.git', topLevel: '/w/r' } }))!
  assert.equal(c.key, 'some-repo')
  assert.equal(c.selected, null)
  assert.deepEqual(c.adapter, builtinAdapter('some-repo'))
})

test('D4 input rules: home, adapters dir, main checkout, unattended key, project names', () => {
  // (1) BAKE_HOME made absolute against base; blank falls back to HOME/.bake.
  assert.equal(homeFor({ BAKE_HOME: 'rel/h' }, '/w'), '/w/rel/h')
  assert.equal(homeFor({ BAKE_HOME: '/h/' }, '/w'), '/h')
  assert.equal(homeFor({ BAKE_HOME: '  ', HOME: '/u' }, '/w'), '/u/.bake')
  assert.equal(homeFor({ HOME: '/u' }, '/w'), '/u/.bake')
  // (2) relative BAKE_ADAPTERS_DIR against base.
  assert.equal(adaptersDirFor({ BAKE_HOME: '/h', BAKE_ADAPTERS_DIR: 'ad' }, '/w'), '/w/ad')
  assert.equal(adaptersDirFor({ BAKE_HOME: '/h' }, '/w'), '/h/adapters')
  // (3) parent of the common dir, null outside git.
  assert.equal(mainRepoOf({ remote: null, commonDir: '/w/r/.git/', topLevel: null }), '/w/r')
  assert.equal(mainRepoOf(null), null)
  // (4) BAKE_PROJECT names the unattended session's project.
  assert.equal(unattendedKey({ BAKE_PROJECT: ' p ' }), 'p')
  assert.equal(unattendedKey({ BAKE_PROJECT: '' }), null)
  assert.equal(unattendedKey({}), null)
  // floor: the adapters folder is not a project.
  assert.deepEqual(projectNames(['a', 'adapters', 'b']), ['a', 'b'])
})

test('A3: facts as mod sees them (HOME only, relative adapters dir) give node context', () => {
  const nodeEnv: EnvFacts = { HOME: '/u', BAKE_ADAPTERS_DIR: 'ad' }
  const modEnv: EnvFacts = { HOME: '/u', BAKE_HOME: '', BAKE_ADAPTERS_DIR: 'ad', BAKE_PROJECT: undefined }
  const a = resolveContext(facts({ env: nodeEnv }))!
  const b = resolveContext(facts({ env: modEnv }))!
  assert.deepEqual(a, b)
  assert.equal(a.home, '/u/.bake')
})

test('resolveContext by key: adapter by project, recorded repo, remote', () => {
  const withRepo = resolveContext(
    facts({ key: TEAM.project, cwd: '/p', git: { remote: 'git@x:o/r.git', commonDir: null, topLevel: null }, project: { meta: { repo: '/w/repo', remote: 'old' }, repoPresent: true } }),
  )!
  assert.equal(withRepo.selected, TEAM)
  assert.equal(withRepo.cwd, '/w/repo')
  assert.equal(withRepo.cwdTop, '/w/repo')
  assert.equal(withRepo.mainRepo, '/w/repo')
  assert.equal(withRepo.remote, 'git@x:o/r.git')
  // Repo gone: process cwd, the recorded remote.
  const gone = resolveContext(facts({ key: 'other', cwd: '/p', git: null, project: { meta: { repo: '/gone', remote: 'git@x:o/r.git' }, repoPresent: false } }))!
  assert.equal(gone.cwd, '/p')
  assert.equal(gone.mainRepo, null)
  assert.equal(gone.remote, 'git@x:o/r.git')
  assert.equal(gone.selected, null)
  assert.equal(gone.key, 'other')
  // Nothing known: null.
  assert.equal(resolveContext(facts({ key: 'nothing', git: null, project: { meta: null, repoPresent: false } })), null)
})

test('A4: repoFor picks the recorded repo, then cwdTop, then mainRepo; a null stat skips the record', async () => {
  const ctx = { cwdTop: '/w/wt', mainRepo: '/w/main' }
  assert.equal(repoFor(ctx, '/rec', 1), '/rec')
  assert.equal(repoFor(ctx, '/rec', null), '/w/wt')
  assert.equal(repoFor(ctx, null, null), '/w/wt')
  assert.equal(repoFor({ cwdTop: null, mainRepo: '/w/main' }, '/rec', null), '/w/main')
  assert.equal(repoFor({ cwdTop: null, mainRepo: null }, undefined, null), null)
  assert.equal(await repoForStat(ctx, '/rec', async () => 5), '/rec')
  assert.equal(await repoForStat(ctx, '/rec', async () => null), '/w/wt')
  // F9: a permission error is null too.
  assert.equal(
    await repoForStat(ctx, '/rec', async () => {
      throw Object.assign(new Error('denied'), { code: 'EACCES' })
    }),
    '/w/wt',
  )
})

test('probe: broken and invalid adapter files are skipped, a missing folder is empty, statOrNull', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-ctx-'))
  const ad = path.join(dir, 'adapters')
  fs.mkdirSync(ad)
  fs.copyFileSync(path.join(ROOT, 'test', 'fixtures', 'adapters', 'team-app.json'), path.join(ad, 'b.json'))
  fs.writeFileSync(path.join(ad, 'a.json'), '{ broken')
  fs.writeFileSync(path.join(ad, 'c.json'), JSON.stringify({ project: 'x' }))
  fs.writeFileSync(path.join(ad, 'd.json.tmp'), '{}')
  const got = readAdapters(ad)
  assert.deepEqual(
    got.map((l) => l.file),
    [path.join(ad, 'b.json')],
  )
  assert.deepEqual(readAdapters(path.join(dir, 'none')), [])
  assert.equal(statOrNull(path.join(dir, 'none')), null)
  assert.equal(typeof statOrNull(ad), 'number')
})

function repo(remote: string | null) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-ctx-')))
  const home = path.join(dir, 'home')
  const r = path.join(dir, 'repo')
  fs.mkdirSync(r)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: r, encoding: 'utf8' })
  g('init', '-q')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  if (remote) g('remote', 'add', 'origin', remote)
  fs.writeFileSync(path.join(r, 'a.txt'), 'a')
  g('add', '.')
  g('commit', '-qm', 'init')
  fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
  return { dir, home, repo: r, git: g }
}

test('resolveProject wraps resolveContext: worktree cwd, main checkout, adapter by remote', () => {
  const s = repo('git@github.com:acme/team-app.git')
  fs.copyFileSync(path.join(ROOT, 'test', 'fixtures', 'adapters', 'team-app.json'), path.join(s.home, 'adapters', 'team-app.json'))
  const wt = path.join(s.dir, 'wt')
  s.git('worktree', 'add', '-q', wt, '-b', 'feat')
  withEnv({ BAKE_HOME: s.home, BAKE_ADAPTERS_DIR: undefined, BAKE_PROJECT: undefined }, () => {
    const facts = probeCwd(wt)
    assert.equal(facts.git?.topLevel, wt)
    const p = resolveProject(wt)
    const c = resolveContext(facts)!
    assert.equal(p.key, c.key)
    assert.equal(p.key, TEAM.project)
    assert.equal(p.repoRoot, wt)
    assert.equal(p.mainWorktree, s.repo)
    assert.equal(p.remote, 'git@github.com:acme/team-app.git')
    assert.equal(p.selectedFile, path.join(s.home, 'adapters', 'team-app.json'))
    assert.deepEqual(p.dirs, nodeProjectDirs(TEAM.project, s.home))
  })
})

test('resolveProject outside git and with a broken adapters folder still gives a context', () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-ctx-')))
  const plain = path.join(dir, 'plain dir')
  fs.mkdirSync(plain)
  const adFile = path.join(dir, 'not-a-dir')
  fs.writeFileSync(adFile, 'x')
  withEnv({ BAKE_HOME: path.join(dir, 'home'), BAKE_ADAPTERS_DIR: adFile, BAKE_PROJECT: undefined }, () => {
    assert.equal(probeCwd(plain).git, null)
    const p = resolveProject(plain)
    assert.equal(p.key, 'plain-dir')
    assert.equal(p.repoRoot, null)
    assert.equal(p.mainWorktree, null)
    assert.equal(p.selected, null)
    assert.deepEqual(p.adapter, builtinAdapter('plain-dir'))
  })
})

test('resolveProjectByKey wraps resolveContext: project.json repo and its remote', () => {
  const s = repo('git@github.com:acme/thing.git')
  withEnv({ BAKE_HOME: s.home, BAKE_ADAPTERS_DIR: undefined }, () => {
    assert.equal(resolveProjectByKey('thing'), null)
    fs.mkdirSync(path.join(s.home, 'thing'), { recursive: true })
    fs.writeFileSync(path.join(s.home, 'thing', 'project.json'), JSON.stringify({ repo: s.repo, remote: 'old' }))
    const f = probeKey('thing')
    assert.equal(f.project?.repoPresent, true)
    const p = resolveProjectByKey('thing')!
    assert.equal(p.cwd, s.repo)
    assert.equal(p.repoRoot, s.repo)
    assert.equal(p.mainWorktree, s.repo)
    assert.equal(p.remote, 'git@github.com:acme/thing.git')
    fs.writeFileSync(path.join(s.home, 'thing', 'project.json'), JSON.stringify({ repo: path.join(s.dir, 'gone'), remote: 'git@github.com:acme/thing.git' }))
    const moved = resolveProjectByKey('thing')!
    assert.equal(moved.cwd, process.cwd())
    assert.equal(moved.mainWorktree, null)
    assert.equal(moved.remote, 'git@github.com:acme/thing.git')
  })
})

function inDir<T>(dir: string, fn: () => T): T {
  const saved = process.cwd()
  process.chdir(dir)
  try {
    return fn()
  } finally {
    process.chdir(saved)
  }
}

const args = (flags: Record<string, string> = {}): Args => ({ _: [], flags, multi: {} })

test('D15: projectFor takes --project, then the current folder, and remembers the folder project', () => {
  const s = repo('git@github.com:acme/here.git')
  const other = repo('git@github.com:acme/there.git')
  withEnv({ BAKE_HOME: s.home, BAKE_ADAPTERS_DIR: undefined, BAKE_PROJECT: undefined, BAKE_HEADLESS: undefined }, () => {
    const here = inDir(s.repo, () => projectFor(args()))
    assert.equal(here.key, 'here')
    assert.equal(JSON.parse(fs.readFileSync(path.join(s.home, 'here', 'project.json'), 'utf8')).repo, s.repo)
    // remember: false leaves project.json unwritten (retro candidates).
    const there = inDir(other.repo, () => projectFor(args(), { remember: false }))
    assert.equal(there.key, 'there')
    assert.equal(fs.existsSync(path.join(s.home, 'there', 'project.json')), false)
    // --project wins over the folder.
    assert.equal(inDir(other.repo, () => projectFor(args({ project: 'here' }))).key, 'here')
    assert.throws(() => projectFor(args({ project: 'nothing' })), CliError)
  })
})

test('D15: an unattended run takes BAKE_PROJECT over --project and the folder', () => {
  const s = repo('git@github.com:acme/here.git')
  const other = repo('git@github.com:acme/there.git')
  withEnv({ BAKE_HOME: s.home, BAKE_ADAPTERS_DIR: undefined, BAKE_PROJECT: undefined, BAKE_HEADLESS: undefined }, () => {
    inDir(s.repo, () => projectFor(args()))
    inDir(other.repo, () => projectFor(args()))
  })
  withEnv({ BAKE_HOME: s.home, BAKE_ADAPTERS_DIR: undefined, BAKE_PROJECT: 'here', BAKE_HEADLESS: '1' }, () => {
    assert.equal(inDir(other.repo, () => projectFor(args({ project: 'there' }))).key, 'here')
  })
  // Not unattended: BAKE_PROJECT is not read.
  withEnv({ BAKE_HOME: s.home, BAKE_ADAPTERS_DIR: undefined, BAKE_PROJECT: 'here', BAKE_HEADLESS: undefined }, () => {
    assert.equal(inDir(other.repo, () => projectFor(args())).key, 'there')
  })
})

test('D15: outside git projectFor gives the folder project unless the command needs a repository', () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-ctx-')))
  const plain = path.join(dir, 'plain')
  fs.mkdirSync(plain)
  withEnv({ BAKE_HOME: path.join(dir, 'home'), BAKE_ADAPTERS_DIR: undefined, BAKE_PROJECT: undefined, BAKE_HEADLESS: undefined }, () => {
    assert.equal(inDir(plain, () => projectFor(args())).key, 'plain')
    assert.throws(() => inDir(plain, () => projectFor(args(), { repo: true })), /not inside a git repository/)
  })
})

test('I10: a hook exits 0 when the context cannot be read', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-ctx-'))
  const home = path.join(dir, 'home-file')
  fs.writeFileSync(home, 'not a folder')
  for (const name of ['stage-detect', 'stage-prompt', 'read-log', 'run-record']) {
    const r = spawnSync('node', [path.join(ROOT, 'hooks', `${name}.ts`)], {
      input: JSON.stringify({ session_id: 'S', cwd: dir, hook_event_name: 'UserPromptSubmit', prompt: 'x' }),
      encoding: 'utf8',
      env: { ...process.env, BAKE_HOME: home, BAKE_ADAPTERS_DIR: home, BAKE_NO_NOTIFY: '1' },
    })
    assert.equal(r.status, 0, `${name}: ${r.stderr}`)
  }
})
