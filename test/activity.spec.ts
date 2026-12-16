// spec 2026-12-16-pane-activity A1–A5: the stage timeline from a task record, the Activity model and the layout classes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { foldRecord, parseEvents } from '../lib/record/fold.ts'
import { buildTimeline } from '../lib/record/timeline.ts'
import { activityModel, liveLine } from '../lib/view/activity.ts'
import type { LiveLine } from '../lib/view/activity.ts'
import { paneLayout } from '../lib/view/layout.ts'

const MIN = 60_000
const T0 = 1_700_000_000_000
const rec = (lines: Record<string, unknown>[]) => lines.map((l) => JSON.stringify(l)).join('\n') + '\n'
const stage = (at: number, st: string, extra: Record<string, unknown> = {}) => ({ type: 'stage', at: T0 + at * MIN, session_id: 's', stage: st, route: 'design-first', done: [], waiting: false, uncertain: false, actor: null, ...extra })

const LINES = [
  { type: 'created', at: T0, mode: 'interactive', title: 't', project: 'p' },
  stage(0, 'intake'),
  stage(3, 'spec'),
  stage(8, 'spec-review', { waiting: true }),
  stage(12, 'spec-review', { waiting: false }),
  stage(13, 'implement'),
  stage(35, 'verify'),
  { type: 'verify', at: T0 + 37 * MIN, code: 1, tests: 12 },
  stage(38, 'implement', { rework: { kind: 'rework', from: 'verify', round: 1 } }),
  stage(45, 'verify'),
]
const spans = () => buildTimeline(parseEvents(rec(LINES)).events)

test('A1: the timeline has one span per stay, with waits, passes and rework', () => {
  const s = spans()
  assert.deepEqual(s.map((x) => x.stage), ['intake', 'spec', 'spec-review', 'implement', 'verify', 'implement', 'verify'])
  assert.equal(s[0].end, T0 + 3 * MIN)
  assert.equal(s[2].waitedMs, 4 * MIN)
  assert.equal(s[2].waiting, false)
  assert.equal(s[5].pass, 2)
  assert.equal(s[5].backFrom, 'verify')
  assert.equal(s[6].pass, 2)
  assert.equal(s[6].end, null)
  assert.equal(s[4].notes[0]?.ok, false)
  assert.equal(foldRecord('x', parseEvents(rec(LINES)).events).timeline?.length, 7)
})

test('A1: a wait still open keeps waitSince, and ended closes the last span', () => {
  const open = buildTimeline(parseEvents(rec([stage(0, 'spec-review', { waiting: true })])).events)
  assert.equal(open[0].waitSince, T0)
  assert.equal(open[0].waiting, true)
  const done = buildTimeline(parseEvents(rec([stage(0, 'handoff'), { type: 'pr', at: T0 + MIN, url: 'u' }, { type: 'ended', at: T0 + 2 * MIN, reason: 'pr' }])).events)
  assert.equal(done[0].end, T0 + 2 * MIN)
  assert.equal(done[0].notes[0]?.kind, 'pr')
})

const label = (id: string) => ({ intake: 'Intake', spec: 'Spec', 'spec-review': 'Spec review', implement: 'Implement', verify: 'Verification' })[id] ?? id
const edit = (at: number, path: string): LiveLine => ({ at: T0 + at * MIN, task: 't', stage: 'implement', kind: 'edit', text: 'Edit → ' + path, path })

test('A2: finished rows are one line with a duration and a summary; the running row is open with its latest lines', () => {
  const live: LiveLine[] = [edit(14, 'a.ts'), edit(15, 'a.ts'), edit(16, 'b.ts'), ...[46, 47, 48, 49, 50, 51].map((m): LiveLine => ({ at: T0 + m * MIN, task: 't', stage: 'verify', kind: 'run' as const, text: 'Run npm test ' + m }))]
  const m = activityModel({ spans: spans(), label, live, taskId: 't', open: [], ended: false })!
  assert.equal(m.rows.length, 7)
  const byLabel = (l: string, i = 0) => m.rows.filter((r) => r.label.startsWith(l))[i]
  assert.equal(byLabel('Spec review').dur, '5m')
  assert.match(byLabel('Spec review').note, /waited 4m for you/)
  assert.match(byLabel('Implement').note, /2 files edited/)
  assert.equal(byLabel('Implement').open, false)
  assert.equal(byLabel('Verification').mark, 'failed')
  assert.match(byLabel('Verification').note, /Checks failed/)
  assert.match(byLabel('Implement', 1).label, /2nd pass/)
  assert.match(byLabel('Implement', 1).note, /again after Verification/)
  const run = m.rows[6]
  assert.equal(run.mark, 'current')
  assert.equal(run.dur, '')
  assert.equal(run.since, T0 + 45 * MIN)
  assert.equal(run.open, true)
  assert.equal(run.detail.length, 5)
  assert.equal(run.hidden, 1)
  assert.equal(run.detail[4].text, 'Run npm test 51')
})

test('A3: a finished row opens when its key is open, and shows its lines in time order with the notes', () => {
  const live = [edit(14, 'a.ts')]
  const m = activityModel({ spans: spans(), label, live, taskId: 't', open: ['3'], ended: false })!
  assert.equal(m.rows[3].open, true)
  assert.equal(m.rows[3].detail[0].text, 'Edit → a.ts')
  const v = activityModel({ spans: spans(), label, live, taskId: 't', open: ['4'], ended: false })!
  assert.deepEqual(v.rows[4].detail.map((d) => d.mark), ['fail'])
})

test('A3: live lines of another task are not counted, no spans means no model, rows beyond 8 fold into a count', () => {
  const m = activityModel({ spans: spans(), label, live: [{ ...edit(14, 'a.ts'), task: 'other' }], taskId: 't', open: [], ended: false })!
  assert.equal(m.rows[3].note, '')
  assert.equal(activityModel({ spans: [], label, live: [], taskId: 't', open: [], ended: false }), null)
  const many = buildTimeline(parseEvents(rec(Array.from({ length: 12 }, (_, i) => stage(i, i % 2 ? 'verify' : 'implement')))).events)
  const f = activityModel({ spans: many, label, live: [], taskId: 't', open: [], ended: false })!
  assert.equal(f.rows.length, 8)
  assert.equal(f.hiddenRows, 4)
})

test('A4: the live line of a tool call: edits, runs, agents and questions; bake commands and reads are left out', () => {
  const ev = (tool: string, input: Record<string, unknown>) => liveLine({ kind: 'tool', phase: 'pre', tool, input }, T0, 'implement', 't')
  assert.equal(ev('Edit', { file_path: '/repo/src/lib/a.ts' })?.text, 'Edit → src/lib/a.ts')
  assert.equal(ev('Write', { file_path: '/repo/test/b.ts' })?.kind, 'edit')
  assert.equal(ev('Bash', { command: 'npm test' })?.text, 'Run npm test')
  assert.equal(ev('Bash', { command: 'bake stage verify' }), null)
  assert.equal(ev('Read', { file_path: '/x' }), null)
  assert.equal(ev('Agent', { description: 'review the diff' })?.text, 'Agent → review the diff')
  assert.equal(ev('AskUserQuestion', {})?.text, 'Asked you a question')
  assert.equal(liveLine({ kind: 'tool', phase: 'post', tool: 'Edit', input: { file_path: '/a' } }, T0, null, null), null)
  assert.match(ev('Bash', { command: 'curl -H "Authorization: Bearer ghp_abcdefghijklmnopqrstuvwxyz0123456789"' })?.text ?? '', /^Run curl/)
  assert.doesNotMatch(ev('Bash', { command: 'echo ghp_abcdefghijklmnopqrstuvwxyz0123456789' })?.text ?? '', /ghp_abcdef/)
  assert.equal(liveLine({ kind: 'subagent_stop', agentType: 'bake:bake-reviewer' }, T0, 'review', 't')?.text, 'bake-reviewer finished')
})

test('A5: the layout class follows the pane width; the picture never grows past its own width', () => {
  assert.deepEqual(paneLayout(40), { cls: 'narrow', imageWidth: 320, columns: false })
  assert.equal(paneLayout(20).imageWidth, 260)
  assert.deepEqual(paneLayout(48), { cls: 'regular', imageWidth: 384, columns: false })
  assert.equal(paneLayout(70).imageWidth, 520)
  assert.deepEqual(paneLayout(100), { cls: 'regular', imageWidth: 520, columns: false })
  assert.deepEqual(paneLayout(120), { cls: 'wide', imageWidth: 480, columns: true })
  assert.equal(paneLayout(250).imageWidth, 480)
  assert.equal(paneLayout(undefined).cls, 'narrow')
})

test('review: an abandoned last stage is not drawn as finished; a run with no tests is not a failure; a wait says so', () => {
  const gone = buildTimeline(parseEvents(rec([stage(0, 'implement'), { type: 'ended', at: T0 + 5 * MIN, reason: 'abandoned' }])).events)
  const m = activityModel({ spans: gone, label, live: [], taskId: 't', open: [], ended: true })!
  assert.equal(m.rows[0].mark, 'failed')
  assert.match(m.rows[0].note, /abandoned/)
  const pr = buildTimeline(parseEvents(rec([stage(0, 'handoff'), { type: 'ended', at: T0 + MIN, reason: 'pr' }])).events)
  assert.equal(activityModel({ spans: pr, label, live: [], taskId: 't', open: [], ended: true })!.rows[0].mark, 'done')
  const none = buildTimeline(parseEvents(rec([stage(0, 'implement'), { type: 'verify', at: T0 + MIN, code: 0, tests: 0 }, stage(2, 'verify')])).events)
  const n = activityModel({ spans: none, label, live: [], taskId: 't', open: [], ended: false })!
  assert.equal(n.rows[0].mark, 'done')
  assert.match(n.rows[0].note, /Checks ran no tests/)
  const wait = buildTimeline(parseEvents(rec([stage(0, 'spec-review', { waiting: true })])).events)
  const w = activityModel({ spans: wait, label, live: [], taskId: 't', open: [], ended: false })!
  assert.equal(w.rows[0].mark, 'waiting')
  assert.equal(w.rows[0].since, T0)
  assert.match(w.rows[0].note, /waiting for you/)
})
