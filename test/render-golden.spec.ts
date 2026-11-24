// spec 2026-11-24-arch-restructure A7 (I9): what the pane and the floor draw stays the same, character for character,
// when lib/render.ts is split into a view model and drawing. Each case builds fixed input with today's APIs
// (lib/view/*, lib/draw/*, lib/record/*), draws it, and compares the text with test/fixtures/render-golden/expected/<case>.
//
// Terminal lines are written one per line as `<color> <B|-> <D|-> |<text>`: what the terminal shows (Ink reads
// colour, bold and dim by truthiness), not how the object is spelled. SVG is the exact string with a newline put
// between `><`, so a diff reads by element; the newlines are removed again before the comparison.
// Paths are fixed (/h, /w/repo), times are fixed numbers, and nothing reads the clock or the disk.
//
// To rewrite the expected files after a change the person chose (I9 exception): BAKE_GOLDEN_UPDATE=1 node --test test/render-golden.spec.ts

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { paneModel } from '../lib/view/pane.ts'
import type { PaneTaskContext } from '../lib/view/pane.ts'
import { filesModel, paneResources } from '../lib/view/files.ts'
import type { PaneResource } from '../lib/view/files.ts'
import { progressSummary } from '../lib/view/summary.ts'
import type { FloorItem, FloorModel, FloorTask } from '../lib/view/floor.ts'
import { renderFilesLines, renderFloorLines, renderLines, summaryLines } from '../lib/draw/term.ts'
import type { TermLine } from '../lib/draw/term.ts'
import { renderFloorSvg, renderSvg } from '../lib/draw/svg.ts'
import { resourceChip } from '../lib/draw/chip.ts'
import { BAKE_GRAPH } from '../lib/adapter.ts'
import { emptyState } from '../lib/types.ts'
import type { Graph, StageState } from '../lib/types.ts'
import { foldRecord } from '../lib/record/fold.ts'
import type { TaskEvent, TaskView } from '../lib/record/fold.ts'
import type { DocRoots } from '../lib/record/docs.ts'
import { effectiveLayout } from '../lib/speclayout.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const EXPECTED = path.join(ROOT, 'test', 'fixtures', 'render-golden', 'expected')
const UPDATE = process.env.BAKE_GOLDEN_UPDATE === '1'

function lines(ls: TermLine[]): string {
  return ls.map((l) => `${l.color || '-'} ${l.bold ? 'B' : '-'} ${l.dim ? 'D' : '-'} |${l.text}`).join('\n') + '\n'
}

function svg(s: string): string {
  return s.replaceAll('><', '>\n<') + '\n'
}

const cases = new Map<string, () => string>()
const add = (name: string, out: () => string) => {
  assert.ok(!cases.has(name), `duplicate case ${name}`)
  cases.set(name, out)
}

// ---- pane: one state per stage group, waiting, stopped, unknown stage, task lines ----

const PROJECT = 'demo'
const state = (over: Partial<StageState>): StageState => ({ ...emptyState('s1', PROJECT, 0), ...over })
const ctx = (over: Partial<PaneTaskContext> = {}): PaneTaskContext => ({
  id: 'T1',
  title: 'Fix login redirect',
  holder: 'aaaa1111-session-A',
  mine: true,
  ended: null,
  archived: false,
  ...over,
})

// A project graph with its own labels and no routes, as a skill adapter gives.
const SMALL: Graph = {
  routes: [],
  nodes: [
    { id: 'intake', label: 'Team intake' },
    { id: 'implement', label: 'Build' },
    { id: 'verify', label: 'Check' },
    { id: 'handoff', label: 'Ship' },
  ],
}

interface PaneCase {
  graph?: Graph
  skill?: string
  s: StageState
  c?: PaneTaskContext
  cols?: number
  width?: number
}

const PANES: Record<string, PaneCase> = {
  'idle': { s: state({}) },
  'idle-task': { s: state({}), c: ctx({ spec: 'Login redirect after SSO' }) },
  'intake': { s: state({ stage: 'intake' }) },
  'intake-waiting': { s: state({ stage: 'intake', waiting: true }) },
  'triage-route': { s: state({ stage: 'triage', route: 'direct', done: ['intake'] }) },
  'research-unannounced': { s: state({ stage: 'research', done: ['intake', 'triage'] }) },
  'interview-waiting': { s: state({ stage: 'interview', route: 'research-first', done: ['intake', 'triage', 'research'], waiting: true }) },
  'spec-review-waiting': {
    s: state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true }),
    c: ctx({ spec: 'Login redirect after SSO' }),
  },
  'slice-waiting': { s: state({ stage: 'slice', route: 'design-first', done: ['intake', 'triage', 'interview', 'spec', 'spec-review'], waiting: true }) },
  'plan-direct': { s: state({ stage: 'plan', route: 'direct', done: ['intake', 'triage'], actor: 'planner' }) },
  'implement-uncertain': { s: state({ stage: 'implement', route: 'direct', done: ['intake', 'triage', 'plan'], uncertain: true, actor: 'implementer' }) },
  'implement-rework': {
    s: state({
      stage: 'implement',
      route: 'direct',
      done: ['intake', 'triage', 'plan', 'implement', 'accept', 'verify'],
      rework: { kind: 'rework', from: 'review', round: 1, max: 3 },
      rounds: { 'review>implement': 1 },
    }),
    c: ctx(),
  },
  'spec-route-changed': {
    s: state({ stage: 'spec', route: 'design-first', done: ['intake', 'triage'], rework: { kind: 'route', from: 'implement', round: 1, route: 'direct' } }),
  },
  'verify': { s: state({ stage: 'verify', route: 'design-first', done: ['intake', 'triage', 'interview', 'spec', 'spec-review', 'slice', 'plan', 'implement', 'accept'] }) },
  'review': { s: state({ stage: 'review', route: 'direct', done: ['intake', 'triage', 'plan', 'implement', 'accept', 'verify'], actor: 'bake-reviewer' }) },
  'handoff-waiting': { s: state({ stage: 'handoff', route: 'direct', done: ['intake', 'triage', 'plan', 'implement', 'accept', 'verify', 'review'], waiting: true }), c: ctx() },
  'handoff-stopped': { s: state({ stage: 'handoff', route: 'direct', done: ['intake', 'triage', 'implement'], waiting: true, blocked: 'no bake-reviewer Ready record' }) },
  'handoff-stopped-task': {
    s: state({ stage: 'handoff', route: 'direct', done: ['intake', 'triage', 'implement'], waiting: true, blocked: 'no bake-reviewer Ready record' }),
    c: ctx(),
  },
  'other-session': {
    s: state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true }),
    c: ctx({ holder: 'bbbb2222-session-B', mine: false }),
  },
  'picked-held': {
    s: state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'] }),
    c: ctx({ holder: 'bbbb2222-session-B', mine: false, picked: true }),
  },
  'picked-free': {
    s: state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'], waiting: true }),
    c: ctx({ holder: null, mine: false, picked: true }),
  },
  'ended-pr': { s: state({ stage: 'handoff', route: 'direct', done: ['intake', 'triage', 'implement', 'verify', 'review'] }), c: ctx({ ended: 'pr' }) },
  'abandoned': { s: state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'] }), c: ctx({ ended: 'abandoned', holder: null }) },
  'archived': { s: state({ stage: 'verify', route: 'direct', done: ['intake', 'triage', 'implement'] }), c: ctx({ archived: true, title: null }) },
  'narrow-long': {
    s: state({ stage: 'spec-review', route: 'research-first', done: ['intake', 'triage', 'research', 'interview', 'spec'], waiting: true }),
    c: ctx({ title: 'Move the login redirect after single sign-on to the account settings page & keep <state>', spec: 'A very long spec title that never fits in a narrow pane at all' }),
    cols: 30,
    width: 260,
  },
  'project-graph': { graph: SMALL, skill: 'teamflow', s: state({ stage: 'verify', done: ['intake', 'implement'], uncertain: true }) },
  'project-graph-idle': { graph: SMALL, skill: 'teamflow', s: state({}) },
}

for (const [name, p] of Object.entries(PANES)) {
  const model = () => paneModel(p.graph ?? BAKE_GRAPH, p.s, p.skill ?? 'bake', p.c)
  add(`pane-${name}.lines.txt`, () => lines(renderLines(model(), p.cols)))
  add(`pane-${name}.svg`, () => svg(renderSvg(model(), p.width)))
}
// The default width (48 columns) next to a wide pane, for one busy state.
add('pane-spec-review-waiting.wide.lines.txt', () => lines(renderLines(paneModel(BAKE_GRAPH, PANES['spec-review-waiting'].s, 'bake', PANES['spec-review-waiting'].c), 80)))
add('pane-spec-review-waiting.wide.svg', () => svg(renderSvg(paneModel(BAKE_GRAPH, PANES['spec-review-waiting'].s, 'bake', PANES['spec-review-waiting'].c), 520)))

// ---- Files: groups present, missing, done, per surface ----

const STATUS = '/h/demo/specs'
const TASK_DIR = '/h/demo/tasks/T1'
const roots = (over: Partial<DocRoots> = {}): DocRoots => ({ taskDir: TASK_DIR, specStatus: STATUS, repo: '/w/repo', ...over })
const record = (events: object[]): TaskView => foldRecord('T1', events.map((e, i) => ({ at: 1_000 + i, ...e })) as TaskEvent[])
const LAYOUT = effectiveLayout({ layout: { spec: 'docs/specs/{id}/spec.md', named: { Roadmap: 'docs/ROADMAP.md' } } }, STATUS)
const FULL = record([
  { type: 'created', mode: 'interactive', title: 'Fix login redirect', project: PROJECT },
  { type: 'spec', spec_id: 's1' },
  { type: 'task-files', total: 3, done: '1-a.md' },
  { type: 'task-files', total: 3, done: '2-b.md' },
  { type: 'pushed', branch: 'feat/login' },
  { type: 'pr', url: 'https://github.com/o/r/pull/42' },
])
const fullDocs = () => paneResources(FULL, LAYOUT, roots({ taskFileNames: ['1-a.md', '2-b.md', '3-c.md'] }))
const MISSING = { '/w/repo/docs/specs/s1/spec.md': false, '/h/demo/specs/s1/brief.md': false, '/w/repo/docs/ROADMAP.md': true }

for (const surface of ['terminal', 'desktop', 'vscode', 'mobile']) {
  for (const stage of ['implement', 'spec', 'verify']) {
    add(`files-full-${surface}-${stage}.lines.txt`, () => lines(renderFilesLines(filesModel(fullDocs(), { surface, stage, taskFiles: FULL.taskFiles }))))
  }
  add(`files-missing-${surface}.lines.txt`, () => lines(renderFilesLines(filesModel(fullDocs(), { surface, stage: 'spec-review', exists: MISSING, taskFiles: FULL.taskFiles }))))
}
// Artifact lines without a spec id, no task files, no delivery.
const ART = record([
  { type: 'artifact', kind: 'spec', path: 'plans/p1/design.md' },
  { type: 'artifact', kind: 'tasks', path: 'plans/p1/steps/' },
])
add('files-artifact-terminal.lines.txt', () => lines(renderFilesLines(filesModel(paneResources(ART, LAYOUT, roots()), { surface: 'terminal', stage: 'slice' }))))
// No repository: the Spec group has only the brief and breakdown.
const NOREPO = record([{ type: 'spec', spec_id: 's1' }, { type: 'task-files', total: 2 }])
add('files-norepo-desktop.lines.txt', () => lines(renderFilesLines(filesModel(paneResources(NOREPO, LAYOUT, roots({ repo: null })), { surface: 'desktop', taskFiles: NOREPO.taskFiles }))))
add('files-empty.lines.txt', () => lines(renderFilesLines(filesModel([], { surface: 'terminal' }))))

// ---- resource chips ----

const CHIPS: Pick<PaneResource, 'label' | 'kind' | 'target' | 'pathKind' | 'role'>[] = [
  { label: 'Branch feat/login', kind: 'copy', target: 'feat/login', role: 'branch' },
  { label: 'Pull request', kind: 'url', target: 'https://github.com/o/r/pull/42', role: 'pr' },
  { label: 'Pull request', kind: 'url', target: 'https://github.com/o/r/pull/42/', role: 'pr' },
  { label: 'Issue', kind: 'url', target: 'https://example.com/board', role: 'named' },
  { label: 'Task record', kind: 'path', target: TASK_DIR, pathKind: 'dir', role: 'record' },
  { label: 'Tasks', kind: 'path', target: '/w/repo/docs/specs/s1/tasks', pathKind: 'dir', role: 'tasks' },
  { label: 'Spec', kind: 'path', target: '/w/repo/docs/specs/s1/spec.md', pathKind: 'file', role: 'spec' },
  { label: 'Readme', kind: 'path', target: '/w/repo/README.MD', pathKind: 'file', role: 'named' },
  { label: '1-a.md', kind: 'path', target: '/w/repo/docs/specs/s1/tasks/1-a.md', pathKind: 'file', role: 'task-file' },
  { label: 'Config', kind: 'path', target: '/w/repo/config.json', pathKind: 'file', role: 'named' },
  { label: 'Root', kind: 'path', target: '/', pathKind: 'dir', role: 'named' },
]
add('chips.txt', () => CHIPS.map((r) => { const c = resourceChip(r); return `${c.badge} | ${c.tone} | ${c.title} | ${c.meta}` }).join('\n') + '\n')

// ---- progress summaries and the floor ----

const view = (id: string, events: object[]): TaskView => foldRecord(id, events.map((e, i) => ({ at: 2_000 + i, ...e })) as TaskEvent[])
const stageLine = (session: string, stage: string, extra: Record<string, unknown> = {}) => ({
  type: 'stage',
  session_id: session,
  stage,
  route: 'design-first',
  done: ['intake', 'triage', 'spec'],
  waiting: false,
  uncertain: false,
  actor: null,
  ...extra,
})

interface SummaryCase {
  project: string
  graph: Graph
  v: TaskView
  specTitle: string | null
  fallbackTitle: string | null
  status: string
}

const SUMMARIES: Record<string, SummaryCase> = {
  'running-files': {
    project: 'demo',
    graph: BAKE_GRAPH,
    v: view('T1', [
      { type: 'created', mode: 'interactive', title: 'Fix login', project: 'demo' },
      { type: 'bound', session_id: 'bbbb2222-session-B' },
      stageLine('bbbb2222-session-B', 'implement'),
      { type: 'task-files', total: 4, done: '1-a.md' },
    ]),
    specTitle: null,
    fallbackTitle: null,
    status: 'running',
  },
  'waiting-spec': {
    project: 'demo',
    graph: BAKE_GRAPH,
    v: view('T2', [
      { type: 'created', mode: 'interactive', title: 'Ask work', project: 'demo' },
      { type: 'bound', session_id: 'aaaa1111-session-A' },
      { type: 'spec', spec_id: 'S-demo' },
      stageLine('aaaa1111-session-A', 'spec-review', { waiting: true }),
    ]),
    specTitle: 'Demo spec title',
    fallbackTitle: null,
    status: 'waiting',
  },
  'stopped-uncertain': {
    project: 'other',
    graph: SMALL,
    v: view('T5', [
      { type: 'created', mode: 'interactive', title: 'Stop work', project: 'other' },
      stageLine('dddd4444', 'implement', { route: null, done: ['intake'], waiting: true, uncertain: true, blocked: 'Review stopped' }),
    ]),
    specTitle: null,
    fallbackTitle: null,
    status: 'running',
  },
  'not-started-spec-id': {
    project: 'other',
    graph: SMALL,
    v: view('T7', [{ type: 'spec', spec_id: 'S-gone' }]),
    specTitle: null,
    fallbackTitle: null,
    status: 'queued',
  },
  'unattended-request': {
    project: 'other',
    graph: SMALL,
    v: view('T8', [{ type: 'started', session_id: 'ffff6666-run' }]),
    specTitle: null,
    fallbackTitle: 'Bump the parser & <keep> the tests',
    status: 'running',
  },
}

const summaryOf = (c: SummaryCase) => progressSummary(c.graph, c.v, { project: c.project, skill: 'bake', specTitle: c.specTitle, fallbackTitle: c.fallbackTitle })

for (const [name, c] of Object.entries(SUMMARIES)) {
  add(`summary-${name}.lines.txt`, () => lines([...summaryLines(summaryOf(c), { project: true }), ...summaryLines(summaryOf(c), { project: false })]))
}

function floorTask(c: SummaryCase): FloorTask {
  const summary = summaryOf(c)
  return {
    id: c.v.id,
    project: c.project,
    title: summary.title,
    status: c.status,
    stage: c.v.state?.stage ?? null,
    holder: c.v.holder ? c.v.holder.slice(0, 8) : null,
    mode: c.v.mode,
    waiting: summary.turn !== null,
    summary,
  }
}

const ITEMS: FloorItem[] = [
  { id: 'q-1', project: 'demo', kind: 'question', blocking: false, title: 'Which cache key?' },
  { id: 'b-1', project: 'other', kind: 'blocked', blocking: true, title: 'Review stopped <needs you>' },
  { id: 'p-1', project: 'demo', kind: 'proposal', blocking: false, title: 'Add a rule & a check' },
  { id: 'b-2', project: 'demo', kind: 'needs_interactive', blocking: true, title: 'Run in a session' },
]
const FLOOR: FloorModel = { tasks: Object.values(SUMMARIES).map(floorTask), items: ITEMS }
const EMPTY: FloorModel = { tasks: [], items: [] }

add('floor-full.lines.txt', () => lines(renderFloorLines(FLOOR)))
add('floor-full.svg', () => svg(renderFloorSvg(FLOOR)))
add('floor-full.wide.svg', () => svg(renderFloorSvg(FLOOR, 640)))
add('floor-empty.lines.txt', () => lines(renderFloorLines(EMPTY)))
add('floor-empty.svg', () => svg(renderFloorSvg(EMPTY)))
add('floor-inbox-only.lines.txt', () => lines(renderFloorLines({ tasks: [], items: ITEMS })))

// ---- comparison ----

for (const [name, out] of cases) {
  test(`render golden: ${name}`, () => {
    const file = path.join(EXPECTED, name)
    const actual = out()
    assert.doesNotMatch(actual, /\/Users\/|\/home\//, 'no machine path in a golden')
    if (UPDATE) {
      fs.mkdirSync(EXPECTED, { recursive: true })
      fs.writeFileSync(file, actual)
      return
    }
    assert.ok(fs.existsSync(file), `missing ${path.relative(ROOT, file)}; run with BAKE_GOLDEN_UPDATE=1`)
    const expected = fs.readFileSync(file, 'utf8')
    // SVG files hold the exact string with newlines added between elements.
    const exact = name.endsWith('.svg') ? (s: string) => s.replaceAll('>\n<', '><') : (s: string) => s
    assert.equal(exact(actual), exact(expected))
  })
}

test('render golden: every expected file has a case', () => {
  const files = fs.readdirSync(EXPECTED).sort()
  if (UPDATE) {
    for (const f of files) if (!cases.has(f)) fs.rmSync(path.join(EXPECTED, f))
    return
  }
  assert.deepEqual(files, [...cases.keys()].sort())
})
