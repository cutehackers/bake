import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { detect } from '../lib/stage.ts'
import { validateAdapter } from '../lib/adapter.ts'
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
