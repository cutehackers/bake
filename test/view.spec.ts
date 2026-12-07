// Screen models (spec 2026-11-24-arch-restructure D10, A7): what lib/view builds, with no drawing. A test that also
// draws lines, SVG or chips lives in test/draw.spec.ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nodeStatus, paneModel } from '../lib/view/pane.ts'
import type { PaneTaskContext } from '../lib/view/pane.ts'
import { actionLabel, copyNotice, filesModel, paneResources, shortPath, stageDocRoles } from '../lib/view/files.ts'
import type { FileAction, PaneResource } from '../lib/view/files.ts'
import { progressSummary, sortSummaries } from '../lib/view/summary.ts'
import type { ProgressSummary } from '../lib/view/summary.ts'
import { specTitle, workflowDocs } from '../lib/record/docs.ts'
import type { DocRoots } from '../lib/record/docs.ts'
import { BAKE_GRAPH } from '../lib/adapter.ts'
import { emptyState } from '../lib/types.ts'
import type { StageState } from '../lib/types.ts'
import { foldRecord } from '../lib/record/fold.ts'
import type { TaskEvent, TaskView } from '../lib/record/fold.ts'
import { effectiveLayout } from '../lib/speclayout.ts'

const state = (over: Partial<StageState>): StageState => ({ ...emptyState('s', 'team-app', 0), ...over })

test('node statuses: done, current, waiting, skipped (on route, passed), pending, off-route', () => {
  const s = state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true })
  const st = (id: string) => nodeStatus(BAKE_GRAPH, s, BAKE_GRAPH.nodes.find((n) => n.id === id)!)
  assert.equal(st('intake'), 'done')
  assert.equal(st('research'), 'off-route')
  assert.equal(st('interview'), 'skipped')
  assert.equal(st('spec'), 'done')
  assert.equal(st('spec-review'), 'waiting')
  assert.equal(st('slice'), 'pending')
})

// D45 §3.9: what the own-session pane adds when the session points at a task record.
const taskCtx = (over: Partial<PaneTaskContext> = {}): PaneTaskContext => ({ id: 't-1', title: 'Fix login', holder: 'sess-A', mine: true, ended: null, archived: false, ...over })

test('D45, D128 D4: ended, abandoned and archived tasks say so at the end of the context line', () => {
  const s = state({ stage: 'handoff', route: 'direct' })
  assert.equal(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ ended: 'pr' })).context, 'Fix login · step 8 of 8 · PR opened')
  assert.equal(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ ended: 'abandoned' })).context, 'Fix login · step 8 of 8 · abandoned')
  assert.equal(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ ended: 'pr', archived: true })).context, 'Fix login · step 8 of 8 · archived')
  // No title: the task id stands in.
  assert.equal(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ title: null })).context, 't-1 · step 8 of 8 · Direct')
})

// D54 4.1: the copy notice keeps the person's HOME out of the screen.
test('A-1 shortPath puts ~ for HOME only at a path boundary', () => {
  assert.equal(shortPath('/u/.bake/x', '/u'), '~/.bake/x')
  assert.equal(shortPath('/u', '/u'), '~')
  assert.equal(shortPath('/ux/a', '/u'), '/ux/a')
  assert.equal(shortPath('/u/a', ''), '/u/a')
})

test('A-1 copyNotice: copied path, copied branch, failure with and without a reason', () => {
  const specRes = { label: 'Spec', kind: 'path' as const, target: '/u/.bake/p/specs/s1/spec.md' }
  const branch = { label: 'Branch feat/x', kind: 'copy' as const, target: 'feat/x' }
  assert.equal(copyNotice(specRes, { isCopied: true }, '/u'), 'Copied Spec path: ~/.bake/p/specs/s1/spec.md')
  assert.equal(copyNotice(branch, { isCopied: true }, '/u'), 'Copied Branch feat/x')
  assert.equal(copyNotice(specRes, { isCopied: false, reason: 'refused' }, '/u'), 'Could not copy (refused). Spec: ~/.bake/p/specs/s1/spec.md')
  assert.equal(copyNotice(specRes, { isCopied: false }, '/u'), 'Could not copy (error). Spec: ~/.bake/p/specs/s1/spec.md')
  // No HOME: the path stays as it is.
  assert.equal(copyNotice(specRes, { isCopied: true }, ''), 'Copied Spec path: /u/.bake/p/specs/s1/spec.md')
})

test('A-5 specTitle: the first "# " line before any "## ", outside code fences', () => {
  assert.equal(specTitle('# 제목\n\n## 1. Problem'), '제목')
  assert.equal(specTitle('#   pane   복사  알림  \n## 1'), 'pane 복사 알림')
  assert.equal(specTitle('## 1. Problem\n'), null)
  assert.equal(specTitle('```\n# x\n```\n## 1. Problem'), null)
  assert.equal(specTitle('## 1. Problem\n# x'), null)
  assert.equal(specTitle('#제목\n## 1'), null)
  assert.equal(specTitle('#\n## 1'), null)
  assert.equal(specTitle('# \n## 1'), null)
  assert.equal(specTitle('intro\n```md\n# fenced\n```\n# real\n## 1'), 'real')
})

const view = (over: Partial<TaskView>): TaskView => ({
  id: 'a1b2c3', title: null, mode: 'interactive', state: null, holder: null, specId: null, repo: null, specPath: null, tasksDir: null,
  branch: null, pr: null, ended: null, taskFiles: null, updatedAt: 0, ...over,
})
const sumOpts = (over: Partial<{ project: string; skill: string; specTitle: string | null; fallbackTitle: string | null }> = {}) => ({
  project: 'team-app', skill: 'bake', specTitle: null, fallbackTitle: null, ...over,
})

test('A115 progressSummary: stage and progress are the paneModel values for the same graph and state', () => {
  const cases: StageState[] = [
    state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true }),
    state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'], uncertain: true }),
    state({ stage: 'triage', route: 'design-first', done: ['intake'] }),
    state({ stage: 'intake' }),
  ]
  for (const s of cases) {
    const m = paneModel(BAKE_GRAPH, s, 'bake')
    const sum = progressSummary(BAKE_GRAPH, view({ state: s }), sumOpts())
    assert.equal(sum.stage, m.stage)
    assert.equal(sum.progress, m.progress)
  }
  const first = progressSummary(BAKE_GRAPH, view({ state: cases[0] }), sumOpts())
  assert.equal(first.stage, 'Spec review')
  assert.equal(first.progress, 'Design first · step 5 of 12')
  // The uncertain mark stays on the label, the route arrow does not.
  assert.equal(progressSummary(BAKE_GRAPH, view({ state: cases[1] }), sumOpts()).stage, 'Implementation ?')
  assert.equal(progressSummary(BAKE_GRAPH, view({ state: cases[2] }), sumOpts()).stage, 'Triage')
  // No stage line: no stage, no progress.
  const none = progressSummary(BAKE_GRAPH, view({}), sumOpts())
  assert.equal(none.stage, null)
  assert.equal(none.progress, '')
  assert.equal(none.turn, null)
})

test('A115 progressSummary: title order, turn, files cut to total, and the plain fields', () => {
  const t = (v: Partial<TaskView>, o: Parameters<typeof sumOpts>[0] = {}) => progressSummary(BAKE_GRAPH, view(v), sumOpts(o)).title
  const full = { specId: 'spec-x', title: 'Fix login' }
  assert.equal(t(full, { specTitle: 'Login spec', fallbackTitle: 'Queued' }), 'Login spec')
  assert.equal(t(full, { fallbackTitle: 'Queued' }), 'spec-x')
  assert.equal(t({ title: 'Fix login' }, { fallbackTitle: 'Queued' }), 'Fix login')
  assert.equal(t({}, { fallbackTitle: 'Queued' }), 'Queued')
  assert.equal(t({}), 'a1b2c3')

  const waiting = state({ stage: 'spec-review', route: 'design-first', waiting: true })
  assert.equal(progressSummary(BAKE_GRAPH, view({ state: waiting }), sumOpts()).turn, 'waiting')
  assert.equal(progressSummary(BAKE_GRAPH, view({ state: { ...waiting, blocked: 'checks failed' } }), sumOpts()).turn, 'stopped')
  assert.equal(progressSummary(BAKE_GRAPH, view({ state: { ...waiting, waiting: false } }), sumOpts()).turn, null)

  assert.equal(progressSummary(BAKE_GRAPH, view({}), sumOpts()).files, null)
  assert.deepEqual(progressSummary(BAKE_GRAPH, view({ taskFiles: { total: 5, done: ['1-a.md', '2-b.md'] } }), sumOpts()).files, { done: 2, total: 5 })
  assert.deepEqual(progressSummary(BAKE_GRAPH, view({ taskFiles: { total: 2, done: ['1-a.md', '2-b.md', '3-c.md'] } }), sumOpts()).files, { done: 2, total: 2 })

  const s = progressSummary(BAKE_GRAPH, view({ holder: 'sess-1234567890', mode: 'unattended', updatedAt: 42 }), sumOpts({ project: 'p1' }))
  assert.equal(s.id, 'a1b2c3')
  assert.equal(s.project, 'p1')
  assert.equal(s.holder, 'sess-1234567890')
  assert.equal(s.mode, 'unattended')
  assert.equal(s.updatedAt, 42)
})

const summary = (over: Partial<ProgressSummary>): ProgressSummary => ({
  id: 'a1b2c3', project: 'team-app', title: 'Fix login', stage: 'Implementation', progress: 'Direct · step 4 of 8', turn: null,
  files: null, holder: null, mode: 'interactive', updatedAt: 0, ...over,
})

test('A116 sortSummaries: stopped, then waiting, then the rest; most recent first inside each group', () => {
  const list = [
    summary({ id: 'rest-old', updatedAt: 1 }),
    summary({ id: 'wait-old', turn: 'waiting', updatedAt: 2 }),
    summary({ id: 'stop-old', turn: 'stopped', updatedAt: 3 }),
    summary({ id: 'rest-new', updatedAt: 9 }),
    summary({ id: 'wait-new', turn: 'waiting', updatedAt: 8 }),
    summary({ id: 'stop-new', turn: 'stopped', updatedAt: 7 }),
  ]
  const before = list.map((s) => s.id)
  assert.deepEqual(sortSummaries(list).map((s) => s.id), ['stop-new', 'stop-old', 'wait-new', 'wait-old', 'rest-new', 'rest-old'])
  // The input is left as it was.
  assert.deepEqual(list.map((s) => s.id), before)
})

test('A119 a picked task says who holds it and that it is view only', () => {
  const graph = BAKE_GRAPH
  const st = { ...emptyState('s', 'p', 0), stage: 'spec-review' as const, route: 'design-first', waiting: true }
  const ctx = { id: 'T1', title: 'x', holder: 'bbbb2222-session', mine: false, ended: null, archived: false, picked: true }
  const held = paneModel(graph, st, 'bake', ctx)
  assert.match(String(held.context), / · view only$/)
  assert.equal(held.card.heading, 'Your turn: Answer in the session that holds this task')
  assert.match(String(paneModel(graph, st, 'bake', { ...ctx, holder: null }).context), / · view only$/)
  // Without `picked`, another session's task says only who holds it.
  assert.match(String(paneModel(graph, st, 'bake', { ...ctx, picked: false }).context), / · held by another session$/)
})

// spec 2026-11-24-pane-workflow-docs A2, A12, A13, A17 (D1, D11, D12, D14): pane Files from workflowDocs.
const STATUS = '/h/home/demo/specs'
const TASK_DIR = '/h/home/demo/tasks/t1'
const docRoots = (over: Partial<DocRoots> = {}): DocRoots => ({ taskDir: TASK_DIR, specStatus: STATUS, repo: '/w/repo', ...over })
const record = (events: object[]) => foldRecord('t1', events.map((e, i) => ({ at: i + 1, ...e })) as TaskEvent[])
const folderLayout = effectiveLayout({ layout: { spec: 'docs/specs/{id}/spec.md' } }, STATUS)
const labels = (list: PaneResource[]) => list.map((r) => `${r.group} ${r.label}`)

test('A2: artifact lines without a spec id give Spec and Tasks; neither gives Task record and Delivery only', () => {
  const art = record([
    { type: 'artifact', kind: 'spec', path: 'plans/p1/design.md' },
    { type: 'artifact', kind: 'tasks', path: 'plans/p1/steps/' },
  ])
  assert.deepEqual(paneResources(art, folderLayout, docRoots()), [
    { label: 'Task record', kind: 'path', target: TASK_DIR, group: 'task', role: 'record', pathKind: 'dir' },
    { label: 'Spec', kind: 'path', target: '/w/repo/plans/p1/design.md', group: 'spec', role: 'spec', pathKind: 'file' },
    { label: 'Tasks', kind: 'path', target: '/w/repo/plans/p1/steps', group: 'spec', role: 'tasks', pathKind: 'dir' },
  ])
  const bare = record([{ type: 'created', mode: 'interactive' }, { type: 'pushed', branch: 'feat/x' }, { type: 'pr', url: 'https://github.com/o/r/pull/7' }])
  assert.deepEqual(paneResources(bare, folderLayout, docRoots()), [
    { label: 'Task record', kind: 'path', target: TASK_DIR, group: 'task', role: 'record', pathKind: 'dir' },
    { label: 'Branch feat/x', kind: 'copy', target: 'feat/x', group: 'delivery', role: 'branch' },
    { label: 'Pull request', kind: 'url', target: 'https://github.com/o/r/pull/7', group: 'delivery', role: 'pr' },
  ])
})

test('A2: with no repository the layout gives no place, so the Spec group has only the brief and breakdown', () => {
  const v = record([{ type: 'spec', spec_id: 's1' }])
  assert.deepEqual(labels(paneResources(v, folderLayout, docRoots({ repo: null }))), ['task Task record', 'spec Brief', 'spec Breakdown'])
})

test('D1: paneResources is workflowDocs, one resource per entry, in the same order', () => {
  const v = record([
    { type: 'spec', spec_id: 's1' },
    { type: 'task-files', total: 3, done: '1-a.md' },
    { type: 'pushed', branch: 'feat/x' },
  ])
  const layout = effectiveLayout({ layout: { spec: 'docs/specs/{id}/spec.md', named: { Roadmap: 'docs/ROADMAP.md' } } }, STATUS)
  const docs = workflowDocs(v, layout, docRoots())
  const res = paneResources(v, layout, docRoots())
  assert.deepEqual(res.map((r) => [r.group, r.role, r.label, r.target]), docs.map((d) => [d.group, d.role, d.label, d.path]))
  assert.equal(res.find((r) => r.role === 'task-file')?.done, true)
  assert.equal(res.find((r) => r.role === 'named')?.pathKind, 'file')
})

const fullRecord = () =>
  record([
    { type: 'spec', spec_id: 's1' },
    { type: 'task-files', total: 3, done: '1-a.md' },
    { type: 'task-files', total: 3, done: '2-b.md' },
    { type: 'pushed', branch: 'feat/x' },
    { type: 'pr', url: 'https://github.com/o/r/pull/42' },
  ])
const fullLayout = effectiveLayout({ layout: { spec: 'docs/specs/{id}/spec.md', named: { Roadmap: 'docs/ROADMAP.md' } } }, STATUS)

test('D6/D14: a file opens and reveals, a folder shows in Finder; the name press is the first action', () => {
  const v = fullRecord()
  const groups = filesModel(paneResources(v, fullLayout, docRoots()), { surface: 'desktop', taskFiles: v.taskFiles })
  // The model holds the resource; its label is the name the chip shows (a branch chip shortens it to "Branch").
  const item = (label: string) => groups.flatMap((g) => g.items).find((i) => i.resource.label === label)!
  assert.deepEqual(item('Spec').actions, ['open', 'reveal', 'copy'])
  assert.equal(item('Spec').primary, 'open')
  assert.deepEqual(item('Tasks').actions, ['finder', 'copy'])
  assert.equal(item('Task record').primary, 'finder')
  assert.deepEqual(item('Branch feat/x').actions, ['copy'])
  assert.deepEqual(item('Pull request').actions, ['link', 'copy'])
  assert.equal(item('Pull request').primary, 'link')
  const all: FileAction[] = ['open', 'reveal', 'finder', 'copy', 'link']
  // D128 D9: the word says what a press does.
  assert.deepEqual(all.map((a) => actionLabel(a)), ['Open', 'Show in Finder', 'Show in Finder', 'Copy path', 'Open in browser'])
  assert.deepEqual(all.map((a) => actionLabel(a, true)), ['[Open]', '[Show in Finder]', '[Show in Finder]', '[Copy path]', '[Open in browser]'])
  assert.equal(actionLabel('open', false, { kind: 'path', target: '/w/specs/s1/spec.html' }), 'Open in browser')
  assert.equal(actionLabel('open', true, { kind: 'path', target: '/w/specs/s1/spec.md' }), '[Open]')
  assert.equal(actionLabel('copy', false, { kind: 'copy', target: 'feat/x' }), 'Copy branch')
  assert.equal(actionLabel('copy', false, { kind: 'url', target: 'https://x/pull/1' }), 'Copy link')
})

test('I6: a phone has no open, reveal or Finder action; the name press copies', () => {
  const v = fullRecord()
  const groups = filesModel(paneResources(v, fullLayout, docRoots()), { surface: 'mobile', taskFiles: v.taskFiles })
  for (const i of groups.flatMap((g) => g.items)) {
    assert.ok(!i.actions.some((a) => a === 'open' || a === 'reveal' || a === 'finder'), i.resource.label)
    if (i.resource.kind !== 'url') assert.equal(i.primary, 'copy', i.resource.label)
  }
})

test('D14: stageDocRoles maps the stage to the documents it uses', () => {
  assert.deepEqual(stageDocRoles('spec'), ['spec'])
  assert.deepEqual(stageDocRoles('spec-review'), ['spec'])
  assert.deepEqual(stageDocRoles('slice'), ['tasks', 'task-file'])
  assert.deepEqual(stageDocRoles('implement'), ['tasks', 'task-file'])
  assert.deepEqual(stageDocRoles('review'), [])
  assert.deepEqual(stageDocRoles(null), [])
  const v = fullRecord()
  const items = filesModel(paneResources(v, fullLayout, docRoots()), { surface: 'desktop', stage: 'implement', taskFiles: v.taskFiles }).flatMap((g) => g.items)
  assert.deepEqual(items.filter((i) => i.current).map((i) => i.resource.label), ['Task files · 2 of 3', 'Tasks'])
})
