// D45, A27 (tick part): an interactive task is manual; tick archives it after a merge or `ended abandoned`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { computeStatus } from '../lib/status.ts'
import type { StatusInput, TaskEvent } from '../lib/status.ts'

const ROOT = path.resolve(import.meta.dirname, '..')

const base = (over: Partial<StatusInput> = {}): StatusInput => ({
  now: 10_000_000,
  statusFile: null,
  events: [],
  lockHeld: false,
  answers: new Set(),
  pr: 'none',
  queued: false,
  taskMinutes: 60,
  ...over,
})

const created: TaskEvent = { type: 'created', at: 1, mode: 'interactive', title: 't', project: 'tool' }
const bound: TaskEvent = { type: 'bound', at: 2, session_id: 's1' }
const stage: TaskEvent = { type: 'stage', at: 3, session_id: 's1', stage: 'implement', route: null, done: [], waiting: false, uncertain: false, actor: null }

test('interactive task with no status.json and no queue request is manual, not failed', () => {
  assert.deepEqual(computeStatus(base({ events: [created, bound, stage] })), { status: 'manual', action: { kind: 'none' } })
})

test('interactive task is never launched, resumed or killed', () => {
  const sf = { status: 'launching' as const, launched_at: 0, launch_attempts: 2 }
  assert.deepEqual(computeStatus(base({ statusFile: sf, queued: true, events: [created] })), { status: 'manual', action: { kind: 'none' } })
  const asked: TaskEvent = { type: 'asked', at: 4, item_id: 'q1' }
  const started: TaskEvent = { type: 'started', at: 3, session_id: 's' }
  assert.equal(computeStatus(base({ events: [created, started, asked], answers: new Set(['q1']) })).action.kind, 'none')
  assert.equal(computeStatus(base({ events: [created, started] })).action.kind, 'none')
})

test('interactive task ended abandoned is archived; ended pr waits for the merge', () => {
  const abandoned: TaskEvent = { type: 'ended', at: 5, reason: 'abandoned' }
  assert.deepEqual(computeStatus(base({ events: [created, abandoned] })).action, { kind: 'archive' })
  const ended: TaskEvent = { type: 'ended', at: 5, reason: 'pr', branch: 'b', pr: 'u' }
  assert.deepEqual(computeStatus(base({ events: [created, ended], pr: 'open' })), { status: 'manual', action: { kind: 'none' } })
  assert.equal(computeStatus(base({ events: [created, ended], pr: 'merged' })).status, 'merged')
})

test('D57: an auto task with a closed PR is archived; a bake task new task with a closed PR is not', () => {
  const auto: TaskEvent = { ...created, auto: true }
  const pr: TaskEvent = { type: 'pr', at: 5, url: 'u' }
  assert.deepEqual(computeStatus(base({ events: [auto, pr], pr: 'closed' })), { status: 'manual', action: { kind: 'archive' } })
  assert.deepEqual(computeStatus(base({ events: [auto, pr], pr: 'open' })), { status: 'manual', action: { kind: 'none' } })
  assert.deepEqual(computeStatus(base({ events: [created, pr], pr: 'closed' })), { status: 'manual', action: { kind: 'none' } })
})

test('without a created line nothing changes: no request and no events still fails', () => {
  assert.equal(computeStatus(base({ events: [bound, stage] })).status, 'failed')
})

function world() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-tick-int-'))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  g('remote', 'add', 'origin', 'https://github.com/me/tool.git')
  fs.writeFileSync(path.join(repo, 'README.md'), 'x\n')
  g('add', '.')
  g('commit', '-qm', 'init')
  fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
  const bin = path.join(dir, 'ghbin')
  fs.mkdirSync(bin)
  const ghState = path.join(dir, 'gh-state')
  fs.writeFileSync(ghState, 'OPEN')
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\n[ "$1 $2" = "pr view" ] && echo "{\\"state\\":\\"$(cat ${ghState})\\",\\"url\\":\\"u\\"}" && exit 0\nexit 1\n`)
  fs.chmodSync(path.join(bin, 'gh'), 0o755)
  const fakeClaude = path.join(dir, 'claude-must-not-run.sh')
  const claudeLog = path.join(dir, 'claude.log')
  fs.writeFileSync(fakeClaude, `#!/bin/sh\necho ran >> ${claudeLog}\n`)
  fs.chmodSync(fakeClaude, 0o755)
  const env = { BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_CLAUDE_BIN: fakeClaude, BAKE_NO_LAUNCHCTL: '1', PATH: `${bin}:${process.env.PATH}` }
  const bake = (args: string[]) => spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: repo, encoding: 'utf8', env: { ...process.env, ...env } })
  const taskDir = (id: string) => path.join(home, 'tool', 'tasks', id)
  const write = (id: string, evs: TaskEvent[]) => {
    fs.mkdirSync(taskDir(id), { recursive: true })
    fs.appendFileSync(path.join(taskDir(id), 'events.jsonl'), evs.map((e) => JSON.stringify(e) + '\n').join(''))
  }
  const status = (id: string) => JSON.parse(fs.readFileSync(path.join(taskDir(id), 'status.json'), 'utf8')).status as string
  const inbox = () => {
    const d = path.join(home, 'tool', 'inbox')
    return fs.existsSync(d) ? fs.readdirSync(d) : []
  }
  const archived = (id: string) => fs.existsSync(path.join(home, 'tool', 'archive', new Date().toISOString().slice(0, 7), id, 'task', 'events.jsonl'))
  return { home, ghState, bake, taskDir, write, status, inbox, archived, claudeLog }
}

test('A27 tick: interactive task is manual with no inbox item; archived after merge (pushed branch) or abandon', () => {
  const w = world()
  w.write('t-live', [created, bound, stage])
  w.write('t-gone', [created, bound, stage])
  let r = w.bake(['tick'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(w.status('t-live'), 'manual')
  assert.equal(w.status('t-gone'), 'manual')
  assert.deepEqual(w.inbox(), [])
  assert.equal(fs.existsSync(w.claudeLog), false)

  // What `bake task end <id> pr --branch b --pr u` and `bake task end <id> abandoned` append.
  w.write('t-live', [{ type: 'pushed', at: 10, branch: 'feat/x' }, { type: 'pr', at: 11, url: 'u' }, { type: 'ended', at: 12, reason: 'pr', branch: 'feat/x', pr: 'u' }])
  w.write('t-gone', [{ type: 'ended', at: 10, reason: 'abandoned' }])
  r = w.bake(['tick'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(w.status('t-live'), 'manual')
  assert.ok(w.archived('t-gone'))
  assert.equal(fs.existsSync(w.taskDir('t-gone')), false)

  fs.writeFileSync(w.ghState, 'MERGED')
  r = w.bake(['tick'])
  assert.equal(r.status, 0, r.stderr)
  assert.ok(w.archived('t-live'))
  assert.equal(fs.existsSync(w.taskDir('t-live')), false)
  assert.deepEqual(w.inbox(), [])
  assert.equal(fs.existsSync(w.claudeLog), false)
})
