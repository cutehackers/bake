import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detect, fieldValue, isSubagentCall } from '../lib/stage.ts'
import { builtinAdapter, BAKE_STAGE_MAP, effectiveAdapter } from '../lib/adapter.ts'
import { emptyState } from '../lib/types.ts'
import type { Adapter, BakeEvent, StageState } from '../lib/types.ts'

const team: Adapter = {
  project: 'demo',
  status: 'approved',
  skill: 'team-flow',
  graph: builtinAdapter('demo').graph,
  stage_map: [
    { on: 'prompt', match: '^/(?:[\\w-]+:)?team-flow(?:\\s|$)', stage: 'intake', reset: true },
    { on: 'pre', tool: 'Skill', field: 'skill', match: '^(?:[\\w-]+:)?team-flow$', stage: 'intake', reset: true },
    { on: 'pre', tool: 'Bash', field: 'command', match: 'tools/adr context', when: ['intake'], stage: 'triage' },
    { on: 'pre', tool: 'Agent', field: 'subagent_type', match: '^specifier$', stage: 'spec', route: 'design-first', actor: 'specifier' },
    { on: 'pre', tool: 'AskUserQuestion', when: ['spec', 'spec-review'], stage: 'spec-review', wait: 'start' },
    { on: 'pre', tool: 'AskUserQuestion', wait: 'start' },
    { on: 'post', tool: 'AskUserQuestion', wait: 'end' },
    { on: 'pre', tool: 'Agent', field: 'subagent_type', match: '^implementer$', stage: 'implement' },
    { on: 'pre', tool: 'Bash', field: 'command', match: 'tools/verify\\.sh', stage: 'verify' },
    { on: 'pre', tool: 'Edit|Write', when: ['spec-review'], uncertain: true },
  ],
}

const pre = (tool: string, input: Record<string, unknown>, agentId?: string): BakeEvent => ({ kind: 'tool', phase: 'pre', tool, input, agentId })
const post = (tool: string, input: Record<string, unknown>): BakeEvent => ({ kind: 'tool', phase: 'post', tool, input })

function run(adapter: Adapter, events: BakeEvent[], start = 1000): StageState {
  let s = emptyState('s1', 'demo', 0)
  let t = start
  for (const e of events) {
    s = detect(adapter, s, e, t).state
    t += 120_000
  }
  return s
}

test('typed slash command enters intake', () => {
  const s = run(team, [{ kind: 'prompt', text: '/team-flow add a login screen' }])
  assert.equal(s.stage, 'intake')
  assert.deepEqual(s.done, [])
})

test('plugin-prefixed slash command also matches', () => {
  const s = run(team, [{ kind: 'prompt', text: '/team:team-flow' }])
  assert.equal(s.stage, 'intake')
})

test('a prompt that only mentions the skill does not enter', () => {
  const s = run(team, [{ kind: 'prompt', text: 'please run team-flow now' }])
  assert.equal(s.stage, null)
})

test('stages advance, done accumulates, route is set once', () => {
  const s = run(team, [
    { kind: 'prompt', text: '/team-flow' },
    pre('Bash', { command: 'tools/adr context --path x' }),
    pre('Agent', { subagent_type: 'specifier' }),
  ])
  assert.equal(s.stage, 'spec')
  assert.equal(s.route, 'design-first')
  assert.deepEqual(s.done, ['intake', 'triage'])
  assert.equal(s.actor, 'specifier')
})

test('gate question waits on spec-review and the answer clears it', () => {
  let s = run(team, [{ kind: 'prompt', text: '/team-flow' }, pre('Agent', { subagent_type: 'specifier' }), pre('AskUserQuestion', { questions: [] })])
  assert.equal(s.stage, 'spec-review')
  assert.equal(s.waiting, true)
  assert.ok(s.done.includes('spec'))
  s = detect(team, s, post('AskUserQuestion', { questions: [] }), 9e9).state
  assert.equal(s.waiting, false)
  assert.equal(s.stage, 'spec-review')
})

test('subagent-internal calls never move the stage (spike S3)', () => {
  const s0 = run(team, [{ kind: 'prompt', text: '/team-flow' }, pre('Agent', { subagent_type: 'implementer' })])
  const r = detect(team, s0, pre('Bash', { command: 'tools/verify.sh' }, 'a123'), 5e6)
  assert.equal(r.changed, false)
  assert.equal(r.state.stage, 'implement')
  assert.equal(isSubagentCall(pre('Bash', {}, 'x')), true)
})

test('main-session verify moves to verify', () => {
  const s = run(team, [{ kind: 'prompt', text: '/team-flow' }, pre('Agent', { subagent_type: 'implementer' }), pre('Bash', { command: 'tools/verify.sh > log' })])
  assert.equal(s.stage, 'verify')
})

test('slash then model Skill call within a minute counts once', () => {
  let s = emptyState('s', 'demo', 0)
  s = detect(team, s, { kind: 'prompt', text: '/team-flow' }, 1000).state
  s = detect(team, s, pre('Bash', { command: 'tools/adr context' }), 2000).state
  assert.equal(s.stage, 'triage')
  // A Skill call after triage started is a new entry (stage is not intake), so it resets.
  const again = detect(team, s, pre('Skill', { skill: 'team-flow' }), 3000)
  assert.equal(again.state.stage, 'intake')
  // But a Skill call right after the typed command is merged.
  let t = emptyState('s', 'demo', 0)
  t = detect(team, t, { kind: 'prompt', text: '/team-flow' }, 1000).state
  const merged = detect(team, t, pre('Skill', { skill: 'team-flow' }), 5000)
  assert.equal(merged.changed, false)
})

test('uncertain flag is set and cleared by the next definite stage', () => {
  let s = run(team, [{ kind: 'prompt', text: '/team-flow' }, pre('Agent', { subagent_type: 'specifier' }), pre('AskUserQuestion', {})])
  s = detect(team, s, pre('Edit', { file_path: 'a' }), 1e9).state
  assert.equal(s.uncertain, true)
  s = detect(team, s, pre('Agent', { subagent_type: 'implementer' }), 2e9).state
  assert.equal(s.uncertain, false)
  assert.equal(s.stage, 'implement')
})

test('unchanged state reports changed=false and keeps identity', () => {
  const s = run(team, [{ kind: 'prompt', text: '/team-flow' }])
  const r = detect(team, s, pre('Read', { file_path: 'x' }), 9e9)
  assert.equal(r.changed, false)
  assert.equal(r.state, s)
})

test('fieldValue reads nested and JSON-encodes arrays', () => {
  assert.equal(fieldValue(pre('X', { a: { b: 'c' } }), 'a.b'), 'c')
  assert.equal(fieldValue(pre('X', { q: [1] }), 'q'), '[1]')
  assert.equal(fieldValue(pre('X', {}), 'missing'), '')
})

test('built-in /bake map follows `bake stage` announcements and route capture', () => {
  const a = builtinAdapter('p')
  const s = run(a, [
    { kind: 'prompt', text: '/bake fix the bug' },
    pre('Bash', { command: 'node /x/bin/bake.ts stage triage' }),
    pre('Bash', { command: 'bake route design-first' }),
    pre('Bash', { command: 'bake stage spec' }),
  ])
  assert.equal(s.stage, 'spec')
  assert.equal(s.route, 'design-first')
  assert.deepEqual(s.done, ['intake', 'triage'])
  assert.ok(BAKE_STAGE_MAP.length > 13)
})

test('bake stage spec-review is not confused with spec', () => {
  const a = builtinAdapter('p')
  const s = run(a, [{ kind: 'prompt', text: '/bake' }, pre('Bash', { command: 'bake stage spec-review' })])
  assert.equal(s.stage, 'spec-review')
})

test('built-in /bake map infers implement, verify and handoff from actions', () => {
  const a = builtinAdapter('p')
  const s = run(a, [
    { kind: 'prompt', text: '/bake x' },
    pre('Bash', { command: 'bake stage triage' }),
    pre('Write', { file_path: 'a.js' }),
  ])
  assert.equal(s.stage, 'implement')
  const v = run(a, [{ kind: 'prompt', text: '/bake x' }, pre('Bash', { command: 'bake verify' })])
  assert.equal(v.stage, 'verify')
  const h = run(a, [{ kind: 'prompt', text: '/bake x' }, pre('Bash', { command: 'bake handoff --title x' })])
  assert.equal(h.stage, 'handoff')
  // Text inside an argument never moves the stage.
  const q = run(a, [{ kind: 'prompt', text: '/bake x' }, pre('Bash', { command: 'bake ask --question "run bake stage review?"' })])
  assert.equal(q.stage, 'intake')
  assert.equal(q.waiting, true)
})

test('a chained Bash command applies every announcement in it, in order (real Desktop run)', () => {
  const a = builtinAdapter('x')
  const s = run(a, [
    { kind: 'prompt', text: '/bake add subtract' },
    pre('Bash', { command: 'bake stage intake; ls -la' }),
    pre('Bash', { command: 'bake adapter approve --verify && git switch -c bake/subtract && bake stage triage && bake route direct' }),
  ])
  assert.equal(s.stage, 'triage')
  assert.equal(s.route, 'direct')
  assert.ok(s.done.includes('intake'))
  // Text inside quotes or a heredoc is not a command.
  const q = run(a, [{ kind: 'prompt', text: '/bake x' }, pre('Bash', { command: 'echo "&& bake route research-first"' })])
  assert.equal(q.route, null)
})

test('발견5: when gh pr create or bake handoff prints a pull request URL, handoff waits on the person to merge', async () => {
  const { postInput } = await import('../lib/stage.ts')
  const a = builtinAdapter('x')
  const base = [{ kind: 'prompt', text: '/bake x' } as BakeEvent, pre('Bash', { command: 'bake stage handoff' })]
  const opened = { kind: 'tool', phase: 'post', tool: 'Bash', input: postInput({ command: 'bake handoff --title t' }, 'pushed\nhttps://github.com/acme/tool/pull/12\n') } as BakeEvent
  const s = run(a, [...base, opened])
  assert.equal(s.stage, 'handoff')
  assert.equal(s.waiting, true)
  // A failed handoff prints no URL; a PR URL from another command (gh pr view) is not an opening.
  assert.equal(run(a, [...base, { kind: 'tool', phase: 'post', tool: 'Bash', input: postInput({ command: 'bake handoff --title t' }, 'push failed') } as BakeEvent]).waiting, false)
  assert.equal(run(a, [...base, { kind: 'tool', phase: 'post', tool: 'Bash', input: postInput({ command: 'gh pr view 12' }, 'https://github.com/acme/tool/pull/12') } as BakeEvent]).waiting, false)
  // Team workflows open the PR themselves; the rule applies to every adapter.
  const t = run(effectiveAdapter(team, 'team-app'), [{ kind: 'prompt', text: '/team-flow x' }, { kind: 'tool', phase: 'post', tool: 'Bash', input: postInput({ command: 'gh pr create --fill' }, 'https://github.com/acme/team-app/pull/9') } as BakeEvent])
  assert.equal(t.stage, 'handoff')
  assert.equal(t.waiting, true)
})

test('D45: bake task new|bind|unbind output binds or unbinds the session (postInput, taskBinding)', async () => {
  const { postInput, taskBinding } = await import('../lib/stage.ts')
  const postBash = (command: string, response: unknown, agentId?: string): BakeEvent => ({
    kind: 'tool',
    phase: 'post',
    tool: 'Bash',
    input: postInput({ command }, response),
    agentId,
  })
  const id = '20261023-add-subtract-1a2b'
  // new and bind print `task: <id>` first; unbind prints `task: none`.
  assert.equal(taskBinding(postBash('bake task new "add subtract"', `task: ${id}\n`)), id)
  assert.equal(taskBinding(postBash(`bake task bind ${id}`, `task: ${id}\n`)), id)
  assert.equal(taskBinding(postBash('bake task unbind', 'task: none\n')), null)
  // The hook gets the Bash result as an object; the stdout inside it is read the same way.
  assert.equal(taskBinding(postBash(`bake task bind ${id}`, { stdout: `task: ${id}\n`, stderr: '', interrupted: false })), id)
  // A path or bake.ts invocation and a chained command still bind.
  assert.equal(taskBinding(postBash(`git switch main && node /x/bin/bake.ts task bind ${id}`, `Switched\ntask: ${id}\n`)), id)
  // A chained command's later output with its own task line does not override the bake task line.
  assert.equal(taskBinding(postBash('bake task new t && cat notes.md', `task: ${id}\nnotes\ntask: other\n`)), id)
  assert.equal(taskBinding(postBash('bake task new t && cat notes.md', { stdout: `task: ${id}\nnotes\ntask: other\n`, stderr: '' })), id)
  // A failed bind (no such task) prints no task line and does not bind.
  assert.equal(taskBinding(postBash('bake task bind nope', 'bake: no open task nope in this project\n')), undefined)
  // `bake task end` prints `task: <id> ended pr`; it is not a binding.
  assert.equal(taskBinding(postBash(`bake task end ${id} pr`, `task: ${id} ended pr\n`)), undefined)
  // A113: `bake task files` prints `task-files: k of n`; it neither binds nor unbinds, alone or chained.
  assert.equal(taskBinding(postBash(`bake task files ${id}`, 'task-files: 0 of 3\n')), undefined)
  assert.equal(taskBinding(postBash(`bake task files ${id} --done 1-a.md`, { stdout: 'task-files: 1 of 3\n', stderr: '' })), undefined)
  assert.equal(taskBinding(postBash(`node /x/bin/bake.ts task files ${id} --spec 2026-11-11-x --done 1-a.md`, 'task-files: 1 of 3\n')), undefined)
  assert.equal(postInput({ command: `bake task files ${id}` }, 'task-files: 0 of 3\n')._task, undefined)
  // Quoted text inside another command is not a bake task command, even when the output has a task line.
  assert.equal(taskBinding(postBash(`echo "bake task bind ${id}"`, `bake task bind ${id}\n`)), undefined)
  assert.equal(taskBinding(postBash(`echo "task: ${id}"`, `task: ${id}\n`)), undefined)
  assert.equal(taskBinding(postBash(`bake ask --question "run bake task bind ${id}?"`, `task: ${id}\n`)), undefined)
  // Calls inside a subagent never move the main session's binding.
  assert.equal(taskBinding(postBash(`bake task bind ${id}`, `task: ${id}\n`, 'agent-1')), undefined)
  // Other events carry no binding.
  assert.equal(taskBinding({ kind: 'prompt', text: '/bake x' }), undefined)
  assert.equal(taskBinding(pre('Bash', { command: `bake task bind ${id}` })), undefined)
  // The PR reading still works alongside.
  const pr = postInput({ command: 'bake handoff --title t' }, 'https://github.com/acme/tool/pull/12')
  assert.equal(pr._pr_opened, 'https://github.com/acme/tool/pull/12')
  assert.equal(pr._task, undefined)
})

test('D131: `bake route spike-first` is captured, and a later design-first replaces it', () => {
  const a = builtinAdapter('p')
  const s = run(a, [
    { kind: 'prompt', text: '/bake try the cache' },
    pre('Bash', { command: 'bake stage triage && bake route spike-first' }),
    pre('Bash', { command: 'bake stage research' }),
  ])
  assert.equal(s.route, 'spike-first')
  assert.equal(s.stage, 'research')
  const t = run(a, [
    { kind: 'prompt', text: '/bake try the cache' },
    pre('Bash', { command: 'bake stage triage && bake route spike-first' }),
    pre('Bash', { command: 'bake stage research' }),
    pre('Bash', { command: 'bake route design-first && bake stage spec' }),
  ])
  assert.equal(t.route, 'design-first')
  assert.equal(t.stage, 'spec')
  // The built-in graph shows research and the short spec (D136) on the spike route, no interview or slice.
  const g = builtinAdapter('p').graph
  assert.deepEqual(g.routes.map((r) => r.id), ['direct', 'spike-first', 'design-first', 'research-first'])
  const on = (id: string) => g.nodes.filter((n) => !n.routes || n.routes.includes(id)).map((n) => n.id)
  assert.deepEqual(on('spike-first'), ['intake', 'triage', 'research', 'spec', 'spec-review', 'plan', 'implement', 'accept', 'verify', 'review', 'handoff'])
})

test('D136: on spike-first the short spec and its gate are stages of the same route', () => {
  const nodes = builtinAdapter('p').graph.nodes
  for (const id of ['research', 'spec', 'spec-review']) assert.ok(nodes.find((n) => n.id === id)?.routes?.includes('spike-first'), id)
  for (const id of ['interview', 'slice']) assert.ok(!nodes.find((n) => n.id === id)?.routes?.includes('spike-first'), id)
  const s = run(builtinAdapter('p'), [
    { kind: 'prompt', text: '/bake try the cache' },
    pre('Bash', { command: 'bake stage triage && bake route spike-first' }),
    pre('Bash', { command: 'bake stage research' }),
    pre('Bash', { command: 'bake stage spec' }),
  ])
  assert.equal(s.route, 'spike-first')
  assert.equal(s.stage, 'spec')
})
