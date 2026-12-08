// D138: `bake spike start` refuses a dirty tree; `bake spike drop <sha>` deletes the spike from the repository
// root only while HEAD is still the start commit.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')

// Every temp folder a test makes, removed when the file is done.
const homes: string[] = []
after(() => { for (const h of homes) fs.rmSync(h, { recursive: true, force: true }) })
function tempHome(): string {
  const h = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-spike-')))
  homes.push(h)
  return h
}

function bake(args: string[], cwd: string, home: string) {
  return spawnSync(process.execPath, [path.join(ROOT, 'bin', 'bake.ts'), 'spike', ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, BAKE_HOME: path.join(home, '.bake'), BAKE_NO_NOTIFY: '1', BAKE_HEADLESS: '' },
  })
}

function git(cwd: string, ...args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}

function repo(): { dir: string; home: string; sha: string } {
  const home = tempHome()
  const dir = path.join(home, 'repo')
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true })
  git(dir, 'init', '-q', '-b', 'main')
  git(dir, 'config', 'user.email', 't@example.com')
  git(dir, 'config', 'user.name', 't')
  fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 1\n')
  fs.writeFileSync(path.join(dir, 'b.ts'), 'export const b = 1\n')
  fs.writeFileSync(path.join(dir, '.gitignore'), 'local.env\n')
  git(dir, 'add', '.')
  git(dir, 'commit', '-q', '-m', 'init')
  return { dir, home, sha: git(dir, 'rev-parse', 'HEAD') }
}

test('D138 A162: spike start refuses a dirty tree, names the path and changes nothing', () => {
  const { dir, home } = repo()
  fs.writeFileSync(path.join(dir, 'mine.txt'), 'the person\'s work\n')
  const r = bake(['start'], dir, home)
  assert.equal(r.status, 1)
  assert.match(r.stderr, /mine\.txt/)
  assert.ok(fs.existsSync(path.join(dir, 'mine.txt')))
  assert.equal(git(dir, 'rev-list', '--count', 'HEAD'), '1', 'nothing was committed for the person')
})

test('D138 A162: spike start on a clean tree prints the start commit', () => {
  const { dir, home, sha } = repo()
  const r = bake(['start'], dir, home)
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout.trim(), `spike: from ${sha}`)
})

test('D138 A162: spike drop from a sub-folder restores tracked, staged and untracked files and keeps ignored ones', () => {
  const { dir, home, sha } = repo()
  fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 2\n')
  fs.writeFileSync(path.join(dir, 'b.ts'), 'export const b = 2\n')
  git(dir, 'add', 'b.ts')
  fs.mkdirSync(path.join(dir, 'spike', 'deep'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'spike', 'deep', 'try.ts'), 'try\n')
  fs.writeFileSync(path.join(dir, 'local.env'), 'KEEP=1\n')
  const r = bake(['drop', sha], path.join(dir, 'src'), home)
  assert.equal(r.status, 0, r.stderr)
  assert.equal(git(dir, 'status', '--porcelain'), '')
  assert.equal(fs.readFileSync(path.join(dir, 'src', 'a.ts'), 'utf8'), 'export const a = 1\n')
  assert.equal(fs.readFileSync(path.join(dir, 'b.ts'), 'utf8'), 'export const b = 1\n')
  assert.ok(!fs.existsSync(path.join(dir, 'spike')))
  assert.ok(fs.existsSync(path.join(dir, 'local.env')), 'ignored files stay')
  assert.match(r.stdout, /spike\/deep\/try\.ts/)
})

test('D138 A162: spike drop refuses when HEAD moved and deletes nothing', () => {
  const { dir, home, sha } = repo()
  fs.writeFileSync(path.join(dir, 'c.ts'), 'c\n')
  git(dir, 'add', 'c.ts')
  git(dir, 'commit', '-q', '-m', 'during the spike')
  fs.writeFileSync(path.join(dir, 'new.ts'), 'new\n')
  const r = bake(['drop', sha], dir, home)
  assert.equal(r.status, 1)
  assert.match(r.stderr, /HEAD/)
  assert.ok(fs.existsSync(path.join(dir, 'new.ts')))
})

test('D138: spike drop needs the start commit', () => {
  const { dir, home } = repo()
  const r = bake(['drop'], dir, home)
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /bake spike drop <sha>/)
})

test('D138: spike drop takes only the 40-character sha that start printed, not a ref', () => {
  const { dir, home } = repo()
  fs.writeFileSync(path.join(dir, 'new.ts'), 'new\n')
  for (const ref of ['HEAD', 'main']) {
    const r = bake(['drop', ref], dir, home)
    assert.notEqual(r.status, 0, ref)
    assert.ok(fs.existsSync(path.join(dir, 'new.ts')), `${ref}: nothing was deleted`)
  }
})

test('D138: spike start stops in a repository with no commit', () => {
  const home = tempHome()
  const dir = path.join(home, 'empty')
  fs.mkdirSync(dir)
  git(dir, 'init', '-q', '-b', 'main')
  const r = bake(['start'], dir, home)
  assert.equal(r.status, 1)
  assert.doesNotMatch(r.stdout, /null/)
})

test('D138: spike drop removes a nested repository the spike made and names a renamed file\'s old path', () => {
  const { dir, home, sha } = repo()
  git(dir, 'mv', 'b.ts', 'renamed.ts')
  fs.mkdirSync(path.join(dir, 'nested'))
  git(path.join(dir, 'nested'), 'init', '-q')
  fs.writeFileSync(path.join(dir, 'nested', 'x.ts'), 'x\n')
  const r = bake(['drop', sha], dir, home)
  assert.equal(r.status, 0, r.stderr)
  assert.equal(git(dir, 'status', '--porcelain'), '')
  assert.ok(!fs.existsSync(path.join(dir, 'nested')))
  assert.match(r.stdout, /b\.ts/)
  assert.match(r.stdout, /renamed\.ts/)
})

test('D138: an unattended run may call bake spike start and drop, nothing else under spike', async () => {
  const { headlessBakeAllowed } = await import('../lib/headless.ts')
  assert.equal(headlessBakeAllowed('spike', 'start'), true)
  assert.equal(headlessBakeAllowed('spike', 'drop'), true)
  assert.equal(headlessBakeAllowed('spike', 'nuke'), false)
  assert.equal(headlessBakeAllowed('spike', undefined), false)
})

test('D138: spike drop works in a SHA-256 repository, whose sha has 64 characters', (t) => {
  const home = tempHome()
  const dir = path.join(home, 'sha256')
  fs.mkdirSync(dir)
  const init = spawnSync('git', ['init', '-q', '--object-format=sha256', '-b', 'main'], { cwd: dir, encoding: 'utf8' })
  if (init.status !== 0) return t.skip('this git cannot make a SHA-256 repository')
  git(dir, 'config', 'user.email', 't@example.com')
  git(dir, 'config', 'user.name', 't')
  fs.writeFileSync(path.join(dir, 'a.ts'), 'a\n')
  git(dir, 'add', '.')
  git(dir, 'commit', '-q', '-m', 'init')
  const start = bake(['start'], dir, home)
  assert.equal(start.status, 0, start.stderr)
  const sha = start.stdout.trim().replace('spike: from ', '')
  assert.equal(sha.length, 64)
  fs.writeFileSync(path.join(dir, 'try.ts'), 'try\n')
  const r = bake(['drop', sha], dir, home)
  assert.equal(r.status, 0, r.stderr)
  assert.ok(!fs.existsSync(path.join(dir, 'try.ts')))
})
