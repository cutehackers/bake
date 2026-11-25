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

// A project skill repo: the team-app fixture (skill "team-flow") as this repo's adapter, plus `extra` fields.
const ARTIFACTS = { spec: '^docs/specs/[^/]+/spec\\.md$', tasks: '^docs/specs/[^/]+/tasks/[^/]+\\.md$' }
function skillSandbox(extra: Record<string, unknown> = { artifacts: ARTIFACTS }) {
  const s = sandbox()
  const a = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/adapters/team-app.json'), 'utf8'))
  fs.mkdirSync(path.join(s.home, 'adapters'), { recursive: true })
  fs.writeFileSync(path.join(s.home, 'adapters', `${KEY}.json`), JSON.stringify({ ...a, project: KEY, match: { remote: 'github.com/me/my-tool' }, ...extra }))
  const inbox = (): Record<string, unknown>[] => {
    const dir = path.join(s.home, KEY, 'inbox')
    return fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) : []
  }
  const artifacts = (id = TASK) => s.lines(id).filter((l) => l.type === 'artifact').map((l) => [l.kind, l.path])
  return { ...s, inbox, artifacts }
}

function hook(name: string, input: Record<string, unknown>, env: Record<string, string | undefined>) {
  const e: Record<string, string | undefined> = { ...process.env, BAKE_NO_NOTIFY: '1', ...env }
  delete e.BAKE_TASK_ID
  delete e.BAKE_ADAPTERS_DIR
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
    // A call made inside a subagent of this session.
    sub: (tool: string, input: Record<string, unknown>) => hook('stage-detect', { ...base, agent_id: 'agent-1', hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input }, e),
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

test('A-6: a write to an artifacts path adds one artifact line to the held task; the same path adds none', () => {
  const s = skillSandbox()
  const a = session(s, 'SA')
  a.prompt('/team-flow add a flag')
  s.created()
  a.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  const spec = path.join(s.repo, 'docs/specs/flag/spec.md')
  a.pre('Write', { file_path: spec, content: 'x' })
  a.pre('Edit', { file_path: spec, old_string: 'x', new_string: 'y' })
  assert.deepEqual(s.artifacts(), [['spec', 'docs/specs/flag/spec.md']])
  // A subagent (the tasker) writes the task files: linked to the same task, one line for the folder.
  a.sub('Write', { file_path: path.join(s.repo, 'docs/specs/flag/tasks/1-a.md') })
  a.sub('Write', { file_path: path.join(s.repo, 'docs/specs/flag/tasks/2-b.md') })
  // A path relative to the session's folder is read from the repo root.
  a.pre('MultiEdit', { file_path: 'docs/specs/other/spec.md', edits: [] })
  // Other files and a path outside the repo add nothing.
  a.pre('Write', { file_path: path.join(s.repo, 'src/x.ts') })
  a.pre('Write', { file_path: path.join(path.dirname(s.repo), 'docs/specs/flag/spec.md') })
  assert.deepEqual(s.artifacts(), [
    ['spec', 'docs/specs/flag/spec.md'],
    ['tasks', 'docs/specs/flag/tasks'],
    ['spec', 'docs/specs/other/spec.md'],
  ])
  // No bake spec folder is made.
  assert.ok(!fs.existsSync(path.join(s.home, KEY, 'specs')))
})

test('A-6: no artifact line without a task, without artifacts, or for a task this session does not hold', () => {
  // No task: a session with no run never gets one.
  const s = skillSandbox()
  const a = session(s, 'SA')
  assert.equal(a.pre('Write', { file_path: path.join(s.repo, 'docs/specs/flag/spec.md') }).code, 0)
  assert.ok(!fs.existsSync(path.join(s.home, KEY, 'tasks')))

  // An adapter with no artifacts field.
  const n = skillSandbox({})
  const b = session(n, 'SB')
  b.prompt('/team-flow add a flag')
  n.created()
  b.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  b.pre('Write', { file_path: path.join(n.repo, 'docs/specs/flag/spec.md') })
  assert.deepEqual(n.artifacts(), [])

  // Another session took the task over: the first session's writes are not linked.
  const t = skillSandbox()
  const c = session(t, 'SC')
  const d = session(t, 'SD')
  c.prompt('/team-flow add a flag')
  t.created()
  c.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  d.bash(`bake task bind ${TASK}`, `task: ${TASK}\n`)
  c.pre('Write', { file_path: path.join(t.repo, 'docs/specs/flag/spec.md') })
  assert.deepEqual(t.artifacts(), [])
})

test('D69: flow is kept in the state file, cleared by a reset, and a bind past slice starts at slice 1', () => {
  const s = skillSandbox()
  const a = session(s, 'SA')
  a.prompt('/team-flow add a flag')
  s.created()
  a.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  a.pre('Agent', { subagent_type: 'implementer' })
  assert.deepEqual(s.state('SA').flow, { slice: 0, implement: 1, spec_edited: false, warned: [] })
  a.prompt('/team-flow something else')
  assert.deepEqual(s.state('SA').flow, { slice: 0, implement: 0, spec_edited: false, warned: [] })

  const T2 = '20261023-second-cd34'
  s.created(T2)
  a.bash('bake task new second', `task: ${T2}\n`)
  a.pre('Agent', { subagent_type: 'tasker' })
  assert.equal(s.state('SA').stage, 'slice')
  const b = session(s, 'SB')
  b.bash(`bake task bind ${T2}`, `task: ${T2}\n`)
  assert.deepEqual(s.state('SB').flow, { slice: 1, implement: 0, spec_edited: false, warned: [] })
  b.pre('Agent', { subagent_type: 'implementer' })
  b.pre('Agent', { subagent_type: 'implementer' })
  assert.equal(s.inbox().length, 0)
})

test('A-8: bake task new, a spec edit past slice, then an implement call -> one non-blocking mixed-flow item', () => {
  const s = skillSandbox()
  const a = session(s, 'SA')
  a.prompt('/team-flow add a flag')
  s.created()
  a.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  a.pre('Agent', { subagent_type: 'tasker' })
  a.pre('Edit', { file_path: path.join(s.repo, 'docs/specs/flag/spec.md') })
  assert.equal(s.inbox().length, 0)
  a.pre('Agent', { subagent_type: 'bake-implementer' })
  const items = s.inbox()
  assert.equal(items.length, 1)
  assert.equal(items[0].kind, 'mixed-flow')
  assert.equal(items[0].blocking, false)
  assert.equal(items[0].task_id, TASK)
  assert.match(String(items[0].body), /team-flow/)
  a.pre('Agent', { subagent_type: 'bake-implementer' })
  assert.equal(s.inbox().length, 1)

  // The bake spec of the task's spec line counts too, with no artifacts field.
  const n = skillSandbox({})
  const b = session(n, 'SB')
  b.prompt('/team-flow add a flag')
  n.created()
  b.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  fs.appendFileSync(n.events(), JSON.stringify({ type: 'spec', at: Date.now(), spec_id: 'flag' }) + '\n')
  b.pre('Agent', { subagent_type: 'tasker' })
  b.pre('Write', { file_path: path.join(n.home, KEY, 'specs', 'flag', 'spec.md') })
  b.pre('Agent', { subagent_type: 'bake-implementer' })
  assert.deepEqual(n.inbox().map((i) => i.kind), ['mixed-flow'])

  // A subagent's spec edit is linked but not counted.
  const m = skillSandbox()
  const c = session(m, 'SC')
  c.prompt('/team-flow add a flag')
  m.created()
  c.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  c.pre('Agent', { subagent_type: 'tasker' })
  c.sub('Edit', { file_path: path.join(m.repo, 'docs/specs/flag/spec.md') })
  c.pre('Agent', { subagent_type: 'bake-implementer' })
  assert.deepEqual(m.artifacts(), [['spec', 'docs/specs/flag/spec.md']])
  assert.equal(m.inbox().length, 0)
})

test('A-9: two implement calls with no slice call -> one item; a slice call between, or no task -> none', () => {
  const s = skillSandbox()
  const a = session(s, 'SA')
  a.prompt('/team-flow add a flag')
  s.created()
  a.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  a.pre('Agent', { subagent_type: 'bake-implementer' })
  assert.equal(s.inbox().length, 0)
  a.pre('Agent', { subagent_type: 'implementer' })
  assert.deepEqual(s.inbox().map((i) => [i.kind, i.blocking]), [['mixed-flow', false]])
  a.pre('Agent', { subagent_type: 'implementer' })
  assert.equal(s.inbox().length, 1)

  const t = skillSandbox()
  const b = session(t, 'SB')
  b.prompt('/team-flow add a flag')
  t.created()
  b.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  b.pre('Agent', { subagent_type: 'implementer' })
  b.pre('Agent', { subagent_type: 'tasker' })
  b.pre('Agent', { subagent_type: 'implementer' })
  assert.equal(t.inbox().length, 0)

  // No run, so no task: (a) does not apply.
  const u = skillSandbox()
  const c = session(u, 'SC')
  c.pre('Agent', { subagent_type: 'implementer' })
  c.pre('Agent', { subagent_type: 'implementer' })
  assert.equal(u.state('SC').task_id ?? null, null)
  assert.equal(u.inbox().length, 0)
})

test('A-11: an unattended session (BAKE_TASK_ID) writes no artifact line and no warning', () => {
  const s = skillSandbox()
  s.created()
  const u = session(s, 'SU', { BAKE_TASK_ID: TASK })
  u.prompt('/team-flow add a flag')
  u.pre('Agent', { subagent_type: 'tasker' })
  u.pre('Write', { file_path: path.join(s.repo, 'docs/specs/flag/spec.md') })
  u.pre('Agent', { subagent_type: 'bake-implementer' })
  u.pre('Agent', { subagent_type: 'bake-implementer' })
  assert.deepEqual(s.artifacts(), [])
  assert.equal(s.inbox().length, 0)
  assert.ok(s.lines().some((l) => l.type === 'stage' && l.stage === 'implement'))
})

// D96: a forked session (Claude Desktop "fork") gets a new id, but its transcript starts with the parent's
// lines. Its first event binds it to the parent's task and starts from the record's last stage.
test('D96: a forked session takes over the parent session task on its first event', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  a.prompt('/bake add a flag')
  s.created()
  a.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  a.bash('bake stage triage')
  const transcript = path.join(s.home, 'SB.jsonl')
  fs.writeFileSync(transcript, ['{"type":"bridge-session","sessionId":"SA"}', '{"type":"user","sessionId":"SA"}', '{"type":"user","sessionId":"SB"}'].join('\n') + '\n')
  const e = { BAKE_HOME: s.home }
  hook('stage-detect', { session_id: 'SB', cwd: s.repo, transcript_path: transcript, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'ls' } }, e)
  const st = s.state('SB')
  assert.equal(st.task_id, TASK)
  assert.equal(st.forked_from, 'SA')
  assert.equal(st.stage, 'triage')
  assert.deepEqual(types(s.lines()).slice(-2), ['bound:SB', 'stage:SB:triage'])
  // A session whose transcript is its own is not a fork.
  const own = path.join(s.home, 'SC.jsonl')
  fs.writeFileSync(own, '{"type":"user","sessionId":"SC"}\n')
  hook('stage-detect', { session_id: 'SC', cwd: s.repo, transcript_path: own, hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: 'x.ts' } }, e)
  assert.ok(!fs.existsSync(path.join(s.home, KEY, 'state', 'SC.json')) || !s.state('SC').task_id)
})

// D98: stage.detect writes a stopped interactive handoff's item only for the task the session holds.
test('D98: a held task gets the handoff item with its branch and a blocked line, no notification; an unbound session gets none', () => {
  const item = { kind: 'push-gate', title: 'push gate found 1 finding(s) on feat/x', body: 'secret: a.ts (AWS access key)', branch: 'feat/x' }
  const out = `handoff item: ${JSON.stringify(item)}\nhandoff stopped: ${item.title}\n`
  const inboxOf = (home: string) => {
    const dir = path.join(home, KEY, 'inbox')
    return fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) : []
  }

  const s = sandbox()
  const a = session(s, 'SA')
  a.prompt('/bake add a flag')
  s.created()
  a.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  a.bash('bake handoff', out)
  const [written] = inboxOf(s.home)
  assert.equal(written.kind, 'push-gate')
  assert.equal(written.task_id, TASK)
  assert.equal(written.branch, 'feat/x')
  assert.equal(written.blocking, true)
  assert.deepEqual(s.lines().filter((l) => l.type === 'blocked').map((l) => [l.item_id, l.reason]), [[written.id, item.title]])
  assert.equal(fs.existsSync(path.join(s.home, 'notifications.jsonl')), false)

  // Another session that does not hold the task, and a session with no task, write nothing.
  const b = session(s, 'SB')
  b.prompt('/bake other')
  b.bash('bake handoff', out)
  assert.equal(inboxOf(s.home).length, 1)
  const u = sandbox()
  const c = session(u, 'SC')
  c.prompt('/bake x')
  c.bash('bake handoff', out)
  assert.deepEqual(inboxOf(u.home), [])
})

// D111: the spec gate answer marks the held task's spec approved; the hook tells the model.
test('D111: an approved Spec gate is recorded by stage.detect and the model is told', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  a.prompt('/bake add a flag')
  s.created()
  a.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  fs.appendFileSync(s.events(), JSON.stringify({ type: 'spec', at: Date.now(), spec_id: '2026-11-20-add-a-flag' }) + '\n')
  fs.mkdirSync(path.join(s.home, KEY, 'specs', '2026-11-20-add-a-flag'), { recursive: true })
  fs.writeFileSync(path.join(s.home, KEY, 'specs', '2026-11-20-add-a-flag', 'spec.md'), '# S1\n')
  const questions = [{ header: 'Spec gate', question: 'Approve the spec?', options: [{ label: 'Approve (Recommended)' }, { label: 'Revise' }] }]
  const base = { session_id: 'SA', cwd: s.repo, tool_name: 'AskUserQuestion' }
  const env = { BAKE_HOME: s.home }
  hook('stage-detect', { ...base, hook_event_name: 'PreToolUse', tool_input: { questions } }, env)
  const r = hook('stage-detect', { ...base, hook_event_name: 'PostToolUse', tool_input: { questions, answers: { 'Approve the spec?': 'Approve (Recommended)' } }, tool_response: {} }, env)
  const status = fs.readFileSync(path.join(s.home, KEY, 'specs', '2026-11-20-add-a-flag', 'status.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(status.at(-1).status, 'approved')
  const told = JSON.parse(r.out).hookSpecificOutput
  assert.equal(told.hookEventName, 'PostToolUse')
  assert.match(told.additionalContext, /bake recorded the answer: bake spec mark 2026-11-20-add-a-flag approved → 2026-11-20-add-a-flag: approved/)
  // Revise records nothing and prints nothing.
  const again = hook('stage-detect', { ...base, hook_event_name: 'PostToolUse', tool_input: { questions, answers: { 'Approve the spec?': 'Revise' } }, tool_response: {} }, env)
  assert.equal(again.out, '')
})
