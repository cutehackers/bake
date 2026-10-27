// D45 hook side: a session binds to a task from `bake task` output, seeds from the record, and appends
// `bound`, `unbound` and `stage` lines to tasks/<task-id>/events.jsonl (A21, A22, A23, A27 unattended, A30 hook).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const KEY = 'my-tool'
const TASK = '20261023-add-a-flag-ab12'

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-taskhook-'))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'repo')
  fs.mkdirSync(repo)
  fs.mkdirSync(home)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo })
  g('init', '-q')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  g('remote', 'add', 'origin', 'https://github.com/me/my-tool.git')
  fs.writeFileSync(path.join(repo, 'a.txt'), 'a')
  g('add', '.')
  g('commit', '-qm', 'init')
  const taskDir = (id = TASK) => path.join(home, KEY, 'tasks', id)
  const events = (id = TASK) => path.join(taskDir(id), 'events.jsonl')
  const lines = (id = TASK): Record<string, unknown>[] =>
    fs.existsSync(events(id)) ? fs.readFileSync(events(id), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
  const state = (sid: string) => JSON.parse(fs.readFileSync(path.join(home, KEY, 'state', `${sid}.json`), 'utf8'))
  // What `bake task new` writes before the hook sees its output.
  const created = (id = TASK) => {
    fs.mkdirSync(taskDir(id), { recursive: true })
    fs.appendFileSync(events(id), JSON.stringify({ type: 'created', at: Date.now(), mode: 'interactive', title: 'add a flag', project: KEY }) + '\n')
  }
  return { home, repo, taskDir, events, lines, state, created }
}

type Box = ReturnType<typeof sandbox>

function hook(name: string, input: Record<string, unknown>, env: Record<string, string | undefined>) {
  const e: Record<string, string | undefined> = { ...process.env, BAKE_NO_NOTIFY: '1', ...env }
  delete e.BAKE_TASK_ID
  if (env.BAKE_TASK_ID) e.BAKE_TASK_ID = env.BAKE_TASK_ID
  const r = spawnSync('node', [path.join(ROOT, 'hooks', `${name}.ts`)], { input: JSON.stringify(input), encoding: 'utf8', env: e as NodeJS.ProcessEnv })
  return { code: r.status, out: r.stdout, err: r.stderr }
}

function session(s: Box, sid: string, env: Record<string, string> = {}) {
  const e = { BAKE_HOME: s.home, ...env }
  const base = { session_id: sid, cwd: s.repo }
  return {
    prompt: (text: string) => hook('stage-prompt', { ...base, hook_event_name: 'UserPromptSubmit', prompt: text }, e),
    pre: (tool: string, input: Record<string, unknown>) => hook('stage-detect', { ...base, hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input }, e),
    // A Bash call with both hook events; the result is what the command printed.
    bash: (command: string, stdout = '') => {
      hook('stage-detect', { ...base, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }, e)
      return hook('stage-detect', { ...base, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '', interrupted: false } }, e)
    },
  }
}

const types = (ls: Record<string, unknown>[]) => ls.map((l) => (l.type === 'stage' ? `stage:${l.session_id}:${l.stage}` : l.type === 'created' ? 'created' : `${l.type}:${l.session_id}`))

test('A21: bake task new binds the session; each stage change then adds one stage line', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  a.prompt('/bake add a flag')
  s.created()
  assert.equal(a.bash('bake task new "add a flag"', `task: ${TASK}\n`).code, 0)
  assert.deepEqual(types(s.lines()), ['created', 'bound:SA', 'stage:SA:intake'])
  assert.equal(s.state('SA').task_id, TASK)
  a.bash('bake stage triage')
  a.pre('Edit', { file_path: 'x.ts' })
  a.bash('bake verify')
  a.bash('bake handoff')
  assert.deepEqual(types(s.lines()).slice(3), ['stage:SA:triage', 'stage:SA:implement', 'stage:SA:verify', 'stage:SA:handoff'])
  const last = s.lines().at(-1)!
  // D52 adds rework, rounds and blocked to the stage line.
  assert.deepEqual(Object.keys(last).sort(), ['actor', 'at', 'blocked', 'done', 'rework', 'rounds', 'route', 'session_id', 'stage', 'type', 'uncertain', 'waiting'])
})

test('A22: bake task bind seeds the receiving session; only the holder writes stage lines', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  const b = session(s, 'SB')
  a.prompt('/bake add a flag')
  s.created()
  a.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  a.bash('bake route design-first')
  a.bash('bake stage spec-review')
  a.pre('AskUserQuestion', { questions: [{ question: 'Spec?', options: [{ label: 'Approve' }] }] })
  assert.equal(s.state('SA').waiting, true)
  b.bash(`bake task bind ${TASK}`, `task: ${TASK}\n`)
  const sb = s.state('SB')
  assert.equal(sb.task_id, TASK)
  assert.equal(sb.stage, 'spec-review')
  assert.equal(sb.route, 'design-first')
  assert.equal(sb.waiting, false)
  assert.deepEqual(types(s.lines()).slice(-2), ['bound:SB', 'stage:SB:spec-review'])
  const n = s.lines().length
  a.bash('bake stage plan')
  assert.equal(s.lines().length, n)
  assert.equal(s.state('SA').task_id, TASK)
  b.bash('bake stage implement')
  assert.deepEqual(types(s.lines()).slice(n), ['stage:SB:implement'])
})

test('A23: a new /bake in a bound session unbinds with reset; bake task unbind unbinds', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  a.prompt('/bake add a flag')
  s.created()
  a.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  a.bash('bake stage triage')
  const n = s.lines().length
  a.prompt('/bake something else')
  const after = s.lines().slice(n)
  assert.deepEqual(types(after), ['unbound:SA'])
  assert.equal(after[0].reason, 'reset')
  assert.equal(s.state('SA').task_id, null)
  assert.equal(s.state('SA').stage, 'intake')

  const T2 = '20261023-second-cd34'
  s.created(T2)
  a.bash('bake task new second', `task: ${T2}\n`)
  assert.equal(s.state('SA').task_id, T2)
  a.bash('bake task unbind', 'task: none\n')
  const l2 = s.lines(T2).at(-1)!
  assert.equal(l2.type, 'unbound')
  assert.equal(l2.reason, 'unbind')
  assert.equal(s.state('SA').task_id, null)
  // Unbound: stage changes no longer reach either record.
  const m = s.lines(T2).length
  a.bash('bake stage plan')
  assert.equal(s.lines(T2).length, m)
})

test('binding another task unbinds the previous one first', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  a.prompt('/bake x')
  s.created()
  a.bash('bake task new x', `task: ${TASK}\n`)
  const T2 = '20261023-other-ef56'
  s.created(T2)
  a.bash(`bake task bind ${T2}`, `task: ${T2}\n`)
  const prev = s.lines().at(-1)!
  assert.equal(prev.type, 'unbound')
  assert.equal(prev.reason, 'unbind')
  assert.deepEqual(types(s.lines(T2)), ['created', 'bound:SA', 'stage:SA:intake'])
  assert.equal(s.state('SA').task_id, T2)
})

test('a failed bind (no task line) or a subagent call does not bind', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  a.prompt('/bake x')
  s.created()
  a.bash(`bake task bind ${TASK}`, 'bake: no such task\n')
  assert.equal(s.state('SA').task_id ?? null, null)
  hook('stage-detect', { session_id: 'SA', cwd: s.repo, hook_event_name: 'PostToolUse', tool_name: 'Bash', agent_id: 'sub', tool_input: { command: `bake task bind ${TASK}` }, tool_response: { stdout: `task: ${TASK}\n` } }, { BAKE_HOME: s.home })
  assert.equal(s.state('SA').task_id ?? null, null)
  assert.deepEqual(types(s.lines()), ['created'])
})

test('an ended task gets no more bound or stage lines (spec §3.3)', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  const b = session(s, 'SB')
  a.prompt('/bake x')
  s.created()
  a.bash('bake task new x', `task: ${TASK}\n`)
  fs.appendFileSync(s.events(), JSON.stringify({ type: 'ended', at: Date.now(), reason: 'pr', pr: 'https://github.com/me/my-tool/pull/1' }) + '\n')
  const n = s.lines().length
  // The holding session changes stage after the end: nothing is appended.
  a.bash('bake stage triage')
  assert.equal(s.state('SA').stage, 'triage')
  assert.equal(s.lines().length, n)
  // A bind to the ended task (bake task bind refuses it; a stray task line must not bind either) writes nothing.
  b.prompt('/bake y')
  b.bash(`bake task bind ${TASK}`, `task: ${TASK}\n`)
  assert.equal(s.lines().length, n)
  assert.equal(s.state('SB').task_id ?? null, null)
})

test('A27 unattended: BAKE_TASK_ID sessions write stage lines and are not unbound by /bake', () => {
  const s = sandbox()
  const T = '20261023-run-0001'
  fs.mkdirSync(s.taskDir(T), { recursive: true })
  fs.writeFileSync(s.events(T), JSON.stringify({ type: 'started', at: 1, session_id: 'SU' }) + '\n')
  const u = session(s, 'SU', { BAKE_TASK_ID: T })
  u.prompt('/bake run it')
  assert.equal(s.state('SU').task_id, T)
  u.bash('bake stage triage')
  u.prompt('/bake again')
  u.bash('bake task unbind', 'task: none\n')
  assert.equal(s.state('SU').task_id, T)
  const ls = s.lines(T)
  assert.ok(!ls.some((l) => l.type === 'unbound'))
  assert.deepEqual(
    ls.filter((l) => l.type === 'stage').map((l) => l.stage),
    ['intake', 'triage', 'intake'],
  )
})

test('an unreadable or missing record: state file only, no record lines, no folder made', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  a.prompt('/bake x')
  s.created()
  a.bash('bake task new x', `task: ${TASK}\n`)
  // Archived: the folder is gone. The stage still moves, nothing recreates the folder.
  fs.rmSync(s.taskDir(), { recursive: true })
  assert.equal(a.bash('bake stage triage').code, 0)
  assert.equal(s.state('SA').stage, 'triage')
  assert.ok(!fs.existsSync(s.taskDir()))
  // A record that cannot be read: bind writes no bound line and sets no pointer.
  const T3 = '20261023-broken-9999'
  fs.mkdirSync(s.events(T3), { recursive: true })
  const b = session(s, 'SB')
  b.prompt('/bake y')
  assert.equal(b.bash(`bake task bind ${T3}`, `task: ${T3}\n`).code, 0)
  assert.equal(s.state('SB').task_id ?? null, null)
})

test('A30: unwritable BAKE_HOME: the bind hook exits 0 with no output', () => {
  const s = sandbox()
  const r = hook('stage-detect', { session_id: 'SA', cwd: s.repo, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: `bake task bind ${TASK}` }, tool_response: { stdout: `task: ${TASK}\n` } }, { BAKE_HOME: '/dev/null/nope' })
  assert.equal(r.code, 0)
  assert.equal(r.out, '')
  const p = hook('stage-prompt', { session_id: 'SA', cwd: s.repo, hook_event_name: 'UserPromptSubmit', prompt: '/bake x' }, { BAKE_HOME: '/dev/null/nope' })
  assert.equal(p.code, 0)
  assert.equal(p.out, '')
})

test('D52 R6: a stopped bake handoff exits 2 and arrives as PostToolUseFailure; the stage waits with its reason', () => {
  const s = sandbox()
  const e = { BAKE_HOME: s.home }
  const base = { session_id: 'SF', cwd: s.repo }
  hook('stage-prompt', { ...base, hook_event_name: 'UserPromptSubmit', prompt: '/bake x' }, e)
  const command = 'bake handoff --title "feat: x"'
  hook('stage-detect', { ...base, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }, e)
  // Claude Code 2.1.311: a non-zero exit is PostToolUseFailure, with the output in `error`.
  hook('stage-detect', { ...base, hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command }, tool_use_id: 'b1', error: 'Exit code 2\nhandoff stopped: not pushing bake/x: no verification ran for this commit' }, e)
  const st = s.state('SF')
  assert.equal(st.stage, 'handoff')
  assert.equal(st.waiting, true)
  assert.equal(st.blocked, 'not pushing bake/x: no verification ran for this commit')
})
