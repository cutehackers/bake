// D44 automatic cleanup: tick prunes regenerable files once a day (state/ 7 days, verify/ 30 days,
// tick.log over 1MB keeps its last 256KB). Records and the person's decisions are never touched.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { projectDirs } from '../lib/node/home.ts'
import { PRUNE, pruneDue, pruneFiles, trimTickLog } from '../lib/node/prune.ts'
import { plistXml } from '../lib/node/commands/launchd.ts'
import { liveBranchShas } from '../lib/node/commands/task.ts'
import { verifyFile } from '../lib/node/verifyfile.ts'
import { resolveProject } from '../lib/node/project.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const DAY = 86_400_000

function tmpHome(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'bake-prune-'))
}

function put(file: string, text = '{}', ageDays = 0, now = Date.now()): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
  const t = new Date(now - ageDays * DAY)
  fs.utimesSync(file, t, t)
}

test('T3: ProjectDirs names verify/, tick.log and prune.json; the plist and verify records use them', () => {
  const home = tmpHome()
  const d = projectDirs('tool', home)
  assert.equal(d.verify, path.join(home, 'tool', 'verify'))
  assert.equal(d.tickLog, path.join(home, 'tool', 'tick.log'))
  assert.equal(d.prune, path.join(home, 'tool', 'prune.json'))
  const xml = plistXml('tool', { path: '/usr/bin', home: '/h', bakeHome: home, launcher: '/l' })
  assert.match(xml, new RegExp(`<key>StandardOutPath</key><string>${d.tickLog}</string>`))
  process.env.BAKE_HOME = home
  try {
    const p = resolveProject(home)
    assert.equal(verifyFile(p, 'abc'), path.join(p.dirs.verify, 'abc.json'))
  } finally {
    delete process.env.BAKE_HOME
  }
})

test('pruneFiles: old state and verify files go; fresh ones, kept shas, records and decisions stay', () => {
  const home = tmpHome()
  const d = projectDirs('tool', home)
  const now = Date.now()
  put(path.join(d.state, 'old.json'), '{}', 8, now)
  put(path.join(d.state, 'old.asks', 'tu1'), '{}', 9, now)
  fs.utimesSync(path.join(d.state, 'old.asks'), new Date(now - 9 * DAY), new Date(now - 9 * DAY))
  put(path.join(d.state, 'new.json'), '{}', 1, now)
  // An .asks folder with a fresh question inside is still in use.
  put(path.join(d.state, 'live.asks', 'tu2'), '{}', 0, now)
  fs.utimesSync(path.join(d.state, 'live.asks'), new Date(now - 9 * DAY), new Date(now - 9 * DAY))
  put(path.join(d.verify, 'a'.repeat(40) + '.json'), '{}', 31, now)
  put(path.join(d.verify, 'b'.repeat(40) + '.json'), '{}', 31, now)
  put(path.join(d.verify, 'c'.repeat(40) + '.json'), '{}', 2, now)
  // Records, work and decisions: never pruned, however old.
  const kept = [d.runs, d.stageLog, d.gates, path.join(d.queue, 'q.json'), path.join(d.answers, 'a.json'), path.join(d.corrections, 'c.md'), path.join(d.reviews, 'log.jsonl'), path.join(d.holdout, 'h.md')]
  for (const f of kept) put(f, '{}', 400, now)

  const r = pruneFiles(d, now, new Set(['b'.repeat(40)]))
  assert.deepEqual(r, { state: 2, verify: 1 })
  assert.equal(fs.existsSync(path.join(d.state, 'old.json')), false)
  assert.equal(fs.existsSync(path.join(d.state, 'old.asks')), false)
  assert.ok(fs.existsSync(path.join(d.state, 'new.json')))
  assert.ok(fs.existsSync(path.join(d.state, 'live.asks', 'tu2')))
  assert.equal(fs.existsSync(path.join(d.verify, 'a'.repeat(40) + '.json')), false)
  assert.ok(fs.existsSync(path.join(d.verify, 'b'.repeat(40) + '.json')))
  assert.ok(fs.existsSync(path.join(d.verify, 'c'.repeat(40) + '.json')))
  for (const f of kept) assert.ok(fs.existsSync(f), f)
})

test('pruneFiles: missing folders prune nothing and do not throw', () => {
  const d = projectDirs('tool', tmpHome())
  assert.deepEqual(pruneFiles(d, Date.now(), new Set()), { state: 0, verify: 0 })
})

test('pruneDue: missing or broken prune.json -> due; within 24 hours -> not due', () => {
  const d = projectDirs('tool', tmpHome())
  const now = Date.now()
  assert.equal(pruneDue(d, now), true)
  put(d.prune, '{not json')
  assert.equal(pruneDue(d, now), true)
  put(d.prune, JSON.stringify({ at: new Date(now - 23 * 3_600_000).toISOString() }))
  assert.equal(pruneDue(d, now), false)
  put(d.prune, JSON.stringify({ at: new Date(now - 25 * 3_600_000).toISOString() }))
  assert.equal(pruneDue(d, now), true)
})

test('trimTickLog: over 1MB keeps the last 256KB in the same file; under the cap it is left alone', () => {
  const d = projectDirs('tool', tmpHome())
  const big = Buffer.alloc(PRUNE.tickLogMax + 4096)
  for (let i = 0; i < big.length; i++) big[i] = 97 + (i % 26)
  put(d.tickLog, '')
  fs.writeFileSync(d.tickLog, big)
  const ino = fs.statSync(d.tickLog).ino
  assert.equal(trimTickLog(d.tickLog), big.length - PRUNE.tickLogKeep)
  const after = fs.readFileSync(d.tickLog)
  assert.equal(after.length, PRUNE.tickLogKeep)
  assert.ok(after.equals(big.subarray(big.length - PRUNE.tickLogKeep)))
  assert.equal(fs.statSync(d.tickLog).ino, ino)
  assert.equal(trimTickLog(d.tickLog), 0)
  assert.equal(trimTickLog(path.join(d.root, 'none.log')), 0)
})

test('liveBranchShas: the HEAD of each task branch not yet archived', async () => {
  const dir = tmpHome()
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' }).stdout.trim()
  g('init', '-q', '-b', 'main')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  fs.writeFileSync(path.join(repo, 'a'), 'x')
  g('add', '.')
  g('commit', '-qm', 'init')
  g('branch', 'bake/t1')
  const sha = g('rev-parse', 'bake/t1')
  process.env.BAKE_HOME = home
  try {
    const p = resolveProject(repo)
    put(path.join(p.dirs.tasks, 't1', 'worktree.json'), JSON.stringify({ path: '/nowhere', branch: 'bake/t1' }))
    put(path.join(p.dirs.tasks, 't2', 'worktree.json'), JSON.stringify({ path: '/nowhere', branch: 'bake/gone' }))
    assert.deepEqual([...(await liveBranchShas(p))!], [sha])
  } finally {
    delete process.env.BAKE_HOME
  }
})

test('liveBranchShas: also the parent of a branch HEAD that changes only evidence lines (spec 2026-11-12 D8)', async () => {
  const dir = tmpHome()
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' }).stdout.trim()
  g('init', '-q', '-b', 'main')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  const spec = (ev: string) => `# S\n\n<!-- bake: index -->\n<!-- bake: index end -->\n\n## 8. Acceptance criteria\n\n### A1. t\n- covers: D1\n- check: test/x.spec.ts\n- evidence:${ev}\n\nbody\n`
  const file = path.join(repo, 'specs', '2026-11-12-x', 'spec.md')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, spec(''))
  g('add', '.')
  g('commit', '-qm', 'init')
  g('switch', '-q', '-c', 'bake/ev')
  const reviewed = g('rev-parse', 'HEAD')
  fs.writeFileSync(file, spec(' test passed'))
  g('commit', '-qam', 'evidence')
  const head = g('rev-parse', 'HEAD')
  g('switch', '-q', '-c', 'bake/other')
  fs.writeFileSync(path.join(repo, 'b'), 'y')
  g('add', '.')
  g('commit', '-qm', 'code')
  const other = g('rev-parse', 'HEAD')
  g('switch', '-q', 'main')
  fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
  process.env.BAKE_HOME = home
  try {
    const p = resolveProject(repo)
    p.adapter.layout = { spec: 'specs/{id}/spec.md' }
    put(path.join(p.dirs.tasks, 't1', 'worktree.json'), JSON.stringify({ path: '/nowhere', branch: 'bake/ev' }))
    put(path.join(p.dirs.tasks, 't2', 'worktree.json'), JSON.stringify({ path: '/nowhere', branch: 'bake/other' }))
    assert.deepEqual([...(await liveBranchShas(p))!].sort(), [head, reviewed, other].sort())
  } finally {
    delete process.env.BAKE_HOME
  }
})

function world() {
  const dir = tmpHome()
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  fs.writeFileSync(path.join(repo, 'README.md'), 'x\n')
  g('add', '.')
  g('commit', '-qm', 'init')
  const env = { BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_NO_LAUNCHCTL: '1' }
  const bake = (args: string[]) => spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: repo, encoding: 'utf8', env: { ...process.env, ...env } })
  return { home, repo, bake, dirs: projectDirs('tool', home) }
}

test('D44: bake tick prunes once a day, writes prune.json, trims tick.log, and exits 0', () => {
  const w = world()
  const d = w.dirs
  put(path.join(d.state, 's1.json'), '{}', 8)
  put(path.join(d.verify, 'd'.repeat(40) + '.json'), '{}', 40)
  put(d.tickLog, 'x'.repeat(PRUNE.tickLogMax + 10))
  const r = w.bake(['tick'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(fs.existsSync(path.join(d.state, 's1.json')), false)
  assert.equal(fs.existsSync(path.join(d.verify, 'd'.repeat(40) + '.json')), false)
  assert.equal(fs.statSync(d.tickLog).size, PRUNE.tickLogKeep)
  const rec = JSON.parse(fs.readFileSync(d.prune, 'utf8'))
  assert.equal(rec.state, 1)
  assert.equal(rec.verify, 1)
  assert.ok(Date.now() - Date.parse(rec.at) < 60_000)
  // Within 24 hours the next tick leaves old files for the next day.
  put(path.join(d.state, 's2.json'), '{}', 8)
  assert.equal(w.bake(['tick']).status, 0)
  assert.ok(fs.existsSync(path.join(d.state, 's2.json')))
})

test('D44: a folder that cannot be read is skipped and tick still exits 0', () => {
  const w = world()
  // state/ is a file, so reading it as a folder fails.
  put(w.dirs.state, 'not a folder')
  put(path.join(w.dirs.verify, 'e'.repeat(40) + '.json'), '{}', 40)
  const r = w.bake(['tick'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(fs.existsSync(path.join(w.dirs.verify, 'e'.repeat(40) + '.json')), false)
})

test('liveBranchShas: null when the repository is unknown, and tick then keeps every verify record', () => {
  const w = world()
  // Known by its adapter, but its repository is gone.
  put(path.join(w.home, 'adapters', 'tool.json'), JSON.stringify({ project: 'tool', match: { remote: 'github.com/me/tool' }, status: 'approved', stage_map: [], graph: { nodes: [], routes: [] } }))
  put(path.join(w.dirs.root, 'project.json'), JSON.stringify({ repo: path.join(w.home, 'moved-away') }))
  put(path.join(w.dirs.verify, 'f'.repeat(40) + '.json'), '{}', 40)
  put(path.join(w.dirs.state, 'old.json'), '{}', 8)
  const r = spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'tick', '--project', 'tool'], { cwd: w.home, encoding: 'utf8', env: { ...process.env, BAKE_HOME: w.home, BAKE_NO_NOTIFY: '1', BAKE_NO_LAUNCHCTL: '1' } })
  assert.equal(r.status, 0, r.stderr)
  assert.ok(fs.existsSync(path.join(w.dirs.verify, 'f'.repeat(40) + '.json')))
  assert.equal(fs.existsSync(path.join(w.dirs.state, 'old.json')), false)
})
