import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync, spawn } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const FAKE = path.join(ROOT, 'test', 'fixtures', 'fake-claude.sh')
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function world(remote = 'https://github.com/me/tool.git') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-cli-'))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  if (remote) g('remote', 'add', 'origin', remote)
  fs.writeFileSync(path.join(repo, 'README.md'), 'x\n')
  g('add', '.')
  g('commit', '-qm', 'init')
  // Adapters live in $BAKE_HOME/adapters (D43).
  fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
  fs.copyFileSync(path.join(ROOT, 'test', 'fixtures', 'adapters', 'team-app.json'), path.join(home, 'adapters', 'team-app.json'))
  const log = path.join(dir, 'fake.log')
  const env = { BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_GH_ACCOUNTS: '', BAKE_CLAUDE_BIN: FAKE, FAKE_LOG: log, BAKE_NO_LAUNCHCTL: '1', BAKE_LAUNCH_AGENTS_DIR: path.join(dir, 'agents') }
  const bake = (args: string[], extra: Record<string, string> = {}, cwd = repo) =>
    spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...env, ...extra } })
  return { dir, home, repo, g, bake, log, env }
}

const taskDir = (w: ReturnType<typeof world>, id: string) => path.join(w.home, 'tool', 'tasks', id)
const events = (w: ReturnType<typeof world>, id: string) =>
  fs.existsSync(path.join(taskDir(w, id), 'events.jsonl'))
    ? fs.readFileSync(path.join(taskDir(w, id), 'events.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
    : []
const status = (w: ReturnType<typeof world>, id: string) => JSON.parse(fs.readFileSync(path.join(taskDir(w, id), 'status.json'), 'utf8')).status as string
const queued = (w: ReturnType<typeof world>, out: string) => /queued tool\/(\S+)/.exec(out)![1]

async function until(fn: () => boolean, ms = 15_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (fn()) return
    await sleep(150)
  }
  assert.fail('timed out')
}

test('A1 shape: bake note writes one §7 file with secrets masked and code replaced', () => {
  const w = world('git@github.com:acme/team-app.git')
  const draft = JSON.stringify({ target: 'implementer', stage: 'implement', severity: 'major', refs: ['lib/a.dart:3-9@abc1234'], produced: 'named it FooKind\n```dart\nenum FooKind {}\n```', corrected_to: 'use the Type suffix', reason: 'enum 접미사는 Type, Kind 금지 ghp_' + 'a'.repeat(36), slug: 'enum kind' })
  const dry = spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'note', '--dry-run', '--json', '-'], { cwd: w.repo, input: draft, encoding: 'utf8', env: { ...process.env, ...w.env } })
  assert.equal(dry.status, 0, dry.stderr)
  assert.match(dry.stdout, /masked secrets: GitHub token/)
  assert.equal(fs.existsSync(path.join(w.home, 'team-app', 'corrections')), false)
  const r = spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'note', '--json', '-'], { cwd: w.repo, input: draft, encoding: 'utf8', env: { ...process.env, ...w.env } })
  assert.equal(r.status, 0, r.stderr)
  const files = fs.readdirSync(path.join(w.home, 'team-app', 'corrections'))
  assert.equal(files.length, 1)
  const text = fs.readFileSync(path.join(w.home, 'team-app', 'corrections', files[0]), 'utf8')
  assert.match(text, /^---\nid: \d{4}-\d{2}-\d{2}-enum-kind\n/)
  assert.ok(!text.includes('enum FooKind {}'))
  assert.ok(!text.includes('ghp_aaaa'))
  assert.match(text, /status: open/)
})

test('A7 shape: bake note works without an adapter; bad drafts fail', () => {
  const w = world('https://github.com/me/no-adapter.git')
  const ok = spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'note', '--json', '-'], { cwd: w.repo, input: JSON.stringify({ target: 't', severity: 'minor', produced: 'a', corrected_to: 'b', reason: 'c' }), encoding: 'utf8', env: { ...process.env, ...w.env } })
  assert.equal(ok.status, 0, ok.stderr)
  assert.equal(fs.readdirSync(path.join(w.home, 'no-adapter', 'corrections')).length, 1)
  const bad = spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'note', '--json', '-'], { cwd: w.repo, input: '{}', encoding: 'utf8', env: { ...process.env, ...w.env } })
  assert.notEqual(bad.status, 0)
})

test('add -> tick launches -> run-task runs claude with the lock, started/exited, worktree beside the repo', async () => {
  const w = world()
  const id = queued(w, w.bake(['add', 'fix the thing']).stdout)
  const t = w.bake(['tick'])
  assert.match(t.stdout, new RegExp(`${id}: launching \\(launched\\)`))
  await until(() => events(w, id).some((e) => e.type === 'exited'))
  const ev = events(w, id)
  assert.equal(ev[0].type, 'started')
  assert.equal(ev[ev.length - 1].tokens, 120)
  const args = fs.readFileSync(w.log, 'utf8')
  assert.match(args, /-p \/bake fix the thing/)
  assert.match(args, /--permission-mode default/)
  assert.match(args, /--session-id /)
  const wt = JSON.parse(fs.readFileSync(path.join(taskDir(w, id), 'worktree.json'), 'utf8')).path
  assert.ok(wt.includes('tool.bake-worktrees'))
  assert.ok(!wt.startsWith(w.home))
  // exit 0 without a PR -> failed with one blocking item (§8.1).
  w.bake(['tick'])
  assert.equal(status(w, id), 'failed')
  const items = fs.readdirSync(path.join(w.home, 'tool', 'inbox'))
  assert.equal(items.length, 1)
  w.bake(['tick'])
  assert.equal(fs.readdirSync(path.join(w.home, 'tool', 'inbox')).length, 1)
})

test('A11 shape: asked -> waiting -> bake answer -> resumes the same session once', async () => {
  const w = world()
  const id = queued(w, w.bake(['add', 'gate task']).stdout)
  w.bake(['tick'], { FAKE_MODE: 'ask' })
  await until(() => events(w, id).some((e) => e.type === 'exited'))
  w.bake(['tick'])
  assert.equal(status(w, id), 'waiting')
  const sid = events(w, id)[0].session_id
  assert.equal(w.bake(['answer', 'gate-q1', '--option', '1']).status, 0)
  assert.notEqual(w.bake(['answer', 'gate-q1', '--option', '1']).status, 0)
  const t = w.bake(['tick'])
  assert.match(t.stdout, /resumed with gate-q1/)
  await until(() => events(w, id).filter((e) => e.type === 'exited').length === 2)
  const started = events(w, id).filter((e) => e.type === 'started')
  assert.equal(started[1].answer_id, 'gate-q1')
  assert.equal(started[1].session_id, sid)
  assert.match(fs.readFileSync(w.log, 'utf8'), new RegExp(`--resume ${sid}`))
  assert.match(fs.readFileSync(w.log, 'utf8'), /A \(Recommended\)/)
  w.bake(['tick'])
  w.bake(['tick'])
  assert.equal(events(w, id).filter((e) => e.type === 'started').length, 2)
  // The unattended answer is a gate record too (D29).
  const gates = fs.readFileSync(path.join(w.home, 'tool', 'gates.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(gates.length, 1)
  assert.equal(gates[0].answer, 'A (Recommended)')
  assert.equal(gates[0].recommended, 'A (Recommended)')
})

test('a late runner from an earlier launch leaves no event (§8.1)', async () => {
  const w = world()
  const id = queued(w, w.bake(['add', 'late']).stdout)
  fs.mkdirSync(taskDir(w, id), { recursive: true })
  const launchedAt = Date.now() - 1000
  fs.writeFileSync(path.join(taskDir(w, id), 'events.jsonl'), JSON.stringify({ type: 'started', at: launchedAt + 10, session_id: 's' }) + '\n' + JSON.stringify({ type: 'exited', at: launchedAt + 20, code: 0 }) + '\n')
  const r = w.bake(['run-task', '--project', 'tool', id, '--reason', 'new', '--launched-at', String(launchedAt)])
  assert.equal(r.status, 0)
  assert.equal(events(w, id).length, 2)
})

test('A15/D28 shape: a third task waits while two run, and starts after one ends', async () => {
  const w = world()
  const ids = ['one', 'two', 'three'].map((t) => queued(w, w.bake(['add', t]).stdout))
  w.bake(['tick'], { FAKE_SLEEP: '3', BAKE_CONCURRENT: '2' })
  const startedIds = () => ids.filter((id) => events(w, id).some((e) => e.type === 'started'))
  await until(() => startedIds().length === 2)
  await sleep(500)
  assert.equal(startedIds().length, 2)
  const waiting = ids.find((id) => !startedIds().includes(id))!
  assert.equal(status(w, waiting), 'pending')
  await until(() => ids.some((id) => events(w, id).some((e) => e.type === 'exited')), 20_000)
  // run-task touched .wake on exit; launchd would start tick now.
  assert.ok(fs.existsSync(path.join(w.home, '.wake')))
  w.bake(['tick'], { BAKE_CONCURRENT: '2' })
  await until(() => events(w, waiting).some((e) => e.type === 'started'))
})

test('a stale launching status of a finished task does not take a slot', async () => {
  const w = world()
  const a = queued(w, w.bake(['add', 'first']).stdout)
  w.bake(['tick'], { BAKE_CONCURRENT: '1' })
  await until(() => events(w, a).some((e) => e.type === 'exited'))
  // No tick ran since, so status.json still says launching.
  assert.equal(status(w, a), 'launching')
  const b = queued(w, w.bake(['add', 'second']).stdout)
  w.bake(['tick'], { BAKE_CONCURRENT: '1' })
  await until(() => events(w, b).some((e) => e.type === 'started'))
})

test('D28: the daily token cap holds new tasks and says why', async () => {
  const w = world()
  const adapters = path.join(w.dir, 'adapters')
  fs.mkdirSync(adapters)
  fs.writeFileSync(path.join(adapters, 'tool.json'), JSON.stringify({ project: 'tool', match: { remote: 'https://github.com/me/tool.git' }, status: 'approved', stage_map: [], graph: { nodes: [], routes: [] }, limits: { daily_tokens: 100 } }))
  const extra = { BAKE_ADAPTERS_DIR: adapters }
  const a = queued(w, w.bake(['add', 'first'], extra).stdout)
  w.bake(['tick'], extra)
  await until(() => events(w, a).some((e) => e.type === 'exited'))
  queued(w, w.bake(['add', 'second'], extra).stdout)
  const t = w.bake(['tick'], extra)
  assert.match(t.stdout, /held: daily token limit 100/)
})

test('a launch that never starts fails once and stays failed until bake retry (§8)', async () => {
  const w = world()
  const id = queued(w, w.bake(['add', 'never starts']).stdout)
  // Simulate two launches that never produced `started`.
  fs.mkdirSync(taskDir(w, id), { recursive: true })
  fs.writeFileSync(path.join(taskDir(w, id), 'status.json'), JSON.stringify({ status: 'launching', launched_at: Date.now() - 3 * 60_000, launch_attempts: 2, reason: 'new' }))
  assert.match(w.bake(['tick']).stdout, /launch failed/)
  assert.equal(status(w, id), 'failed')
  w.bake(['tick'])
  w.bake(['tick'])
  assert.equal(status(w, id), 'failed')
  assert.equal(events(w, id).length, 0)
  assert.equal(fs.readdirSync(path.join(w.home, 'tool', 'inbox')).length, 1)
  assert.equal(w.bake(['retry', id]).status, 0)
  w.bake(['tick'])
  await until(() => events(w, id).some((e) => e.type === 'started'))
})

test('A17 shape: overlapping ticks start a task once; killing both runner and claude -> dead; runner only -> running', async () => {
  const w = world()
  const id = queued(w, w.bake(['add', 'long one']).stdout)
  const env = { ...process.env, ...w.env, FAKE_MODE: 'hang' }
  const t1 = spawn('node', [path.join(ROOT, 'bin', 'bake.ts'), 'tick'], { cwd: w.repo, env })
  const t2 = spawn('node', [path.join(ROOT, 'bin', 'bake.ts'), 'tick'], { cwd: w.repo, env })
  await Promise.all([new Promise((r) => t1.on('exit', r)), new Promise((r) => t2.on('exit', r))])
  await until(() => events(w, id).some((e) => e.type === 'started'))
  await sleep(1000)
  assert.equal(events(w, id).filter((e) => e.type === 'started').length, 1)
  // Kill only the runner (node run-task): claude keeps the inherited lock -> running.
  const ps = spawnSync('pgrep', ['-f', `run-task --project tool ${id}`], { encoding: 'utf8' }).stdout.trim().split('\n').filter(Boolean)
  for (const pid of ps) process.kill(Number(pid), 'SIGKILL')
  await sleep(300)
  w.bake(['tick'])
  assert.equal(status(w, id), 'running')
  // Kill the claude child too -> lock free, no exited -> dead -> one resume.
  const fakes = spawnSync('pgrep', ['-f', 'fake-claude.sh'], { encoding: 'utf8' }).stdout.trim().split('\n').filter(Boolean)
  for (const pid of fakes) {
    const cmd = spawnSync('ps', ['-o', 'command=', '-p', pid], { encoding: 'utf8' }).stdout
    if (cmd.includes(w.dir) || cmd.includes(id)) process.kill(Number(pid), 'SIGKILL')
  }
  spawnSync('pkill', ['-f', `sleep 30`])
  await sleep(500)
  const r = w.bake(['tick'], { FAKE_MODE: 'ok' })
  assert.match(r.stdout, /resumed after death/)
  await until(() => events(w, id).filter((e) => e.type === 'started').length === 2)
  assert.equal(events(w, id).filter((e) => e.type === 'started')[1].reason, 'dead')
})

test('bake ask: gate + asked for /bake, interactive for a project skill, refused outside headless (D26)', () => {
  const w = world()
  const id = queued(w, w.bake(['add', 'q']).stdout)
  fs.mkdirSync(taskDir(w, id), { recursive: true })
  fs.writeFileSync(path.join(taskDir(w, id), 'events.jsonl'), JSON.stringify({ type: 'started', at: 1, session_id: 'S' }) + '\n')
  assert.notEqual(w.bake(['ask', '--question', 'x?']).status, 0)
  const env = { BAKE_HEADLESS: '1', BAKE_TASK_ID: id, BAKE_PROJECT: 'tool' }
  const r = w.bake(['ask', '--question', 'pow or power?', '--option', 'pow (Recommended)', '--option', 'power'], env)
  assert.equal(r.status, 0, r.stderr)
  const ev = events(w, id)
  assert.equal(ev[1].type, 'asked')
  const item = JSON.parse(fs.readFileSync(path.join(w.home, 'tool', 'inbox', `${ev[1].item_id}.json`), 'utf8'))
  assert.deepEqual(item.questions[0].options, ['pow (Recommended)', 'power'])
  // The guard stops every later call of the session.
  const g = spawnSync('node', [path.join(ROOT, 'hooks', 'headless-guard.ts')], { input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: {}, cwd: w.repo }), encoding: 'utf8', env: { ...process.env, ...w.env, ...env } })
  assert.equal(JSON.parse(g.stdout).continue, false)
  w.bake(['tick'])
  assert.equal(status(w, id), 'waiting')
})

test('A12/A16 shape: needs_interactive -> interactive; bake open -> manual, never relaunched', async () => {
  const w = world()
  const id = queued(w, w.bake(['add', 'needs a person']).stdout)
  fs.mkdirSync(taskDir(w, id), { recursive: true })
  fs.writeFileSync(path.join(taskDir(w, id), 'events.jsonl'), JSON.stringify({ type: 'started', at: Date.now() - 1000, session_id: 'S9' }) + '\n' + JSON.stringify({ type: 'needs_interactive', at: Date.now(), item_id: 'interactive-x', tool: 'WebFetch' }) + '\n' + JSON.stringify({ type: 'exited', at: Date.now(), code: 0 }) + '\n')
  w.bake(['tick'])
  assert.equal(status(w, id), 'interactive')
  assert.ok(fs.existsSync(path.join(w.home, 'tool', 'inbox', 'interactive-x.json')))
  assert.equal(w.bake(['open', id, '--no-launch']).status, 0)
  w.bake(['tick'])
  assert.equal(status(w, id), 'manual')
  assert.equal(events(w, id).filter((e) => e.type === 'started').length, 1)
})

function withRemote(w: ReturnType<typeof world>) {
  const bare = path.join(w.dir, 'remote.git')
  spawnSync('git', ['init', '-q', '--bare', bare])
  w.g('remote', 'set-url', 'origin', bare)
  w.g('push', '-q', 'origin', 'main')
  w.g('fetch', '-q', 'origin')
  // Adapter for this project: approved verify that runs node tests.
  const adapters = path.join(w.dir, 'adapters')
  fs.mkdirSync(adapters)
  fs.writeFileSync(
    path.join(adapters, 'tool.json'),
    JSON.stringify({ project: 'tool', match: { remote: bare }, status: 'approved', stage_map: [], graph: { nodes: [{ id: 'intake', label: 'Intake' }], routes: [] }, verify: { command: 'echo "ℹ pass 3"', approved: true }, git: { base: 'main', allowed_remotes: ['origin'], sensitive_paths: ['secrets/**'] } }),
  )
  return { bare, extra: { BAKE_ADAPTERS_DIR: adapters } }
}

function reviewReady(w: ReturnType<typeof world>, extra: Record<string, string>) {
  const sha = w.g('rev-parse', 'HEAD').stdout.trim()
  const r = spawnSync('node', [path.join(ROOT, 'hooks', 'review-record.ts')], { input: JSON.stringify({ hook_event_name: 'SubagentStop', agent_type: 'bake:bake-reviewer', cwd: w.repo, last_assistant_message: '판정: Ready to merge\n민감 변경: 없음' }), encoding: 'utf8', env: { ...process.env, ...w.env, ...extra } })
  assert.equal(r.status, 0)
  return sha
}

test('A10: no test ran -> commit stays, no push, blocking verify-weak item', () => {
  const w = world()
  const { bare, extra } = withRemote(w)
  w.g('switch', '-q', '-c', 'bake/feat')
  fs.writeFileSync(path.join(w.repo, 'a.txt'), 'a\n')
  w.g('add', '.')
  w.g('commit', '-qm', 'feat: a')
  // The adapter's own verify command runs, but no test runs.
  const af = path.join(extra.BAKE_ADAPTERS_DIR, 'tool.json')
  fs.writeFileSync(af, JSON.stringify({ ...JSON.parse(fs.readFileSync(af, 'utf8')), verify: { command: 'true', approved: true } }))
  const v = w.bake(['verify'], extra)
  assert.match(v.stdout, /0 test\(s\) ran/)
  // An override command is never accepted by handoff.
  const fake = w.bake(['verify', '--command', 'echo "ℹ pass 9"'], extra)
  assert.match(fake.stdout, /9 test\(s\) ran/)
  assert.match(w.bake(['handoff'], extra).stdout, /did not run the adapter's verify.command/)
  w.bake(['verify'], extra)
  reviewReady(w, extra)
  const h = w.bake(['handoff'], extra)
  assert.equal(h.status, 2)
  assert.match(h.stdout, /no test ran/)
  assert.equal(spawnSync('git', ['--git-dir', bare, 'branch', '--list', 'bake/feat'], { encoding: 'utf8' }).stdout.trim(), '')
  // D98: outside an unattended run the item is printed for stage.detect, not written.
  assert.equal(fs.existsSync(path.join(w.home, 'tool', 'inbox')), false)
  const item = JSON.parse(/^handoff item: (.*)$/m.exec(h.stdout)![1])
  assert.equal(item.kind, 'verify-weak')
  assert.equal(item.branch, 'bake/feat')
})

test('A9: push gate finds a secret in any commit of the range -> not pushed, push-gate item', () => {
  const w = world()
  const { bare, extra } = withRemote(w)
  w.g('switch', '-q', '-c', 'bake/leak')
  fs.writeFileSync(path.join(w.repo, 'cfg.ts'), 'const k = "AKIAABCDEFGHIJKLMNOP"\n')
  w.g('add', '.')
  w.g('commit', '-qm', 'add key')
  fs.writeFileSync(path.join(w.repo, 'cfg.ts'), 'const k = process.env.K\n')
  w.g('commit', '-qam', 'remove key')
  w.bake(['verify'], extra)
  reviewReady(w, extra)
  assert.equal(w.bake(['push-gate'], extra).status, 1)
  const h = w.bake(['handoff'], extra)
  assert.equal(h.status, 2)
  assert.match(h.stdout, /push gate found/)
  assert.equal(spawnSync('git', ['--git-dir', bare, 'branch', '--list', 'bake/leak'], { encoding: 'utf8' }).stdout.trim(), '')
  // D98: the item is printed for stage.detect (which writes it for a held task), masked like the inbox.
  assert.equal(fs.existsSync(path.join(w.home, 'tool', 'inbox')), false)
  const item = JSON.parse(/^handoff item: (.*)$/m.exec(h.stdout)![1])
  assert.equal(item.kind, 'push-gate')
  assert.equal(item.branch, 'bake/leak')
  assert.match(item.body, /secret: cfg.ts \(AWS access key\)/)
  assert.ok(!h.stdout.includes('AKIA'))
})

test('handoff: verified, reviewed, clean -> pushes; gh failure leaves the branch pushed and a blocking item (§8)', () => {
  const w = world()
  const { bare, extra } = withRemote(w)
  w.g('switch', '-q', '-c', 'bake/good')
  fs.writeFileSync(path.join(w.repo, 'b.txt'), 'b\n')
  w.g('add', '.')
  w.g('commit', '-qm', 'feat: b')
  assert.equal(w.bake(['verify'], extra).status, 0)
  // Without a review record: no push.
  const noReview = w.bake(['handoff'], extra)
  assert.match(noReview.stdout, /no bake-reviewer Ready record/)
  reviewReady(w, extra)
  const h = w.bake(['handoff'], { ...extra, PATH: `${path.join(w.dir, 'nogh')}:${process.env.PATH}` })
  assert.equal(spawnSync('git', ['--git-dir', bare, 'branch', '--list', 'bake/good'], { encoding: 'utf8' }).stdout.trim(), 'bake/good')
  assert.match(h.stdout, /gh pr create failed|https?:\/\//)
  // Never from the base branch.
  w.g('switch', '-q', 'main')
  assert.match(w.bake(['handoff'], extra).stdout, /refusing to hand off from main/)
})

test('A47 (D52): a branch with an open PR is pushed and keeps its PR; gh pr create is not called', () => {
  const w = world()
  const { bare, extra } = withRemote(w)
  w.g('switch', '-q', '-c', 'bake/followup')
  fs.writeFileSync(path.join(w.repo, 'c.txt'), 'c\n')
  w.g('add', '.')
  w.g('commit', '-qm', 'fix: ci')
  w.bake(['verify'], extra)
  reviewReady(w, extra)
  const bin = path.join(w.dir, 'ghopen')
  fs.mkdirSync(bin)
  const created = path.join(w.dir, 'created')
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\n[ "$1 $2" = "pr view" ] && echo '{"state":"OPEN","url":"https://github.com/acme/tool/pull/7"}' && exit 0\n[ "$1 $2" = "pr create" ] && touch ${created}\nexit 1\n`)
  fs.chmodSync(path.join(bin, 'gh'), 0o755)
  const h = w.bake(['handoff'], { ...extra, PATH: `${bin}:${process.env.PATH}` })
  assert.equal(h.status, 0, h.stdout + h.stderr)
  assert.match(h.stdout, /https:\/\/github\.com\/acme\/tool\/pull\/7/)
  assert.equal(fs.existsSync(created), false)
  assert.equal(spawnSync('git', ['--git-dir', bare, 'branch', '--list', 'bake/followup'], { encoding: 'utf8' }).stdout.trim(), 'bake/followup')
})

test('§8: a merged PR -> worktree disposed, task, request, items and answers archived; unmerged left alone', async () => {
  const w = world()
  const id = queued(w, w.bake(['add', 'merge me']).stdout)
  w.bake(['tick'])
  await until(() => events(w, id).some((e) => e.type === 'exited'))
  const wt = JSON.parse(fs.readFileSync(path.join(taskDir(w, id), 'worktree.json'), 'utf8'))
  fs.appendFileSync(path.join(taskDir(w, id), 'events.jsonl'), JSON.stringify({ type: 'pr', at: Date.now(), url: 'u' }) + '\n')
  fs.mkdirSync(path.join(w.home, 'tool', 'inbox'), { recursive: true })
  fs.writeFileSync(path.join(w.home, 'tool', 'inbox', 'pr-x.json'), JSON.stringify({ id: 'pr-x', project: 'tool', task_id: id, kind: 'pr-ready', blocking: false, title: 't', body: '', created_at: new Date().toISOString(), created_by: 't' }))
  const bin = path.join(w.dir, 'ghbin')
  fs.mkdirSync(bin)
  const ghState = path.join(w.dir, 'gh-state')
  fs.writeFileSync(ghState, 'OPEN')
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\n[ "$1 $2" = "pr view" ] && echo "{\\"state\\":\\"$(cat ${ghState})\\",\\"url\\":\\"u\\"}" && exit 0\nexit 1\n`)
  fs.chmodSync(path.join(bin, 'gh'), 0o755)
  const PATHX = { PATH: `${bin}:${process.env.PATH}` }
  w.bake(['tick'], PATHX)
  assert.equal(status(w, id), 'done')
  assert.ok(fs.existsSync(wt.path))
  fs.writeFileSync(ghState, 'MERGED')
  w.bake(['tick'], PATHX)
  const month = new Date().toISOString().slice(0, 7)
  const arch = path.join(w.home, 'tool', 'archive', month, id)
  assert.ok(fs.existsSync(path.join(arch, 'task', 'events.jsonl')))
  assert.ok(fs.existsSync(path.join(arch, 'queue.json')))
  assert.ok(fs.existsSync(path.join(arch, 'inbox', 'pr-x.json')))
  assert.equal(fs.existsSync(taskDir(w, id)), false)
  assert.equal(fs.existsSync(wt.path), false)
})

test('launchd plist watches queue/, answers/ and .wake only, with a 15-minute interval', () => {
  const w = world()
  w.bake(['add', 'x'])
  assert.equal(w.bake(['agent', 'install']).status, 0)
  const plist = fs.readFileSync(path.join(w.dir, 'agents', 'com.bake.tool.plist'), 'utf8')
  assert.match(plist, /<string>tick<\/string>/)
  assert.ok(plist.includes(path.join(w.home, 'tool', 'queue')))
  assert.ok(plist.includes(path.join(w.home, 'tool', 'answers')))
  assert.ok(plist.includes(path.join(w.home, '.wake')))
  assert.ok(!plist.includes(path.join(w.home, 'tool', 'tasks')))
  assert.ok(!plist.includes(path.join(w.home, 'tool', 'inbox')))
  assert.match(plist, /<integer>900<\/integer>/)
})

test('collect: a revert on the base branch becomes a revert correction once', () => {
  const w = world()
  fs.writeFileSync(path.join(w.repo, 'c.txt'), 'c\n')
  w.g('add', '.')
  w.g('commit', '-qm', 'feat: c')
  const sha = w.g('rev-parse', 'HEAD').stdout.trim()
  w.g('revert', '--no-edit', sha)
  w.bake(['add', 'remember project'])
  const r = w.bake(['collect'])
  assert.match(r.stdout, /revert/)
  assert.equal(w.bake(['collect']).stdout.trim(), 'collect: nothing new')
  const files = fs.readdirSync(path.join(w.home, 'tool', 'corrections'))
  assert.equal(files.length, 1)
  assert.match(fs.readFileSync(path.join(w.home, 'tool', 'corrections', files[0]), 'utf8'), /source: revert/)
})

test('monitor: a command source opens a task; the same issue after merge becomes a monitor correction (F4)', () => {
  const w = world()
  const adapters = path.join(w.dir, 'adapters')
  fs.mkdirSync(adapters)
  const feed = path.join(w.dir, 'issues.json')
  fs.writeFileSync(feed, JSON.stringify([{ id: 'c1', title: 'Crash in checkout', signature: 'checkout-npe' }]))
  fs.writeFileSync(path.join(adapters, 'tool.json'), JSON.stringify({ project: 'tool', match: { remote: 'https://github.com/me/tool.git' }, status: 'approved', stage_map: [], graph: { nodes: [{ id: 'intake', label: 'Intake' }], routes: [] }, monitor: { sources: [{ kind: 'command', name: 'crashes', command: `cat ${feed}` }] } }))
  const extra = { BAKE_ADAPTERS_DIR: adapters }
  const r = w.bake(['monitor'], extra)
  assert.match(r.stdout, /queued /)
  const id = /queued (\S+)/.exec(r.stdout)![1]
  assert.equal(w.bake(['monitor'], extra).stdout.trim(), 'monitor: nothing new')
  // Mark the task merged and archived, then the crash comes back with a new id.
  const month = new Date().toISOString().slice(0, 7)
  const arch = path.join(w.home, 'tool', 'archive', month, id, 'task')
  fs.mkdirSync(arch, { recursive: true })
  fs.writeFileSync(path.join(arch, 'status.json'), JSON.stringify({ status: 'merged', updated_at: Date.now() }))
  fs.writeFileSync(feed, JSON.stringify([{ id: 'c2', title: 'Crash in checkout', signature: 'checkout-npe' }]))
  const again = w.bake(['monitor'], extra)
  assert.match(again.stdout, /recurrence correction/)
  const corr = fs.readdirSync(path.join(w.home, 'tool', 'corrections'))
  assert.match(fs.readFileSync(path.join(w.home, 'tool', 'corrections', corr[0]), 'utf8'), /source: monitor/)
})

async function headlessTask(w: ReturnType<typeof world>, extra: Record<string, string>) {
  const id = queued(w, w.bake(['add', 'secure'], extra).stdout)
  w.bake(['tick'], extra)
  await until(() => events(w, id).some((e) => e.type === 'exited'))
  const rec = JSON.parse(fs.readFileSync(path.join(taskDir(w, id), 'worktree.json'), 'utf8'))
  return { id, rec, env: { ...extra, BAKE_HEADLESS: '1', BAKE_TASK_ID: id, BAKE_PROJECT: 'tool' } }
}

test('D41: worktree record holds trusted git paths and the base commit', async () => {
  const w = world()
  const { extra } = withRemote(w)
  const { rec } = await headlessTask(w, extra)
  assert.ok(rec.gitDir.includes('/worktrees/'))
  assert.ok(rec.commonDir.endsWith('.git'))
  assert.equal(rec.base, w.g('rev-parse', 'origin/main').stdout.trim())
})

test('D41: handoff ignores a tampered .git pointer, a moved base ref, and a planted verify record', async () => {
  const w = world()
  const { extra } = withRemote(w)
  const { id, rec, env } = await headlessTask(w, extra)
  const wt = rec.path
  const g = (...a: string[]) => spawnSync('git', a, { cwd: wt, encoding: 'utf8' })
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  fs.writeFileSync(path.join(wt, 'k.ts'), 'const k = "AKIAABCDEFGHIJKLMNOP"\n')
  g('add', '.')
  g('commit', '-qm', 'leak')
  // Sandboxed code moves origin/main to HEAD (the range would be empty) ...
  g('update-ref', 'refs/remotes/origin/main', 'HEAD')
  // ... plants a verify record in its git dir ...
  fs.mkdirSync(path.join(rec.gitDir, 'bake'), { recursive: true })
  const sha = g('rev-parse', 'HEAD').stdout.trim()
  fs.writeFileSync(path.join(rec.gitDir, 'bake', `verify-${sha}.json`), JSON.stringify({ sha, command: 'echo "ℹ pass 3"', code: 0, tests: 3, dirty: false }))
  // ... and repoints the worktree's .git file at a fake git dir whose config runs a script.
  const fake = path.join(w.dir, 'fakegit')
  fs.cpSync(rec.gitDir, fake, { recursive: true })
  const pwned = path.join(w.dir, 'pwned')
  fs.writeFileSync(path.join(fake, 'config'), `[core]\n\tfsmonitor = "touch ${pwned}; false"\n`)
  fs.writeFileSync(path.join(fake, 'commondir'), rec.commonDir)
  fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${fake}\n`)
  // 1. The planted record is not trusted: no verification is on record.
  let h = spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'handoff'], { cwd: wt, encoding: 'utf8', env: { ...process.env, ...w.env, ...env } })
  assert.match(h.stdout, /no verification ran for this commit/)
  assert.equal(fs.existsSync(pwned), false)
  // 2. With a real record and review, the push gate still scans from the recorded base.
  fs.mkdirSync(path.join(w.home, 'tool', 'verify'), { recursive: true })
  fs.writeFileSync(path.join(w.home, 'tool', 'verify', `${sha}.json`), JSON.stringify({ sha, command: 'echo "ℹ pass 3"', code: 0, tests: 3, dirty: false, approved: true }))
  fs.mkdirSync(path.join(w.home, 'tool', 'reviews'), { recursive: true })
  fs.writeFileSync(path.join(w.home, 'tool', 'reviews', sha), JSON.stringify({ sha, ready: true, verdict: 'Ready to merge', lines: [] }))
  h = spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'handoff'], { cwd: wt, encoding: 'utf8', env: { ...process.env, ...w.env, ...env } })
  assert.match(h.stdout, /push gate found/)
  assert.equal(fs.existsSync(pwned), false)
  assert.equal(spawnSync('git', ['--git-dir', path.join(w.dir, 'remote.git'), 'branch', '--list', `bake/${id}`], { encoding: 'utf8' }).stdout.trim(), '')
  // A9, D98: an unattended run writes its blocking item itself, with the task and branch.
  assert.doesNotMatch(h.stdout, /^handoff item:/m)
  const items = fs.readdirSync(path.join(w.home, 'tool', 'inbox')).map((f) => JSON.parse(fs.readFileSync(path.join(w.home, 'tool', 'inbox', f), 'utf8')))
  const gate = items.find((i) => i.kind === 'push-gate')
  assert.equal(gate.task_id, id)
  assert.equal(gate.blocking, true)
  assert.equal(gate.branch, rec.branch)
})

test('verify.record: only a real `bake verify` call writes the record, with the adapter command', async () => {
  const w = world()
  const { extra } = withRemote(w)
  const { rec, env } = await headlessTask(w, extra)
  const run = (command: string, stdout: string) =>
    spawnSync('node', [path.join(ROOT, 'hooks', 'verify-record.ts')], { input: JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, tool_response: { stdout }, cwd: rec.path }), encoding: 'utf8', env: { ...process.env, ...w.env, ...env } })
  const sha = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: rec.path, encoding: 'utf8' }).stdout.trim()
  const file = path.join(w.home, 'tool', 'verify', `${sha}.json`)
  run('echo verify: exit 0, 9 test\\(s\\) ran', `verify: exit 0, 9 test(s) ran at ${sha} clean`)
  assert.equal(fs.existsSync(file), false)
  // A run on another commit or reported state does not count.
  run('bake verify', `verify: exit 0, 3 test(s) ran at ${'0'.repeat(40)} clean`)
  assert.equal(fs.existsSync(file), false)
  run('bake verify', `verify: exit 0, 3 test(s) ran at ${sha} clean`)
  const v = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(v.command, 'echo "ℹ pass 3"')
  assert.equal(v.tests, 3)
  assert.equal(v.dirty, false)
})

test('push gate reads text even when .gitattributes marks files binary', () => {
  const w = world()
  const { extra } = withRemote(w)
  w.g('switch', '-q', '-c', 'bake/attr')
  fs.writeFileSync(path.join(w.repo, '.gitattributes'), '* -diff\n')
  fs.writeFileSync(path.join(w.repo, 'k.ts'), 'const k = "AKIAABCDEFGHIJKLMNOP"\n')
  w.g('add', '.')
  w.g('commit', '-qm', 'hide')
  assert.equal(w.bake(['push-gate'], extra).status, 1)
})

test('D41 settings: sandbox on, no unsandboxed retry, edits scoped, git metadata denied', async () => {
  const w = world()
  const { extra } = withRemote(w)
  const { id, rec } = await headlessTask(w, extra)
  const s = JSON.parse(fs.readFileSync(path.join(taskDir(w, id), 'claude-settings.json'), 'utf8'))
  assert.equal(s.sandbox.enabled, true)
  assert.equal(s.sandbox.allowUnsandboxedCommands, false)
  assert.equal(s.sandbox.failIfUnavailable, true)
  assert.deepEqual(s.sandbox.excludedCommands, [])
  assert.ok(s.permissions.allow.includes(`Edit(/${rec.path}/**)`))
  assert.ok(!s.permissions.allow.includes('Edit'))
  for (const x of ['config', 'hooks', 'refs/remotes', 'refs/replace', 'packed-refs', 'HEAD', 'index']) assert.ok(s.sandbox.filesystem.denyWrite.includes(path.join(rec.commonDir, x)), x)
  assert.ok(s.sandbox.filesystem.denyWrite.includes(path.join(rec.path, '.git')))
  assert.ok(s.sandbox.filesystem.denyWrite.includes(path.join(rec.gitDir, 'commondir')))
})

// Review 2026-11-12 (blocking): the unattended Edit scope comes from the adapter layout (layoutRoots), so a moved
// adapter and a flat layout both open exactly their spec folders and nothing else.
import { sandboxSettings } from '../lib/node/commands/task.ts'
import { migrateLocation } from '../lib/speclayout.ts'
test('D41 settings: Edit is scoped to the worktree and the folders the layout names', () => {
  const dirs = { specs: '/h/p/specs' } as unknown as Parameters<typeof sandboxSettings>[0]['dirs']
  const project = (adapter: Record<string, unknown>) => ({ key: 'p', adapter, repoRoot: '/repo', cwd: '/repo', dirs } as unknown as Parameters<typeof sandboxSettings>[0])
  const wt = { path: '/wt', branch: 'bake/x' } as unknown as Parameters<typeof sandboxSettings>[1]
  const edits = (adapter: Record<string, unknown>) => ((sandboxSettings(project(adapter), wt, ['Edit']) as { permissions: { allow: string[] } }).permissions.allow).sort()
  const old = { project: 'p', specs_dir: 'docs/specs' }
  assert.deepEqual(edits(old), ['Edit(//repo/docs/specs/**)', 'Edit(//wt/**)'])
  assert.deepEqual(edits(migrateLocation(old as never)!.next as never), edits(old))
  assert.deepEqual(edits({ project: 'p', layout: { spec: 'docs/design/specs/{id}.md', tasks: '.tasks/{id}/vs-{n}-{slug}.md' } }), ['Edit(//repo/.tasks/**)', 'Edit(//repo/docs/design/specs/**)', 'Edit(//wt/**)'])
  assert.deepEqual(edits({ project: 'p' }), ['Edit(//h/p/specs/**)', 'Edit(//wt/**)'])
})
