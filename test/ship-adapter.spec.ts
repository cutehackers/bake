import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { detect } from '../lib/stage.ts'
import { ASK_RULES, BAKE_STAGE_MAP, artifactMatches, effectiveAdapter, validateAdapter } from '../lib/adapter.ts'
import { paneModel } from '../lib/render.ts'
import { emptyState } from '../lib/types.ts'
import type { Adapter, BakeEvent, StageState } from '../lib/types.ts'

const ship = JSON.parse(fs.readFileSync(new URL('./fixtures/adapters/team-app.json', import.meta.url), 'utf8')) as Adapter
const pre = (tool: string, input: Record<string, unknown>, agentId?: string): BakeEvent => ({ kind: 'tool', phase: 'pre', tool, input, agentId })
const post = (tool: string, input: Record<string, unknown>): BakeEvent => ({ kind: 'tool', phase: 'post', tool, input })

function replay(events: BakeEvent[]): StageState[] {
  let s = emptyState('s', 'team-app', 0)
  const out: StageState[] = []
  let t = 1
  for (const e of events) {
    s = detect(ship, s, e, (t += 100_000)).state
    out.push(s)
  }
  return out
}

test('adapter is valid', () => {
  assert.deepEqual(validateAdapter(ship), [])
})

test('A6: design-first ship run moves through the pane in order', () => {
  const states = replay([
    { kind: 'prompt', text: '/ship 결제 화면에 새 계약 추가' },
    pre('Bash', { command: 'tools/adr context --path packages/feature_commerce --term payment' }),
    pre('Read', { file_path: 'packages/feature_commerce/AGENTS.md' }),
    pre('Agent', { subagent_type: 'specifier', prompt: '...' }),
    pre('Bash', { command: 'rg -n x' }, 'agent-spec'),
    pre('AskUserQuestion', { questions: [{ question: 'Spec 승인?', options: [{ label: 'Approve (Recommended)' }] }] }),
    post('AskUserQuestion', { questions: [], answers: {} }),
    pre('Agent', { subagent_type: 'tasker' }),
    pre('AskUserQuestion', { questions: [{ question: 'Slice 승인?' }] }),
    post('AskUserQuestion', {}),
    pre('Agent', { subagent_type: 'implementer' }),
    pre('Bash', { command: 'tools/verify.sh' }, 'agent-impl'),
    pre('Bash', { command: 'git diff -- packages/feature_commerce' }),
    pre('Bash', { command: 'tools/verify.sh > .dart_tool/verify.log 2>&1' }),
    pre('Bash', { command: 'git commit -m "feat: x"' }),
    pre('Agent', { subagent_type: 'reviewer' }),
    pre('Bash', { command: 'git push -u origin feat/x:feat/x' }),
  ])
  const seq = states.map((s) => `${s.stage}${s.waiting ? '*' : ''}`)
  assert.deepEqual(seq, [
    'intake',
    'intake',
    'intake',
    'spec',
    'spec',
    'spec-review*',
    'spec-review',
    'slice',
    'slice*',
    'slice',
    'implement',
    'implement',
    'accept',
    'verify',
    'verify',
    'review',
    'handoff',
  ])
  const last = states[states.length - 1]
  assert.equal(last.route, 'design-first')
  const m = paneModel(ship.graph, states[5], 'ship')
  const byId = Object.fromEntries(m.phases.flatMap((p) => p.steps).map((n) => [n.id, n.status]))
  assert.equal(byId.triage, 'done')
  assert.equal(byId.interview, 'skipped')
  assert.equal(byId.research, undefined, 'a stage off the chosen route is not drawn')
  assert.ok(m.offRoute.includes('Research'))
  assert.equal(byId['spec-review'], 'waiting')
  assert.equal(m.card.kind, 'you')
})

test('direct route: main session edits after intake', () => {
  const states = replay([{ kind: 'prompt', text: '/ship 오타 수정' }, pre('Edit', { file_path: 'a.dart' }), pre('Bash', { command: 'tools/verify.sh' })])
  assert.equal(states[1].stage, 'implement')
  assert.equal(states[1].route, 'direct')
  assert.deepEqual(states[2].done, ['intake', 'triage', 'implement'])
})

test('research-first route and the plan gate', () => {
  const states = replay([
    { kind: 'prompt', text: '/ship 새 지도 SDK 도입' },
    pre('Agent', { subagent_type: 'Explore' }),
    pre('Agent', { subagent_type: 'general-purpose' }),
    pre('Agent', { subagent_type: 'specifier' }),
    pre('AskUserQuestion', { questions: [{ question: 'Spec ok?' }] }),
    post('AskUserQuestion', {}),
    pre('Agent', { subagent_type: 'tasker' }),
    pre('AskUserQuestion', { questions: [{ question: 'Plan gate: Files / Symbols / Connects to' }] }),
  ])
  assert.equal(states[1].stage, 'research')
  assert.equal(states[1].route, 'research-first')
  assert.equal(states[3].route, 'research-first')
  assert.equal(states[7].stage, 'plan')
  assert.equal(states[7].waiting, true)
})

// D69: a project adapter session reads bake's own agents through the four appended Agent rules.
const eff = effectiveAdapter(ship, 'team-app')
function replayWith(adapter: Adapter, events: BakeEvent[]): StageState[] {
  let s = emptyState('s', 'team-app', 0)
  const out: StageState[] = []
  let t = 1
  for (const e of events) {
    s = detect(adapter, s, e, (t += 100_000)).state
    out.push(s)
  }
  return out
}

test('A-10: bake-implementer in a project adapter session moves to implement', () => {
  const states = replayWith(eff, [{ kind: 'prompt', text: '/ship 결제 화면' }, pre('Agent', { subagent_type: 'bake-implementer' })])
  assert.equal(states[1].stage, 'implement')
  const tasker = replayWith(eff, [{ kind: 'prompt', text: '/ship x' }, pre('Agent', { subagent_type: 'bake:bake-tasker' })])
  assert.equal(tasker[1].stage, 'slice')
})

test('A-10: only the four bake Agent rules are appended, after the project rules', () => {
  const appended = eff.stage_map.slice(eff.stage_map.length - 4)
  assert.deepEqual(
    appended.map((r) => [r.tool, r.stage, r.actor]),
    [
      ['Agent', 'spec', 'bake-specifier'],
      ['Agent', 'slice', 'bake-tasker'],
      ['Agent', 'implement', 'bake-implementer'],
      ['Agent', 'review', 'bake-reviewer'],
    ],
  )
  assert.equal(eff.stage_map.length, ASK_RULES.length + ship.stage_map.length + 4)
  assert.ok(!eff.stage_map.some((r) => r.reset && BAKE_STAGE_MAP.includes(r)), 'no /bake reset rule')
})

test('A-10: a project rule matching the same call wins', () => {
  const own: Adapter = { ...ship, stage_map: [{ on: 'pre', tool: 'Agent', field: 'subagent_type', match: '^bake-implementer$', stage: 'review' }, ...ship.stage_map] }
  const states = replayWith(effectiveAdapter(own, 'team-app'), [{ kind: 'prompt', text: '/ship x' }, pre('Agent', { subagent_type: 'bake-implementer' })])
  assert.equal(states[1].stage, 'review')
})

test('A-10: bake stage <id> does not move a project adapter session', () => {
  const states = replayWith(eff, [{ kind: 'prompt', text: '/ship x' }, pre('Bash', { command: 'bake stage review' }), pre('Bash', { command: 'bake stage handoff' })])
  assert.equal(states[1].stage, 'intake')
  assert.equal(states[2].stage, 'intake')
})

test('without skill the full /bake map still applies', () => {
  const { skill: _s, ...rest } = ship
  const merged = effectiveAdapter(rest as Adapter, 'team-app')
  assert.equal(merged.stage_map.length, ship.stage_map.length + BAKE_STAGE_MAP.length)
})

// D68: artifacts.spec and artifacts.tasks are optional regexes.
test('artifacts: validation accepts the optional field', () => {
  assert.deepEqual(validateAdapter({ ...ship, artifacts: { spec: '^docs/specs/[^/]+/spec\\.md$', tasks: '^docs/specs/[^/]+/tasks/[^/]+\\.md$' } }), [])
  assert.deepEqual(validateAdapter({ ...ship, artifacts: {} }), [])
  assert.deepEqual(validateAdapter({ ...ship, artifacts: { spec: '^docs/' } }), [])
})

test('artifacts: wrong shapes are rejected', () => {
  assert.deepEqual(validateAdapter({ ...ship, artifacts: 'docs' }).map((e) => e.path), ['artifacts'])
  assert.deepEqual(validateAdapter({ ...ship, artifacts: { spec: 3, tasks: [] } }).map((e) => e.path), ['artifacts.spec', 'artifacts.tasks'])
})

test('artifacts: an invalid regex keeps the adapter and matches nothing', () => {
  const bad = { ...ship, artifacts: { spec: '([', tasks: '^docs/specs/[^/]+/tasks/' } }
  assert.deepEqual(validateAdapter(bad), [], 'a bad pattern must not drop the whole adapter')
  assert.equal(artifactMatches(bad.artifacts.spec, '(['), false)
  assert.equal(artifactMatches(bad.artifacts.spec, 'docs/specs/x/spec.md'), false)
  assert.equal(artifactMatches(bad.artifacts.tasks, 'docs/specs/x/tasks/1.md'), true)
  assert.equal(artifactMatches(undefined, 'docs/specs/x/spec.md'), false)
})
