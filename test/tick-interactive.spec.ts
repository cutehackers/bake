// D45, A27 (tick part): an interactive task is manual; tick archives it after a merge or `ended abandoned`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { computeStatus, shouldAskPr } from '../lib/record/status.ts'
import type { StatusInput } from '../lib/record/status.ts'
import type { TaskEvent } from '../lib/record/fold.ts'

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
  const env = { BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_CLAUDE_BIN: fakeClaude, BAKE_NO_LAUNCHCTL: '1', BAKE_LAUNCH_AGENTS_DIR: path.join(dir, 'agents'), PATH: `${bin}:${process.env.PATH}` }
  const bake = (args: string[]) => spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: repo, encoding: 'utf8', env: { ...process.env, ...env, BAKE_GH_ACCOUNTS: process.env.BAKE_GH_ACCOUNTS ?? '' } })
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
  // Fresh lines: an idle task is asked about (D106), a live one is not.
  const at = Date.now()
  const fresh = [{ ...created, at }, { ...bound, at }, { ...stage, at }]
  w.write('t-live', fresh)
  w.write('t-gone', fresh)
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

// D99, D101: tick closes status items whose PR ended or that a newer item replaced; prune shows the same first.
function putItem(home: string, id: string, kind: string, title: string, at: string, more: Record<string, unknown> = {}) {
  const dir = path.join(home, 'tool', 'inbox')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ id, project: 'tool', task_id: null, kind, blocking: kind !== 'pr-ready' && kind !== 'promotion', title, body: '', created_at: at, created_by: 'test', ...more }))
}
const answerOf = (home: string, id: string) => {
  const f = path.join(home, 'tool', 'answers', `${id}.json`)
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null
}

test('D99: tick closes superseded status items, and every status item of a merged PR; proposals stay', () => {
  const w = world()
  putItem(w.home, 'pg-1', 'push-gate', 'push gate found 1 finding(s) on feat/a', '2026-11-01T00:00:00Z')
  putItem(w.home, 'pg-2', 'push-gate', 'push gate found 2 finding(s) on feat/a', '2026-11-02T00:00:00Z')
  putItem(w.home, 'pr-1', 'pr-ready', 'PR ready to merge: a', '2026-11-03T00:00:00Z', { branch: 'feat/a' })
  putItem(w.home, 'pm-1', 'promotion', 'promote', '2026-11-01T00:00:00Z', { branch: 'feat/a' })
  // The PR is open: only the superseded item closes.
  let r = w.bake(['tick'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /closed pg-1 \(superseded\)/)
  assert.deepEqual([answerOf(w.home, 'pg-1')?.closed_by, answerOf(w.home, 'pg-1')?.reason], ['tick', 'superseded'])
  assert.equal(answerOf(w.home, 'pg-2'), null)
  fs.writeFileSync(w.ghState, 'MERGED')
  r = w.bake(['tick'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(answerOf(w.home, 'pg-2')?.reason, 'pr-merged')
  assert.equal(answerOf(w.home, 'pr-1')?.reason, 'pr-merged')
  assert.equal(answerOf(w.home, 'pm-1'), null)
  // Item files stay; the open list no longer has them.
  assert.equal(w.inbox().length, 4)
  assert.doesNotMatch(w.bake(['inbox']).stdout, /pg-|pr-1/)
  assert.match(w.bake(['inbox', '--proposals']).stdout, /pm-1/)
})

test('D101: inbox prune lists what it would close and closes only with --apply', () => {
  const w = world()
  fs.writeFileSync(w.ghState, 'CLOSED')
  putItem(w.home, 'vw-1', 'verify-weak', 'not pushing feat/b: no test ran', '2026-11-01T00:00:00Z')
  putItem(w.home, 'f-1', 'failed', 'working tree is not clean', '2026-11-01T00:00:00Z')
  // prune reads the repository from project.json, as for a project with no adapter.
  w.bake(['metrics'])
  const preview = w.bake(['inbox', 'prune'])
  assert.equal(preview.status, 0, preview.stderr)
  assert.match(preview.stdout, /would close tool\/vw-1 {2}pr-closed/)
  assert.doesNotMatch(preview.stdout, /f-1/)
  assert.equal(answerOf(w.home, 'vw-1'), null)
  const applied = w.bake(['inbox', 'prune', '--apply'])
  assert.match(applied.stdout, /closed tool\/vw-1/)
  assert.equal(answerOf(w.home, 'vw-1')?.closed_by, 'tick')
  assert.equal(answerOf(w.home, 'f-1'), null)
  assert.match(w.bake(['inbox', 'prune']).stdout, /nothing to close/)
})

// D102: gh that only the second account can see; D104: a branch with no PR that is gone everywhere.
function ghWorld(script: string) {
  const w = world()
  const bin = path.join(path.dirname(w.home), 'ghbin')
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\n${script}\nexit 1\n`)
  return w
}

test('D102: a repository the active gh account cannot see is asked again as another logged-in account', () => {
  const w = ghWorld(`[ "$1 $2 $3" = "auth token --user" ] && [ "$4" = "second" ] && echo tok-2 && exit 0
[ "$1 $2" = "pr view" ] && [ "$GH_TOKEN" = "tok-2" ] && echo '{"state":"MERGED","url":"u"}' && exit 0
[ "$1 $2" = "pr view" ] && echo "GraphQL: Could not resolve to a Repository with the name 'me/tool'. (repository)" >&2 && exit 1`)
  putItem(w.home, 'pr-1', 'pr-ready', 'PR ready to merge: a', '2026-11-03T00:00:00Z', { branch: 'feat/a' })
  w.bake(['metrics'])
  process.env.BAKE_GH_ACCOUNTS = 'second'
  try {
    const r = w.bake(['inbox', 'prune', '--apply'])
    assert.match(r.stdout, /closed tool\/pr-1 {2}pr-merged/, r.stderr)
  } finally {
    delete process.env.BAKE_GH_ACCOUNTS
  }
})

test('D104 (2): a status item whose branch has no PR and is in neither the checkout nor the remote closes', () => {
  const w = ghWorld(`[ "$1 $2" = "pr view" ] && echo 'no pull requests found for branch' >&2 && exit 1
[ "$1 $2" = "api repos/me/tool" ] && echo '{}' && exit 0
[ "$1" = "api" ] && echo 'gh: Branch not found (HTTP 404)' >&2 && exit 1`)
  putItem(w.home, 'vw-gone', 'verify-weak', 'not pushing feat/gone: no test ran', '2026-11-01T00:00:00Z')
  putItem(w.home, 'vw-here', 'verify-weak', 'not pushing main: no test ran', '2026-11-01T00:00:00Z')
  w.bake(['metrics'])
  const r = w.bake(['inbox', 'prune'])
  assert.match(r.stdout, /would close tool\/vw-gone {2}branch-gone/, r.stderr)
  // main is a branch of the checkout: it stays.
  assert.doesNotMatch(r.stdout, /vw-here/)
})

test('D104 (2): a repository gh cannot see closes nothing as branch-gone', () => {
  const w = ghWorld(`[ "$1 $2" = "pr view" ] && echo 'no pull requests found for branch' >&2 && exit 1
[ "$1 $2" = "api repos/me/tool" ] && echo 'gh: Not Found (HTTP 404)' >&2 && exit 1
[ "$1" = "api" ] && echo 'gh: Not Found (HTTP 404)' >&2 && exit 1`)
  putItem(w.home, 'vw-gone', 'verify-weak', 'not pushing feat/gone: no test ran', '2026-11-01T00:00:00Z')
  w.bake(['metrics'])
  assert.match(w.bake(['inbox', 'prune']).stdout, /nothing to close/)
})

// D106: ended pr with no PR anywhere is archived; an idle task asks once and is archived on Finished.
test('D106: ended pr with no PR address and no PR on the branch is archived', () => {
  const ended: TaskEvent = { type: 'ended', at: 5, reason: 'pr', branch: 'main' }
  assert.deepEqual(computeStatus(base({ events: [created, ended], pr: 'none' })).action, { kind: 'archive' })
  // With a PR address it waits for the merge.
  const withPr: TaskEvent = { type: 'ended', at: 5, reason: 'pr', branch: 'b', pr: 'u' }
  assert.deepEqual(computeStatus(base({ events: [created, withPr], pr: 'none' })).action, { kind: 'none' })
})

test('D106: a task idle for three days asks once; Finished archives it, Keep open leaves it', () => {
  const day = 24 * 60 * 60_000
  const now = Date.parse('2026-11-20T00:00:00Z')
  const last: TaskEvent = { ...stage, at: now - 3 * day - 1 }
  const evs = [{ ...created, at: last.at - 10 }, { ...bound, at: last.at - 5 }, last]
  const r = computeStatus(base({ now, taskId: 't1', events: evs }))
  assert.deepEqual(r, { status: 'manual', action: { kind: 'ensure-idle-item', item_id: 't1'.replace(/^/, 'idle-') + '-2026-11-16' } })
  assert.deepEqual(computeStatus(base({ now, taskId: 't1', events: evs, answers: new Set(['idle-t1-2026-11-16']), answerChoices: { 'idle-t1-2026-11-16': 'Finished' } })).action, { kind: 'archive' })
  assert.deepEqual(computeStatus(base({ now, taskId: 't1', events: evs, answers: new Set(['idle-t1-2026-11-16']), answerChoices: { 'idle-t1-2026-11-16': 'Keep open' } })).action, { kind: 'none' })
  // Not idle yet.
  assert.deepEqual(computeStatus(base({ now: last.at + 2 * day, taskId: 't1', events: evs })).action, { kind: 'none' })
})

test('D126 (1): a task idle for three days whose PR was merged or closed is archived without a question', () => {
  const day = 24 * 60 * 60_000
  const now = Date.parse('2026-11-20T00:00:00Z')
  const last: TaskEvent = { ...stage, at: now - 3 * day - 1 }
  const evs = [{ ...created, at: last.at - 10 }, { ...bound, at: last.at - 5 }, last]
  assert.deepEqual(computeStatus(base({ now, taskId: 't1', events: evs, pr: 'closed' })).action, { kind: 'archive' })
  assert.deepEqual(computeStatus(base({ now, taskId: 't1', events: evs, pr: 'merged' })).action, { kind: 'archive' })
  assert.equal(computeStatus(base({ now, taskId: 't1', events: evs, pr: 'open' })).action.kind, 'ensure-idle-item')
  // Still moving: D57 keeps a closed PR of a task that is not auto.
  assert.deepEqual(computeStatus(base({ now: last.at + day, taskId: 't1', events: evs, pr: 'closed' })).action, { kind: 'none' })
})

test('D126 (1): tick asks gh about the branch of an idle interactive task that has no pushed or pr line', () => {
  const day = 24 * 60 * 60_000
  const view = (updatedAt: number) => ({ mode: 'interactive' as const, updatedAt })
  assert.equal(shouldAskPr(view(1_000), false, 1_000 + 3 * day + 1), true)
  assert.equal(shouldAskPr(view(1_000), false, 1_000 + day), false)
  assert.equal(shouldAskPr({ mode: 'unattended', updatedAt: 1_000 }, false, 1_000 + 4 * day), false)
  assert.equal(shouldAskPr(view(1_000), true, 1_000), true)
})

test('D105: floor and bake tasks draw a task row the same way', async () => {
  const { taskListRow, foldRecord } = await import('../lib/record/fold.ts')
  const v = foldRecord('t1', [created, bound, stage])
  assert.deepEqual(taskListRow('t1', v, null, null), { status: 'manual', title: 't', listed: true })
  assert.deepEqual(taskListRow('t1', v, { status: 'failed' }, { title: 'req' }), { status: 'failed', title: 't', listed: true })
  const u = foldRecord('q1', [])
  assert.deepEqual(taskListRow('q1', u, null, { title: 'queued' }), { status: 'pending', title: 'queued', listed: true })
  assert.equal(taskListRow('x', u, null, null).listed, false)
  const e = foldRecord('t2', [created, { type: 'ended', at: 9, reason: 'pr', branch: 'b', pr: 'u' }])
  assert.equal(taskListRow('t2', e, null, null).listed, false)
  assert.equal(taskListRow('t1', v, { status: 'merged' }, null).listed, false)
})

test('D105, D106, D107: tick of one project archives an agentless project task and asks about an idle one', () => {
  const w = world()
  // A second project with no launchd plist, found through project.json.
  const other = path.join(w.home, 'side')
  const oldAt = Date.now() - 4 * 24 * 60 * 60_000
  const mk = (id: string, evs: TaskEvent[]) => {
    fs.mkdirSync(path.join(other, 'tasks', id), { recursive: true })
    fs.writeFileSync(path.join(other, 'tasks', id, 'events.jsonl'), evs.map((e) => JSON.stringify(e) + '\n').join(''))
  }
  fs.mkdirSync(other, { recursive: true })
  fs.writeFileSync(path.join(other, 'project.json'), JSON.stringify({ repo: path.dirname(w.home) + '/tool', remote: 'https://github.com/me/side.git' }))
  mk('s-main', [{ ...created, project: 'side', at: oldAt }, { type: 'ended', at: oldAt + 1, reason: 'pr', branch: 'main' }])
  mk('s-idle', [{ ...created, project: 'side', title: 'idle one', at: oldAt }, { ...bound, at: oldAt + 1 }])
  fs.mkdirSync(path.join(other, 'tasks', 'junk'))
  fs.writeFileSync(path.join(other, 'tasks', '.DS_Store'), '')
  fs.writeFileSync(w.ghState, 'NONE')
  const bin = path.join(path.dirname(w.home), 'ghbin')
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\n[ "$1 $2" = "pr view" ] && echo 'no pull requests found for branch' >&2 && exit 1\nexit 1\n`)
  const r = w.bake(['tick'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(fs.existsSync(path.join(other, 'tasks', 's-main')), false)
  const idleItem = fs.readdirSync(path.join(other, 'inbox')).find((n) => n.startsWith('idle-s-idle-'))
  assert.ok(idleItem)
  const item = JSON.parse(fs.readFileSync(path.join(other, 'inbox', idleItem!), 'utf8'))
  assert.deepEqual([item.kind, item.blocking, item.questions[0].options], ['idle-task', false, ['Finished', 'Keep open']])
  // The person answers Finished; the next tick archives it.
  assert.equal(w.bake(['answer', item.id, '--option', '1', '--project', 'side']).status, 0)
  w.bake(['tick'])
  assert.equal(fs.existsSync(path.join(other, 'tasks', 's-idle')), false)
  // Junk is not a task.
  assert.doesNotMatch(w.bake(['tasks', '--project', 'side']).stdout, /junk|DS_Store/)
})

test('D108: bake inbox plan prints the item plan; bake open --terminal starts claude in a Terminal window', () => {
  const w = world()
  putItem(w.home, 'improvement-1', 'improvement', 'improvement ready: x', '2026-11-01T00:00:00Z', { body: 'a\n{"pass":3}\nAccept with: bake improve accept c-1', details: { candidate: 'c-1' } })
  const r = w.bake(['inbox', 'plan', 'improvement-1'])
  assert.equal(r.status, 0, r.stderr)
  const plan = JSON.parse(r.stdout)
  assert.deepEqual(plan.actions[0], { label: 'Accept', args: ['improve', 'accept', 'c-1', '--project', 'tool'], recommended: true })
  assert.equal(plan.reason, '{"pass":3}')
  assert.notEqual(w.bake(['inbox', 'plan', 'nope']).status, 0)
  // --terminal hands osascript a Terminal script that resumes the task's session.
  w.write('t-open', [{ ...created, at: Date.now() }, { type: 'started', at: Date.now(), session_id: 'sess-1' }])
  putItem(w.home, 'interactive-t-open', 'interactive', 't needs a person', '2026-11-01T00:00:00Z', { task_id: 't-open' })
  const fake = path.join(path.dirname(w.home), 'osascript.sh')
  const log = path.join(path.dirname(w.home), 'osascript.log')
  fs.writeFileSync(fake, `#!/bin/sh\nprintf '%s\\n' "$@" >> ${log}\n`)
  fs.chmodSync(fake, 0o755)
  process.env.BAKE_OSASCRIPT = fake
  try {
    const o = w.bake(['open', 't-open', '--terminal'])
    assert.equal(o.status, 0, o.stderr)
  } finally {
    delete process.env.BAKE_OSASCRIPT
  }
  // Opening the task answers its interactive item (D108).
  assert.deepEqual([answerOf(w.home, 'interactive-t-open')?.closed_by, answerOf(w.home, 'interactive-t-open')?.reason], ['person', 'opened'])
  const script = fs.readFileSync(log, 'utf8')
  assert.match(script, /tell application "Terminal" to do script ".*claude .*'--resume' 'sess-1'/)
  // An interactive task resumes the session that holds it.
  w.write('t-held', [{ ...created, at: Date.now() }, { ...bound, at: Date.now(), session_id: 'held-1' }])
  process.env.BAKE_OSASCRIPT = fake
  try {
    assert.equal(w.bake(['open', 't-held', '--terminal']).status, 0)
  } finally {
    delete process.env.BAKE_OSASCRIPT
  }
  assert.match(fs.readFileSync(log, 'utf8'), /'--resume' 'held-1'/)
})
