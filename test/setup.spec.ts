import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

// D42: one-line install from the marketplace, `bake setup` once, `bake remove` takes everything bake made.

const ROOT = path.resolve(import.meta.dirname, '..')
const FAKE = path.join(ROOT, 'test', 'fixtures', 'fake-claude.sh')

function world() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-setup-')))
  const home = path.join(dir, 'user')
  const bakeHome = path.join(home, '.bake')
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo, { recursive: true })
  fs.mkdirSync(home, { recursive: true })
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('remote', 'add', 'origin', 'https://github.com/me/tool.git')
  const log = path.join(dir, 'fake.log')
  const agents = path.join(dir, 'agents')
  const env = { HOME: home, BAKE_HOME: bakeHome, BAKE_NO_NOTIFY: '1', BAKE_CLAUDE_BIN: FAKE, FAKE_LOG: log, BAKE_NO_LAUNCHCTL: '1', BAKE_LAUNCH_AGENTS_DIR: agents }
  const bake = (args: string[], cwd = repo) => spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...env } })
  const link = path.join(home, '.local', 'bin', 'bake')
  const launcher = path.join(bakeHome, 'bin', 'bake')
  const fakeLog = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '')
  return { dir, home, bakeHome, repo, agents, env, bake, link, launcher, fakeLog }
}

test('setup makes the terminal command, the launcher and this project agent; the link runs bake', () => {
  const w = world()
  const r = w.bake(['setup'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(fs.readlinkSync(w.link), w.launcher)
  assert.equal(fs.statSync(w.launcher).mode & 0o111, 0o111)
  assert.equal(fs.readFileSync(path.join(w.bakeHome, 'plugin-root'), 'utf8').trim(), ROOT)
  if (process.platform === 'darwin') {
    // tick under launchd finds the project by this record.
    assert.equal(JSON.parse(fs.readFileSync(path.join(w.bakeHome, 'tool', 'project.json'), 'utf8')).repo, w.repo)
    const plist = fs.readFileSync(path.join(w.agents, 'com.bake.tool.plist'), 'utf8')
    assert.ok(plist.includes(`<string>${w.launcher}</string>`), 'launchd runs the fixed launcher, not a versioned plugin folder')
  }
  const help = spawnSync(w.link, ['help'], { encoding: 'utf8', env: { ...process.env, ...w.env } })
  assert.equal(help.status, 0, help.stderr)
  assert.match(help.stdout, /bake setup/)
  // Running setup again changes nothing and does not fail.
  assert.equal(w.bake(['setup']).status, 0)
})

test('setup leaves a ~/.local/bin/bake that is not its own', () => {
  const w = world()
  fs.mkdirSync(path.dirname(w.link), { recursive: true })
  fs.writeFileSync(w.link, '#!/bin/sh\necho mine\n')
  const r = w.bake(['setup', '--no-agent'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stderr + r.stdout, /not bake's/)
  assert.equal(fs.readFileSync(w.link, 'utf8'), '#!/bin/sh\necho mine\n')
})

test('setup.refresh points the launcher at the plugin this session loaded, only after setup', () => {
  const w = world()
  const hook = (pluginRoot: string) =>
    spawnSync('node', [path.join(ROOT, 'hooks', 'setup-refresh.ts')], { input: JSON.stringify({ hook_event_name: 'SessionStart', cwd: w.repo }), encoding: 'utf8', env: { ...process.env, ...w.env, CLAUDE_PLUGIN_ROOT: pluginRoot } })
  assert.equal(hook(ROOT).status, 0)
  assert.equal(fs.existsSync(path.join(w.bakeHome, 'plugin-root')), false, 'no trace before setup')
  w.bake(['setup', '--no-agent'])
  const other = path.join(w.dir, 'cache', 'bake', '0.2.0')
  fs.mkdirSync(path.join(other, 'bin'), { recursive: true })
  fs.writeFileSync(path.join(other, 'bin', 'bake.ts'), '')
  assert.equal(hook(other).status, 0)
  assert.equal(fs.readFileSync(path.join(w.bakeHome, 'plugin-root'), 'utf8').trim(), other)
  // A folder without bake in it is not taken.
  assert.equal(hook(path.join(w.dir, 'nowhere')).status, 0)
  assert.equal(fs.readFileSync(path.join(w.bakeHome, 'plugin-root'), 'utf8').trim(), other)
})

test('remove takes every agent, the link and the launcher, uninstalls the plugin, and keeps data', () => {
  const w = world()
  w.bake(['setup'])
  w.bake(['agent', 'install', '--project', 'other'])
  fs.mkdirSync(w.agents, { recursive: true })
  fs.writeFileSync(path.join(w.agents, 'com.example.keep.plist'), 'x')
  const r = w.bake(['remove'])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(fs.readdirSync(w.agents), ['com.example.keep.plist'])
  assert.equal(fs.existsSync(w.link), false)
  assert.equal(fs.existsSync(path.join(w.bakeHome, 'bin')), false)
  assert.equal(fs.existsSync(path.join(w.bakeHome, 'plugin-root')), false)
  assert.ok(fs.existsSync(path.join(w.bakeHome, 'tool')), 'data stays without --purge')
  assert.match(w.fakeLog(), /plugin uninstall bake@bake/)
  assert.match(w.fakeLog(), /plugin marketplace remove bake/)
})

test('remove --purge also deletes $BAKE_HOME, and never a home folder itself', () => {
  const w = world()
  w.bake(['setup', '--no-agent'])
  assert.equal(w.bake(['remove', '--purge']).status, 0)
  assert.equal(fs.existsSync(w.bakeHome), false)
  const unsafe = spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'remove', '--purge'], { cwd: w.repo, encoding: 'utf8', env: { ...process.env, ...w.env, BAKE_HOME: w.home } })
  assert.notEqual(unsafe.status, 0)
  assert.ok(fs.existsSync(w.home))
})

test('D44: remove --purge lists the person\'s files with counts before deleting them', () => {
  const w = world()
  w.bake(['setup', '--no-agent'])
  const put = (rel: string) => {
    const f = path.join(w.bakeHome, rel)
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, 'x')
  }
  put('adapters/tool.json')
  put('docs/notes.md')
  put('docs/more/b.md')
  put('tool/corrections/c1.md')
  put('tool/specs/2026-10-23-a/spec.md')
  put('tool/specs/2026-10-23-a/tasks/1-x.md')
  put('tool/holdout/h.md')
  put('tool/gates-enabled.json')
  put('tool/state/s.json')
  // --dry-run prints the list and deletes nothing, so the person can decide first.
  const dry = w.bake(['remove', '--purge', '--dry-run'])
  assert.equal(dry.status, 0, dry.stderr)
  assert.ok(dry.stdout.includes(`${path.join(w.bakeHome, 'docs')}  2 file(s)`), dry.stdout)
  assert.ok(fs.existsSync(path.join(w.bakeHome, 'docs', 'notes.md')))
  assert.ok(fs.existsSync(w.launcher))
  assert.equal(w.bake(['remove', '--dry-run']).status, 0)
  assert.ok(fs.existsSync(w.launcher))
  assert.doesNotMatch(w.fakeLog(), /plugin uninstall/)
  const r = w.bake(['remove', '--purge'])
  assert.equal(r.status, 0, r.stderr)
  const listed = r.stdout.slice(0, r.stdout.indexOf(`removed ${w.bakeHome}`))
  assert.match(listed, /your files in .* \(deleted with --purge\):/)
  for (const [rel, n] of [['adapters', 1], ['docs', 2], ['tool/corrections', 1], ['tool/specs', 2], ['tool/holdout', 1], ['tool/gates-enabled.json', 1]] as const) {
    assert.ok(listed.includes(`${path.join(w.bakeHome, rel)}  ${n} file(s)`), `${rel}\n${listed}`)
  }
  assert.ok(!listed.includes(path.join(w.bakeHome, 'tool', 'state')), 'regenerable files are not listed')
  assert.ok(!listed.includes(path.join(w.bakeHome, 'tool', 'proposals')), 'missing folders are not listed')
  assert.equal(fs.existsSync(w.bakeHome), false)
})

test('bake with no command prints help; bake dev opens Claude Code with this checkout', () => {
  const w = world()
  const r = w.bake([])
  assert.equal(r.status, 0)
  assert.match(r.stdout, /bake setup/)
  assert.equal(w.bake(['dev', '--model', 'x']).status, 0)
  assert.match(w.fakeLog(), new RegExp(`--plugin-dir ${ROOT} --model x`))
})

test('an unattended run cannot set up or remove bake (D10)', () => {
  const w = world()
  for (const c of ['setup', 'remove']) {
    const r = spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), c], { cwd: w.repo, encoding: 'utf8', env: { ...process.env, ...w.env, BAKE_HEADLESS: '1' } })
    assert.equal(r.status, 3, c)
  }
  assert.equal(fs.existsSync(w.link), false)
})

test('--help after a command prints help and runs nothing; adapter approve writes $BAKE_HOME/adapters only (D43)', () => {
  const w = world()
  assert.equal(w.bake(['adapter', 'infer']).status, 0)
  const file = path.join(w.bakeHome, 'adapters', 'tool.json')
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).status, 'inferred')
  for (const h of ['--help', '-h']) {
    const r = w.bake(['adapter', 'approve', h])
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /bake setup/)
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).status, 'inferred', `${h} must not approve`)
  }
  const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout
  const r = w.bake(['adapter', 'approve'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).status, 'approved')
  assert.equal(spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout, head, 'nothing committed to the bake repo')
})

test('D44 T8: adapter approve writes the three answers: verify command, spec location, unattended runs', () => {
  const w = world()
  assert.equal(w.bake(['adapter', 'infer']).status, 0)
  const file = path.join(w.bakeHome, 'adapters', 'tool.json')
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'))
  // No detected command: approving it as right is refused; nothing changes.
  assert.notEqual(w.bake(['adapter', 'approve', '--verify']).status, 0)
  assert.equal(read().status, 'inferred')
  for (const bad of [['--specs', 'repo'], ['--specs-dir', '../outside'], ['--specs-dir', '/abs'], ['--specs-dir', '.'], ['--specs', 'user', '--specs-dir', 'x']]) {
    assert.notEqual(w.bake(['adapter', 'approve', ...bad]).status, 0, bad.join(' '))
    assert.equal(read().status, 'inferred')
  }
  const r = w.bake(['adapter', 'approve', '--verify-command', 'npm run check', '--specs', 'project', '--unattended'])
  assert.equal(r.status, 0, r.stderr)
  const a = read()
  assert.equal(a.status, 'approved')
  assert.deepEqual(a.verify, { command: 'npm run check', approved: true })
  // spec 2026-11-12 D12: approve writes the location as layout, never specs_dir.
  assert.equal(a.specs_dir, undefined)
  assert.deepEqual(a.layout, { spec: 'docs/specs/{id}/spec.md' })
  assert.ok(a.headless.allowed_tools.includes('Bash(npm run:*)'))
  assert.match(r.stdout, /specs: project \(docs\/specs/)
  if (process.platform === 'darwin') {
    assert.ok(fs.existsSync(path.join(w.agents, 'com.bake.tool.plist')))
    assert.match(r.stdout, /unattended runs: .*com\.bake\.tool\.plist/)
  }
  // Answers again: user scope removes specs_dir; --verify keeps the command and approves it.
  const r2 = w.bake(['adapter', 'approve', '--verify', '--specs', 'user'])
  assert.equal(r2.status, 0, r2.stderr)
  assert.equal(read().specs_dir, undefined)
  assert.equal(read().layout, undefined)
  assert.deepEqual(read().verify, { command: 'npm run check', approved: true })
  assert.match(r2.stdout, /specs: user/)
  assert.equal(w.bake(['adapter', 'approve', '--specs-dir', 'design/specs']).status, 0)
  assert.deepEqual(read().layout, { spec: 'design/specs/{id}/spec.md' })
})
