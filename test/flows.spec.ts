// D52, D53: the real flows of SPEC §4.6.1 (R1–R7) drawn without a gap, and the task's resources in the pane.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detect, postInput } from '../lib/stage.ts'
import { builtinAdapter, BAKE_GRAPH } from '../lib/adapter.ts'
import { paneModel } from '../lib/view/pane.ts'
import { paneResources } from '../lib/view/files.ts'
import { renderLines } from '../lib/draw/term.ts'
import { foldRecord, seedState } from '../lib/record/fold.ts'
import { effectiveLayout } from '../lib/speclayout.ts'
import { emptyState } from '../lib/types.ts'
import type { Adapter, BakeEvent, StageState } from '../lib/types.ts'

const pre = (tool: string, input: Record<string, unknown>): BakeEvent => ({ kind: 'tool', phase: 'pre', tool, input })
const bash = (command: string): BakeEvent => pre('Bash', { command })
const postBash = (command: string, out: string): BakeEvent => ({ kind: 'tool', phase: 'post', tool: 'Bash', input: postInput({ command }, out) })
const edit = (file_path = '/repo/src/a.ts'): BakeEvent => pre('Edit', { file_path })

function run(events: BakeEvent[], adapter: Adapter = builtinAdapter('p'), from?: StageState): StageState {
  let s = from ?? emptyState('s1', 'p', 0)
  let t = 1000
  for (const e of events) {
    s = detect(adapter, s, e, t).state
    t += 120_000
  }
  return s
}

const text = (s: StageState, graph = BAKE_GRAPH) => renderLines(paneModel(graph, s, 'bake'), 100).map((l) => l.text).join('\n')

const toReview = (route = 'direct'): BakeEvent[] => [
  { kind: 'prompt', text: '/bake x' },
  bash(`bake stage triage && bake route ${route}`),
  bash('bake stage implement'),
  bash('bake stage accept'),
  bash('bake verify'),
  bash('bake stage review'),
]

test('R1: fixing a failed verification is implementation after Verification, then verification again', () => {
  const fixing = run([...toReview().slice(0, 5), edit()])
  assert.equal(fixing.stage, 'implement')
  assert.match(text(fixing), /● Now · Implementation\n {2}Writing code, tests first · rework after Verification, round 1$/m)
  const again = run([bash('bake verify')], undefined, fixing)
  assert.equal(again.stage, 'verify')
  assert.equal(again.rework, null)
  assert.doesNotMatch(text(again), /rework/)
})

test('R2: review findings are fixed, verified and sent back to the same reviewer as round 2', () => {
  const fixing = run([...toReview(), edit()])
  assert.match(text(fixing), /rework after Code review, round 1 of 3$/m)
  const verifying = run([bash('bake verify')], undefined, fixing)
  assert.match(text(verifying), /● Now · Verification\n {2}Running the project's checks · rework after Code review, round 1 of 3$/m)
  const rereview = run([bash('bake stage review'), pre('SendMessage', { to: 'bake-reviewer', message: 'fixed in abc123' })], undefined, verifying)
  assert.equal(rereview.stage, 'review')
  assert.equal(rereview.rework, null)
  const m = paneModel(BAKE_GRAPH, rereview, 'bake')
  const step = m.phases.flatMap((p) => p.steps).find((st) => st.id === 'review')!
  assert.equal(step.status, 'current')
  assert.equal(step.note, 'round 2')
})

test('R3: rejecting a result in acceptance and dispatching the implementer again', () => {
  const s = run([...toReview().slice(0, 4), pre('Agent', { subagent_type: 'bake:bake-implementer' })])
  assert.equal(s.stage, 'implement')
  assert.equal(s.actor, 'bake-implementer')
  assert.match(text(s), /Writing code, tests first \(bake-implementer\) · rework after Acceptance, round 1$/m)
})

test('R4: rewriting the spec after the spec gate', () => {
  const s = run([{ kind: 'prompt', text: '/bake x' }, bash('bake stage triage && bake route design-first'), bash('bake stage spec'), bash('bake stage spec-review'), bash('bake stage spec')])
  assert.match(text(s), /● Now · Spec\n {2}Writing the spec · rework after Spec review, round 1$/m)
  assert.equal(s.uncertain, false)
})

test('R5: a direct change that needs a design goes back to the spec with the route changed, not counted as rework', () => {
  const s = run([{ kind: 'prompt', text: '/bake x' }, bash('bake stage triage && bake route direct'), bash('bake stage implement'), edit(), bash('bake route design-first'), bash('bake stage spec')])
  assert.equal(s.route, 'design-first')
  assert.deepEqual(s.rounds, {})
  const t = text(s)
  assert.match(t, /^Design-first · step 4 of 12$/m)
  assert.match(t, /Writing the spec · route changed from Direct$/m)
  assert.equal(s.uncertain, false)
})

test('R6: a stopped handoff waits on the person with its reason; the next stage clears it', () => {
  const s = run([...toReview(), bash('bake stage handoff'), postBash('bake handoff --title t', 'handoff stopped: push gate found 1 finding(s) on bake/x\n')])
  assert.equal(s.stage, 'handoff')
  assert.equal(s.waiting, true)
  assert.equal(s.blocked, 'push gate found 1 finding(s) on bake/x')
  // D98: a session with no task gets no inbox item, so the pane does not point there.
  assert.match(text(s), /⏸ YOUR TURN · Handoff stopped\n {2}push gate found 1 finding\(s\) on bake\/x\.$/m)
  // A task's pane (bound or unattended) points at the inbox, where the item is.
  const ctx = { id: 't1', title: 't', holder: null, mine: true, ended: null, archived: false, spec: null }
  const t = renderLines(paneModel(BAKE_GRAPH, s, 'bake', ctx), 100).map((l) => l.text).join('\n')
  assert.match(t, /⏸ YOUR TURN · Handoff stopped\n {2}push gate found 1 finding\(s\) on bake\/x\. See the inbox \(\/bake-floor\)\.$/m)
  // D98: the item line an interactive handoff prints is read from its stdout.
  const item = { kind: 'push-gate', title: 'push gate found 1 finding(s) on bake/x', body: 'secret: a.ts', branch: 'bake/x' }
  const post = postInput({ command: 'bake handoff --title t' }, { stdout: `handoff item: ${JSON.stringify(item)}\nhandoff stopped: ${item.title}\n`, stderr: '' })
  assert.deepEqual(post._handoff_item, item)
  assert.equal(postInput({ command: 'bake handoff' }, { stdout: 'handoff item: {"kind":"pr-ready","title":"x","body":""}\n' })._handoff_item, undefined)
  assert.equal(postInput({ command: 'echo' }, { stdout: `handoff item: ${JSON.stringify(item)}\n` })._handoff_item, undefined)
  const fixed = run([edit()], undefined, s)
  assert.equal(fixed.blocked, null)
  assert.equal(fixed.waiting, false)
  // Fixing the stop by verifying or reviewing again is a rework after Handoff, not a guess (real run, 2.1.311).
  for (const cmd of ['bake verify', 'bake stage review']) {
    const again = run([bash(cmd)], undefined, s)
    assert.equal(again.uncertain, false, cmd)
    assert.equal(again.rework?.from, 'handoff', cmd)
  }
  // A handoff that opens the PR is not a stop.
  assert.equal(run([...toReview(), bash('bake stage handoff'), postBash('bake handoff --title t', 'https://github.com/a/b/pull/3\n')]).blocked, null)
  // Retrying the stopped handoff from handoff itself: the opened PR replaces the stop (real pane, 2.1.312).
  const opened = run([postBash('bake handoff --title t', 'https://github.com/a/b/pull/3\n')], undefined, s)
  assert.equal(opened.blocked, null)
  assert.equal(opened.waiting, true)
  assert.match(text(opened), /⏸ YOUR TURN · Handoff\n {2}Review and merge the pull request\.$/m)
})

test('R7: after the PR opens, fixing CI or review comments is rework after Handoff, and the next handoff waits again', () => {
  const opened = run([...toReview(), bash('bake stage handoff'), postBash('bake handoff --title t', 'https://github.com/a/b/pull/3\n')])
  assert.equal(opened.waiting, true)
  const fixing = run([edit()], undefined, opened)
  assert.equal(fixing.stage, 'implement')
  assert.equal(fixing.waiting, false)
  assert.match(text(fixing), /rework after Handoff, round 1$/m)
  const again = run([bash('bake verify'), bash('bake stage review'), bash('bake handoff --title t'), postBash('bake handoff --title t', 'pushed\nhttps://github.com/a/b/pull/3\n')], undefined, fixing)
  assert.equal(again.stage, 'handoff')
  assert.equal(again.waiting, true)
  assert.equal(again.rework, null)
  assert.match(text(again), /⏸ YOUR TURN · Handoff\n {2}Review and merge the pull request\.$/m)
})

test('A45: a move back outside graph.rework is uncertain; a graph without the list accepts every move back', () => {
  const s = run([...toReview(), bash('bake stage plan')])
  assert.equal(s.stage, 'plan')
  assert.equal(s.uncertain, true)
  const plain: Adapter = { ...builtinAdapter('p'), graph: { ...BAKE_GRAPH, rework: undefined } }
  const t = run([...toReview(), bash('bake stage plan')], plain)
  assert.equal(t.uncertain, false)
  assert.equal(t.rework?.from, 'review')
})

test('A45: a new /bake clears rework, rounds and blocked', () => {
  const s = run([...toReview(), edit(), bash('bake stage handoff'), postBash('bake handoff', 'handoff stopped: x\n')])
  assert.ok(s.blocked)
  const r = run([{ kind: 'prompt', text: '/bake y' }], undefined, s)
  assert.equal(r.rework, null)
  assert.deepEqual(r.rounds, {})
  assert.equal(r.blocked, null)
})

test('A45: editing spec folder files or files under .bake never moves the stage', () => {
  const base = toReview().slice(0, 4)
  assert.equal(run([...base, edit('/u/.bake/p/specs/2026-10-27-x/tasks/1-a.md')]).stage, 'accept')
  assert.equal(run([...base, edit('/repo/docs/specs/2026-10-27-x/spec.md')]).stage, 'accept')
  assert.equal(run([...base, pre('Write', { file_path: '/u/.bake/p/notes.md' })]).stage, 'accept')
  assert.equal(run([...base, edit('/repo/src/b.ts')]).stage, 'implement')
})

test('A46: stage lines carry rework, rounds and blocked; a receiving session starts without blocked or waiting', () => {
  const v = foldRecord('T', [
    { type: 'created', at: 1, mode: 'interactive', title: 't', project: 'p' },
    { type: 'stage', at: 2, session_id: 'A', stage: 'handoff', route: 'direct', done: ['intake'], waiting: true, uncertain: false, actor: null, rework: { kind: 'rework', from: 'review', round: 1, max: 3 }, rounds: { 'review>implement': 1 }, blocked: 'push gate' },
  ])
  assert.deepEqual(v.state?.rework, { kind: 'rework', from: 'review', round: 1, max: 3 })
  assert.deepEqual(v.state?.rounds, { 'review>implement': 1 })
  assert.equal(v.state?.blocked, 'push gate')
  const seeded = seedState(v, 'B', 'p', 9)
  assert.equal(seeded.blocked, null)
  assert.equal(seeded.waiting, false)
  assert.deepEqual(seeded.rounds, { 'review>implement': 1 })
  // Old lines without the fields read as none.
  const old = foldRecord('T', [{ type: 'stage', at: 2, session_id: 'A', stage: 'spec', route: null, done: [], waiting: false, uncertain: false, actor: null }])
  assert.equal(old.state?.rework, null)
  assert.deepEqual(old.state?.rounds, {})
  assert.equal(old.state?.blocked, null)
})

test('A48: paneResources lists the task folder, spec files, branch and PR from the record only', () => {
  // spec 2026-11-24-pane-workflow-docs D1: the same list workflowDocs gives, with the breakdown beside the brief.
  const pick = (list: { label: string; kind: string; target: string }[]) => list.map(({ label, kind, target }) => ({ label, kind, target }))
  const home = effectiveLayout({}, '/h/p/specs')
  const roots = { taskDir: '/h/p/tasks/T', specStatus: '/h/p/specs', repo: null }
  const bare = foldRecord('T', [{ type: 'created', at: 1, mode: 'interactive', title: 't', project: 'p' }])
  assert.deepEqual(pick(paneResources(bare, home, roots)), [{ label: 'Task record', kind: 'path', target: '/h/p/tasks/T' }])
  const full = foldRecord('T', [
    { type: 'created', at: 1, mode: 'interactive', title: 't', project: 'p' },
    { type: 'spec', at: 2, spec_id: '2026-10-27-x' },
    { type: 'ended', at: 3, reason: 'pr', branch: 'bake/x', pr: 'https://github.com/a/b/pull/3' },
  ])
  assert.deepEqual(pick(paneResources(full, home, roots)), [
    { label: 'Task record', kind: 'path', target: '/h/p/tasks/T' },
    { label: 'Spec', kind: 'path', target: '/h/p/specs/2026-10-27-x/spec.md' },
    { label: 'Brief', kind: 'path', target: '/h/p/specs/2026-10-27-x/brief.md' },
    { label: 'Breakdown', kind: 'path', target: '/h/p/specs/2026-10-27-x/breakdown.md' },
    { label: 'Tasks', kind: 'path', target: '/h/p/specs/2026-10-27-x/tasks' },
    { label: 'Research', kind: 'path', target: '/h/p/specs/2026-10-27-x/research' },
    { label: 'Branch bake/x', kind: 'copy', target: 'bake/x' },
    { label: 'Pull request', kind: 'url', target: 'https://github.com/a/b/pull/3' },
  ])
  // Project mode: spec and tasks in the repository, the brief always in $BAKE_HOME.
  const project = pick(paneResources(full, effectiveLayout({ layout: { spec: 'docs/specs/{id}/spec.md' } }, '/h/p/specs'), { ...roots, repo: '/repo' }))
  const at = (label: string, list = project) => list.find((r) => r.label === label)?.target
  assert.equal(at('Spec'), '/repo/docs/specs/2026-10-27-x/spec.md')
  assert.equal(at('Brief'), '/h/p/specs/2026-10-27-x/brief.md')
  assert.equal(at('Tasks'), '/repo/docs/specs/2026-10-27-x/tasks')
  // A flat layout (spec 2026-11-12 D9): the spec file and the task folder are where the layout puts them; an unknown
  // place is left out instead of guessed.
  const flatLayout = effectiveLayout({ layout: { spec: 'docs/design/specs/{id}.md', tasks: '.tasks/{id}/{n}-{slug}.md' } }, '/h/p/specs')
  const flat = pick(paneResources(full, flatLayout, { ...roots, repo: '/repo' }))
  assert.deepEqual([at('Spec', flat), at('Brief', flat), at('Tasks', flat)], ['/repo/docs/design/specs/2026-10-27-x.md', '/h/p/specs/2026-10-27-x/brief.md', '/repo/.tasks/2026-10-27-x'])
  assert.deepEqual(pick(paneResources(full, flatLayout, roots)).map((r) => r.label), ['Task record', 'Brief', 'Breakdown', 'Branch bake/x', 'Pull request'])
  // A pushed branch and a PR line before the end count too.
  const pushed = foldRecord('T', [{ type: 'pushed', at: 1, branch: 'bake/y' }, { type: 'pr', at: 2, url: 'https://github.com/a/b/pull/4' }])
  assert.deepEqual(pick(paneResources(pushed, home, roots)).slice(1), [
    { label: 'Branch bake/y', kind: 'copy', target: 'bake/y' },
    { label: 'Pull request', kind: 'url', target: 'https://github.com/a/b/pull/4' },
  ])
})
