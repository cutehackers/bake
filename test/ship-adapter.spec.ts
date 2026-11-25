import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { detect } from '../lib/stage.ts'
import { ASK_RULES, BAKE_ENTRY_RULES, BAKE_STAGE_MAP, artifactMatches, effectiveAdapter, validateAdapter } from '../lib/adapter.ts'
import { paneModel } from '../lib/view/pane.ts'
import { emptyState } from '../lib/types.ts'
import type { Adapter, BakeEvent, StageState } from '../lib/types.ts'

const team = JSON.parse(fs.readFileSync(new URL('./fixtures/adapters/team-app.json', import.meta.url), 'utf8')) as Adapter
const pre = (tool: string, input: Record<string, unknown>, agentId?: string): BakeEvent => ({ kind: 'tool', phase: 'pre', tool, input, agentId })
const post = (tool: string, input: Record<string, unknown>): BakeEvent => ({ kind: 'tool', phase: 'post', tool, input })

function replay(events: BakeEvent[]): StageState[] {
  let s = emptyState('s', 'team-app', 0)
  const out: StageState[] = []
  let t = 1
  for (const e of events) {
    s = detect(team, s, e, (t += 100_000)).state
    out.push(s)
  }
  return out
}

test('adapter is valid', () => {
  assert.deepEqual(validateAdapter(team), [])
})

test('A6: design-first project skill run moves through the pane in order', () => {
  const states = replay([
    { kind: 'prompt', text: '/team-flow 결제 화면에 새 계약 추가' },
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
  const m = paneModel(team.graph, states[5], 'team-flow')
  const byId = Object.fromEntries(m.phases.flatMap((p) => p.steps).map((n) => [n.id, n.status]))
  assert.equal(byId.triage, 'done')
  assert.equal(byId.interview, 'skipped')
  assert.equal(byId.research, undefined, 'a stage off the chosen route is not drawn')
  assert.ok(m.offRoute.includes('Research'))
  assert.equal(byId['spec-review'], 'waiting')
  assert.equal(m.card.kind, 'you')
})

test('direct route: main session edits after intake', () => {
  const states = replay([{ kind: 'prompt', text: '/team-flow 오타 수정' }, pre('Edit', { file_path: 'a.dart' }), pre('Bash', { command: 'tools/verify.sh' })])
  assert.equal(states[1].stage, 'implement')
  assert.equal(states[1].route, 'direct')
  assert.deepEqual(states[2].done, ['intake', 'triage', 'implement'])
})

test('research-first route and the plan gate', () => {
  const states = replay([
    { kind: 'prompt', text: '/team-flow 새 지도 SDK 도입' },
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
const eff = effectiveAdapter(team, 'team-app')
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
  const states = replayWith(eff, [{ kind: 'prompt', text: '/team-flow 결제 화면' }, pre('Agent', { subagent_type: 'bake-implementer' })])
  assert.equal(states[1].stage, 'implement')
  const tasker = replayWith(eff, [{ kind: 'prompt', text: '/team-flow x' }, pre('Agent', { subagent_type: 'bake:bake-tasker' })])
  assert.equal(tasker[1].stage, 'slice')
})

test('A-10: the four bake Agent rules are appended last, after the project rules and the /bake entry rules (D114)', () => {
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
  assert.equal(eff.stage_map.length, ASK_RULES.length + team.stage_map.length + BAKE_ENTRY_RULES.length + 4)
  // D114: the /bake entry rules sit right after the project rules; no `bake stage` rule is appended.
  assert.deepEqual(eff.stage_map.slice(ASK_RULES.length + team.stage_map.length, -4), BAKE_ENTRY_RULES)
  assert.deepEqual(eff.stage_map.filter((r) => r.reset && BAKE_STAGE_MAP.includes(r)), BAKE_ENTRY_RULES)
})

test('A-10: a project rule matching the same call wins', () => {
  const own: Adapter = { ...team, stage_map: [{ on: 'pre', tool: 'Agent', field: 'subagent_type', match: '^bake-implementer$', stage: 'review' }, ...team.stage_map] }
  const states = replayWith(effectiveAdapter(own, 'team-app'), [{ kind: 'prompt', text: '/team-flow x' }, pre('Agent', { subagent_type: 'bake-implementer' })])
  assert.equal(states[1].stage, 'review')
})

test('A-10: bake stage <id> does not move a project adapter session', () => {
  const states = replayWith(eff, [{ kind: 'prompt', text: '/team-flow x' }, pre('Bash', { command: 'bake stage review' }), pre('Bash', { command: 'bake stage handoff' })])
  assert.equal(states[1].stage, 'intake')
  assert.equal(states[2].stage, 'intake')
})

test('without skill the full /bake map still applies', () => {
  const { skill: _s, ...rest } = team
  const merged = effectiveAdapter(rest as Adapter, 'team-app')
  assert.equal(merged.stage_map.length, team.stage_map.length + BAKE_STAGE_MAP.length)
})

// D68: artifacts.spec and artifacts.tasks are optional regexes.
test('artifacts: validation accepts the optional field', () => {
  assert.deepEqual(validateAdapter({ ...team, artifacts: { spec: '^docs/specs/[^/]+/spec\\.md$', tasks: '^docs/specs/[^/]+/tasks/[^/]+\\.md$' } }), [])
  assert.deepEqual(validateAdapter({ ...team, artifacts: {} }), [])
  assert.deepEqual(validateAdapter({ ...team, artifacts: { spec: '^docs/' } }), [])
})

test('artifacts: wrong shapes are rejected', () => {
  assert.deepEqual(validateAdapter({ ...team, artifacts: 'docs' }).map((e) => e.path), ['artifacts'])
  assert.deepEqual(validateAdapter({ ...team, artifacts: { spec: 3, tasks: [] } }).map((e) => e.path), ['artifacts.spec', 'artifacts.tasks'])
})

test('artifacts: an invalid regex keeps the adapter and matches nothing', () => {
  const bad = { ...team, artifacts: { spec: '([', tasks: '^docs/specs/[^/]+/tasks/' } }
  assert.deepEqual(validateAdapter(bad), [], 'a bad pattern must not drop the whole adapter')
  assert.equal(artifactMatches(bad.artifacts.spec, '(['), false)
  assert.equal(artifactMatches(bad.artifacts.spec, 'docs/specs/x/spec.md'), false)
  assert.equal(artifactMatches(bad.artifacts.tasks, 'docs/specs/x/tasks/1.md'), true)
  assert.equal(artifactMatches(undefined, 'docs/specs/x/spec.md'), false)
})

// 2026-11-13 design-first run of a project skill: a note written under .tasks/ before the spec made the route direct,
// the specifier did not change it, and each wave's accept -> implement counted as rework (D94, D95).
test('D94: a design-first run that writes notes before the spec keeps its route and counts no wave as rework', () => {
  const states = replay([
    { kind: 'prompt', text: '/team-flow FG 기록 비교 화면' },
    pre('AskUserQuestion', { questions: [{ question: '케이스: 설계 먼저로 갈까요?' }] }),
    post('AskUserQuestion', {}),
    pre('Write', { file_path: '/repo/.tasks/fg-compare/figma-notes.md' }),
    pre('Write', { file_path: '/repo/docs/research/fg.md' }),
    pre('Write', { file_path: '/repo/docs/design/specs/fg/spec.md' }),
    pre('Agent', { subagent_type: 'specifier' }),
    pre('AskUserQuestion', { questions: [{ question: 'Spec 승인?' }] }),
    post('AskUserQuestion', {}),
    pre('Agent', { subagent_type: 'tasker' }),
    pre('Agent', { subagent_type: 'implementer' }),
    pre('Bash', { command: 'git diff --stat' }),
    pre('Agent', { subagent_type: 'implementer' }),
    pre('Bash', { command: 'git diff --stat' }),
  ])
  assert.equal(states[5].stage, 'triage', 'notes, research and spec files are not implementation')
  assert.equal(states[5].route, null)
  const last = states.at(-1)!
  assert.equal(last.route, 'design-first')
  assert.equal(last.stage, 'accept')
  assert.deepEqual(last.rounds ?? {}, {}, 'a wave is a cycle, not a rework')
  assert.equal(states[12].rework, null)
  assert.equal(states[12].uncertain, false)
  assert.ok(!last.done.slice(0, last.done.indexOf('spec')).includes('implement'))
})

test('D94: a code edit after triage still means the direct route', () => {
  const states = replay([{ kind: 'prompt', text: '/team-flow 오타' }, pre('Edit', { file_path: '/repo/packages/a/lib/a.dart' })])
  assert.equal(states[1].stage, 'implement')
  assert.equal(states[1].route, 'direct')
})

test('D95: graph.cycles is validated and a listed move back is no rework; others still are', () => {
  assert.equal(validateAdapter({ ...team, graph: { ...team.graph, cycles: [{ from: 'accept', to: 'nope' }] } } as unknown as Adapter).length, 1)
  assert.equal(validateAdapter({ ...team, graph: { ...team.graph, cycles: {} } } as unknown as Adapter).length, 1)
  const states = replay([
    { kind: 'prompt', text: '/team-flow x' },
    pre('Agent', { subagent_type: 'implementer' }),
    pre('Bash', { command: 'tools/verify.sh' }),
    pre('Agent', { subagent_type: 'implementer' }),
  ])
  assert.deepEqual(states.at(-1)!.rounds, { 'verify>implement': 1 })
})

// D97: the project skill promotes 직행 to 설계 먼저 on a design gap (SKILL §7). The specifier then replaces direct only;
// a 조사 먼저 run that goes on to the specifier keeps research-first.
test('D97: a direct run promoted to design-first takes the new route at the specifier', () => {
  const states = replay([
    { kind: 'prompt', text: '/team-flow 버튼 색' },
    pre('Edit', { file_path: '/repo/packages/a/lib/a.dart' }),
    pre('Agent', { subagent_type: 'specifier' }),
  ])
  assert.equal(states[1].route, 'direct')
  assert.equal(states[2].route, 'design-first')
  assert.equal(states[2].rework?.kind, 'route')
  assert.deepEqual(states[2].rounds ?? {}, { 'implement>spec': 1 })
})

test('D97: research-first keeps its route through the specifier and the implementers', () => {
  const states = replay([
    { kind: 'prompt', text: '/team-flow 지도 SDK' },
    pre('Agent', { subagent_type: 'Explore' }),
    pre('Write', { file_path: '/repo/docs/research/RESEARCH-map.md' }),
    pre('Agent', { subagent_type: 'specifier' }),
    pre('Agent', { subagent_type: 'tasker' }),
    pre('Agent', { subagent_type: 'implementer' }),
    pre('Bash', { command: 'git diff -- packages/map' }),
    pre('Agent', { subagent_type: 'implementer' }),
  ])
  assert.ok(states.slice(1).every((s) => s.route === 'research-first'))
  assert.deepEqual(states.at(-1)!.rounds ?? {}, {})
})

test('D97: force_route as a list is validated', () => {
  const bad = { ...team, stage_map: [{ on: 'pre', tool: 'Agent', route: 'x', force_route: [1] }] }
  assert.equal(validateAdapter(bad as unknown as Adapter).length, 1)
})
