// D57: a project skill session gets a task from the stage hooks once it starts real work (A95–A98).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const KEY = 'my-tool'
const TASK = '20261023-add-a-flag-ab12'
const PR = 'https://github.com/me/my-tool/pull/7'

// skill: true writes the team-app fixture (skill "team-flow") as this repo's adapter; false keeps the built-in /bake.
function sandbox(skill = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-autotask-'))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'repo')
  fs.mkdirSync(repo)
  fs.mkdirSync(home)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'feat-x')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  g('remote', 'add', 'origin', 'https://github.com/me/my-tool.git')
  fs.writeFileSync(path.join(repo, 'a.txt'), 'a')
  g('add', '.')
  g('commit', '-qm', 'init')
  if (skill) {
    const a = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/adapters/team-app.json'), 'utf8'))
    fs.mkdirSync(path.join(home, 'adapters'))
    fs.writeFileSync(path.join(home, 'adapters', `${KEY}.json`), JSON.stringify({ ...a, project: KEY, match: { remote: 'github.com/me/my-tool' } }))
  }
  const tasksDir = path.join(home, KEY, 'tasks')
  const ids = () => (fs.existsSync(tasksDir) ? fs.readdirSync(tasksDir).sort() : [])
  const lines = (id: string): Record<string, unknown>[] => {
    const f = path.join(tasksDir, id, 'events.jsonl')
    return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
  }
  const state = (sid: string) => JSON.parse(fs.readFileSync(path.join(home, KEY, 'state', `${sid}.json`), 'utf8'))
  // What `bake task new` writes before the hook sees its output.
  const created = (id = TASK) => {
    fs.mkdirSync(path.join(tasksDir, id), { recursive: true })
    fs.appendFileSync(path.join(tasksDir, id, 'events.jsonl'), JSON.stringify({ type: 'created', at: Date.now(), mode: 'interactive', title: 'add a flag', project: KEY }) + '\n')
  }
  return { home, repo, ids, lines, state, created }
}

type Box = ReturnType<typeof sandbox>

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
    post: (tool: string, input: Record<string, unknown>) => hook('stage-detect', { ...base, hook_event_name: 'PostToolUse', tool_name: tool, tool_input: input, tool_response: {} }, e),
    bash: (command: string, stdout = '') => {
      hook('stage-detect', { ...base, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }, e)
      return hook('stage-detect', { ...base, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '', interrupted: false } }, e)
    },
  }
}

const types = (ls: Record<string, unknown>[]) => ls.map((l) => (l.type === 'stage' ? `stage:${l.session_id}:${l.stage}` : l.type === 'created' || l.type === 'ended' || l.type === 'pr' || l.type === 'pushed' ? String(l.type) : `${l.type}:${l.session_id}`))

test('A95: a project skill run waits in intake and triage, then makes and binds a task on its first work stage', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  a.prompt('/team-flow fix login\nmore')
  assert.equal(s.state('SA').pending_task, 'fix login')
  a.pre('AskUserQuestion', { questions: [{ question: '케이스를 고르세요: 직행 또는 설계 먼저', options: [{ label: '직행' }] }] })
  a.post('AskUserQuestion', { questions: [], answers: {} })
  assert.equal(s.state('SA').stage, 'triage')
  assert.deepEqual(s.ids(), [])
  a.pre('Edit', { file_path: 'x.ts' })
  const [id] = s.ids()
  assert.ok(id)
  assert.equal(s.ids().length, 1)
  const ls = s.lines(id)
  assert.deepEqual(types(ls), ['created', 'bound:SA', 'stage:SA:implement'])
  assert.equal(ls[0].auto, true)
  assert.equal(ls[0].mode, 'interactive')
  assert.equal(ls[0].title, 'fix login')
  assert.equal(s.state('SA').task_id, id)
  assert.equal(s.state('SA').pending_task, null)
  // Later stage changes go to the same record, as for /bake (A21).
  a.bash('git diff')
  assert.deepEqual(types(s.lines(id)).slice(3), ['stage:SA:accept'])
  assert.equal(s.ids().length, 1)
})

test('A95: a question (interview) or a read-only research agent makes no task; a retried hook binds the same one', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  a.prompt('/team-flow fix login')
  a.pre('AskUserQuestion', { questions: [{ question: 'Which screen?', options: [{ label: 'Login' }] }] })
  a.post('AskUserQuestion', { questions: [], answers: {} })
  assert.equal(s.state('SA').stage, 'interview')
  assert.deepEqual(s.ids(), [])
  const r = session(s, 'SR')
  r.prompt('/team-flow look around')
  r.pre('Agent', { subagent_type: 'Explore', prompt: 'find x' })
  assert.equal(s.state('SR').stage, 'research')
  assert.deepEqual(s.ids(), [])

  // A hook that made the task but died before the state file was written: the next hook binds that task.
  const c = session(s, 'SC')
  c.prompt('/team-flow fix login')
  const before = s.state('SC')
  c.pre('Agent', { subagent_type: 'specifier', prompt: 'spec' })
  const [id] = s.ids()
  assert.equal(s.state('SC').stage, 'spec')
  fs.writeFileSync(path.join(s.home, KEY, 'state', 'SC.json'), JSON.stringify(before))
  c.pre('Agent', { subagent_type: 'specifier', prompt: 'spec' })
  assert.deepEqual(s.ids(), [id])
  assert.equal(s.lines(id).filter((l) => l.type === 'created').length, 1)
  assert.equal(s.state('SC').task_id, id)
})

test('A95: a Skill call with no args takes the adapter skill name as the title', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  a.pre('Skill', { skill: 'team-flow' })
  assert.equal(s.state('SA').pending_task, 'team-flow')
  a.pre('Edit', { file_path: 'x.ts' })
  const [id] = s.ids()
  assert.equal(s.lines(id)[0].title, 'team-flow')
})

test('A-5: bake doctor changes no state and no task; a delegated Skill call then makes one task titled by its args', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  a.pre('Skill', { skill: 'team-flow', args: 'fix login\nmore detail' })
  const stateFile = path.join(s.home, KEY, 'state', 'SA.json')
  const before = fs.readFileSync(stateFile, 'utf8')
  const doctor = 'skill: team-flow\n→ 이 저장소는 /team-flow 흐름으로 진행한다. bake 절차를 쓰지 않는다.\n'
  assert.equal(a.bash('bake doctor', doctor).code, 0)
  assert.equal(fs.readFileSync(stateFile, 'utf8'), before)
  assert.deepEqual(s.ids(), [])
  a.pre('Agent', { subagent_type: 'specifier', prompt: 'spec' })
  assert.equal(s.state('SA').stage, 'spec')
  const ids = s.ids()
  assert.equal(ids.length, 1)
  assert.equal(s.lines(ids[0])[0].title, 'fix login')
  assert.equal(s.state('SA').task_id, ids[0])
})

test('A96: no task for the built-in /bake, an unattended run, a bound session, or an edit with no reset', () => {
  const builtin = sandbox(false)
  const b = session(builtin, 'SA')
  b.prompt('/bake add a flag')
  b.pre('Edit', { file_path: 'x.ts' })
  assert.equal(builtin.state('SA').stage, 'implement')
  assert.deepEqual(builtin.ids(), [])
  assert.equal(builtin.state('SA').pending_task ?? null, null)

  const unattended = sandbox()
  const u = session(unattended, 'SU', { BAKE_TASK_ID: TASK })
  unattended.created()
  u.prompt('/team-flow fix login')
  u.pre('Edit', { file_path: 'x.ts' })
  assert.deepEqual(unattended.ids(), [TASK])

  const bound = sandbox()
  const c = session(bound, 'SC')
  c.prompt('/team-flow fix login')
  bound.created()
  c.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  assert.equal(bound.state('SC').task_id, TASK)
  assert.equal(bound.state('SC').pending_task, null)
  c.pre('Edit', { file_path: 'x.ts' })
  assert.deepEqual(bound.ids(), [TASK])

  const noReset = sandbox()
  const d = session(noReset, 'SD')
  d.pre('Edit', { file_path: 'x.ts' })
  assert.deepEqual(noReset.ids(), [])
})

test('A97: a new run abandons an auto task with no PR; with a PR, or a bake task new task, it only unbinds', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  a.prompt('/team-flow fix login')
  a.pre('Edit', { file_path: 'x.ts' })
  const [first] = s.ids()
  a.prompt('/team-flow something else')
  const tail = s.lines(first).slice(3)
  assert.deepEqual(types(tail), ['unbound:SA', 'ended'])
  assert.equal(tail[0].reason, 'reset')
  assert.equal(tail[1].reason, 'abandoned')
  assert.equal(s.state('SA').task_id, null)

  a.pre('Edit', { file_path: 'y.ts' })
  const second = s.ids().find((id) => id !== first)!
  a.bash('gh pr create --fill', `${PR}\n`)
  const n = s.lines(second).length
  a.prompt('/team-flow third')
  assert.deepEqual(types(s.lines(second).slice(n)), ['unbound:SA'])

  // /bake after /team-flow: binding another task closes the auto task too.
  const o = sandbox()
  const d = session(o, 'SD')
  d.prompt('/team-flow fix login')
  d.pre('Edit', { file_path: 'x.ts' })
  const [auto] = o.ids()
  o.created()
  d.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  assert.deepEqual(types(o.lines(auto).slice(3)), ['unbound:SD', 'ended'])

  const m = sandbox()
  const b = session(m, 'SB')
  b.prompt('/team-flow fix login')
  m.created()
  b.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  b.pre('Edit', { file_path: 'x.ts' })
  const k = m.lines(TASK).length
  b.prompt('/team-flow again')
  assert.deepEqual(types(m.lines(TASK).slice(k)), ['unbound:SB'])
})

test('A98: gh pr create in the holding session adds pushed and pr once; bake handoff and other sessions add none', () => {
  const s = sandbox()
  const a = session(s, 'SA')
  a.prompt('/team-flow fix login')
  a.pre('Edit', { file_path: 'x.ts' })
  const [id] = s.ids()
  a.bash('gh pr create --fill', `${PR}\n`)
  const added = s.lines(id).filter((l) => l.type === 'pushed' || l.type === 'pr')
  assert.deepEqual(added.map((l) => [l.type, l.branch ?? l.url]), [['pushed', 'feat-x'], ['pr', PR]])
  a.bash('gh pr create --fill', `${PR}\n`)
  assert.equal(s.lines(id).filter((l) => l.type === 'pr').length, 1)

  // A subagent's gh pr create counts.
  const g = sandbox()
  const ga = session(g, 'SG')
  ga.prompt('/team-flow fix login')
  ga.pre('Edit', { file_path: 'x.ts' })
  const [gid] = g.ids()
  const base = { session_id: 'SG', cwd: g.repo, agent_id: 'agent-1', tool_name: 'Bash', tool_input: { command: 'gh pr create --fill' } }
  hook('stage-detect', { ...base, hook_event_name: 'PostToolUse', tool_response: { stdout: `${PR}\n`, stderr: '', interrupted: false } }, { BAKE_HOME: g.home })
  assert.equal(g.lines(gid).filter((l) => l.type === 'pr').length, 1)

  // A bake task new task gets its PR lines from bake handoff, not from the hook.
  const n = sandbox()
  const nb = session(n, 'SN')
  nb.prompt('/team-flow fix login')
  n.created()
  nb.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  nb.bash('gh pr create --fill', `${PR}\n`)
  assert.equal(n.lines(TASK).filter((l) => l.type === 'pr' || l.type === 'pushed').length, 0)

  const h = sandbox()
  const b = session(h, 'SB')
  b.prompt('/team-flow fix login')
  b.pre('Edit', { file_path: 'x.ts' })
  const [hid] = h.ids()
  b.bash('bake handoff', `${PR}\n`)
  assert.equal(h.lines(hid).filter((l) => l.type === 'pr' || l.type === 'pushed').length, 0)

  // Session SC takes the task over; SB no longer holds it.
  const c = session(h, 'SC')
  c.bash(`bake task bind ${hid}`, `task: ${hid}\n`)
  b.bash('gh pr create --fill', `${PR}\n`)
  assert.equal(h.lines(hid).filter((l) => l.type === 'pr' || l.type === 'pushed').length, 0)
})
