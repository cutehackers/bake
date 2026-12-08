// Drawing (spec 2026-11-24-arch-restructure D10, A7): terminal lines, SVG, floor lines and chips that lib/draw makes
// from the screen models. Tests of the models alone live in test/view.spec.ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paneModel } from '../lib/view/pane.ts'
import type { PaneTaskContext } from '../lib/view/pane.ts'
import { filesModel, paneResources } from '../lib/view/files.ts'
import type { FileItem } from '../lib/view/files.ts'
import type { ProgressSummary } from '../lib/view/summary.ts'
import { renderFilesLines, renderFloorLines, renderLines, summaryLines } from '../lib/draw/term.ts'
import { measure, renderFloorSvg, renderSvg } from '../lib/draw/svg.ts'
import { resourceChip } from '../lib/draw/chip.ts'
import { BAKE_GRAPH } from '../lib/adapter.ts'
import { emptyState } from '../lib/types.ts'
import type { StageState } from '../lib/types.ts'
import { foldRecord } from '../lib/record/fold.ts'
import type { TaskEvent } from '../lib/record/fold.ts'
import type { DocRoots } from '../lib/record/docs.ts'
import { effectiveLayout } from '../lib/speclayout.ts'

// The words an svg shows, its text elements joined by spaces (a wrapped line reads as one).
const svgWords = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((x) => x[1]).join(' ')

const state = (over: Partial<StageState>): StageState => ({ ...emptyState('s', 'team-app', 0), ...over })
const text = (s: StageState, skill = 'team-flow') => renderLines(paneModel(BAKE_GRAPH, s, skill), 80).map((l) => l.text).join('\n')

test('D128: a waiting spec review: the one thing under the title, why, what comes after, phases without name lines', () => {
  const s = state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true })
  const t = text(s)
  assert.match(t, /^Bake · team-app · team-flow\n\n⏸ Your turn: Approve the spec in the chat$/m)
  assert.match(t, /^ {2}The tasks are written from the approved spec\.$/m)
  assert.match(t, /^ {2}Then: Task breakdown · you approve it$/m)
  assert.match(t, /^step 5 of 12 · Design first$/m)
  // Finished and later phases are one line each; only the current phase lists its steps.
  assert.match(t, /^ {2}✓ Understand\n {2}● Design\n/m)
  assert.match(t, /^ {4}○ Interview +skipped$/m)
  assert.match(t, /^ {4}✓ Spec$/m)
  assert.match(t, /^ {4}⏸ Spec review +you$/m)
  assert.match(t, /^ {4}○ Task breakdown +you$/m)
  assert.match(t, /^ {2}○ Build +you\n {2}○ Check\n {2}○ Deliver +you$/m)
  assert.doesNotMatch(t, /Intake, Triage|Plan, Implementation/)
  assert.match(t, /^ {2}Skipped for this change: Research$/m)
})

test('D128: while an agent works the card says who does what, without colour; the step marks keep theirs', () => {
  const s = state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'], actor: 'implementer' })
  const lines = renderLines(paneModel(BAKE_GRAPH, s, 'bake'), 80)
  const t = lines.map((l) => l.text).join('\n')
  const head = lines.find((l) => l.text.startsWith('● '))!
  assert.equal(head.text, '● Implementer is writing code, tests first')
  assert.equal(head.color, undefined)
  assert.equal(head.bold, true)
  assert.match(t, /^step 4 of 8 · Direct$/m)
  assert.match(t, /^ {4}○ Plan +skipped$/m)
  assert.match(t, /Skipped for this change: Design$/m)
  assert.match(t, /^ {2}Then: Acceptance$/m)
  assert.match(text(state({ stage: 'triage', route: 'direct', done: ['intake'] })), /Then: Plan · you may be asked$/m)
  assert.match(text(state({ stage: 'implement', route: 'direct', actor: 'bake:bake-implementer' })), /^● Implementer is/m)
  assert.match(text(state({ stage: 'implement', route: 'direct' })), /^● Bake is writing code/m)
  const cur = lines.find((l) => /^ {4}● Implementation/.test(l.text))!
  assert.equal(cur.color, 'blue')
  assert.equal(cur.bold, true)
})

test('D128: an estimated stage carries ? in the steps, and a question outside a gate asks for the chat', () => {
  assert.match(text(state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'], uncertain: true })), /● Implementation \?/)
  const t = text(state({ stage: 'intake', waiting: true }))
  assert.match(t, /^⏸ Your turn: Answer the question in the chat$/m)
})

test('D128: before a route is chosen: only shared stages, the choices under triage, no step total', () => {
  const t = text(state({ stage: 'triage', done: ['intake'] }))
  assert.match(t, /^● Bake is choosing how to make this change$/m)
  assert.match(t, /^step 2$/m)
  assert.doesNotMatch(t, /Then:/, 'the next stage depends on the route')
  assert.match(t, /Can go: Direct, Try first, Design first or Research first/)
  assert.doesNotMatch(t, /Spec review|Interview|○ Research/)
  assert.match(t, /^ {4}● Triage$/m)
  assert.doesNotMatch(t, /Skipped for this change/)
})

test('a stage reached without a route announcement is still drawn', () => {
  const t = text(state({ stage: 'spec', done: ['intake', 'triage'] }))
  assert.match(t, /● Spec/)
})

test('D128: not started says how to start, once', () => {
  const t = text(state({}), 'team-flow')
  assert.equal(t.split('/team-flow').length - 1, 1, 'said once')
  assert.match(t, /^○ Start with \/team-flow <task>$/m)
})

test('handoff before the pull request opens: the agent opens it, the merge is marked as yours', () => {
  const t = text(state({ stage: 'handoff', route: 'direct', done: ['intake', 'triage', 'implement', 'accept', 'verify', 'review'] }))
  assert.match(t, /^● Bake is opening the pull request$/m)
  assert.match(t, /● Handoff +you$/m)
})

test('svg: same words, escaped labels, a card and one marker per step', () => {
  const s = state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true })
  const svg = renderSvg(paneModel(BAKE_GRAPH, s, 'team-flow'), 360)
  assert.match(svg, /^<svg /)
  // The card heading may wrap over two text lines; the marker icon replaces the ⏸ glyph.
  assert.match(svgWords(svg), /Your turn: Approve the spec in the chat/)
  assert.doesNotMatch(svg, /⏸/)
  assert.match(svg, /step 5 of 12 · Design first/)
  assert.match(svg, /Skipped for this change: Research/)
  assert.equal((svg.match(/data-phase=/g) ?? []).length, 5)
  assert.equal((svg.match(/data-step=/g) ?? []).length, 4)
  assert.doesNotMatch(svg, /Plan, Implementation, Acceptance/)
  assert.doesNotMatch(svg, />Research</)
  const odd = renderSvg(paneModel({ ...BAKE_GRAPH, nodes: [{ id: 'intake', label: '<x&y>' }] }, state({ stage: 'intake' }), 'team-flow'))
  assert.match(odd, /&lt;x&amp;y&gt;/)
  // Narrow panes wrap the card lines instead of cutting them.
  const narrow = renderSvg(paneModel(BAKE_GRAPH, s, 'team-flow'), 260)
  assert.match(svgWords(narrow), /Your turn: Approve the spec in the chat/)
  const tri = renderSvg(paneModel(BAKE_GRAPH, state({ stage: 'triage', done: ['intake'] }), 'bake'), 260)
  assert.match(svgWords(tri), /Can go: Direct, Try first, Design first or Research first/)
  assert.ok(((tri.match(/>[^<]*Can go:[^<]*</g) ?? [])[0] ?? '').length < 40, 'the routes line wraps')
})

// D45 §3.9, D128 D4: what the own-session pane adds when the session points at a task record.
const taskCtx = (over: Partial<PaneTaskContext> = {}): PaneTaskContext => ({ id: 't-1', title: 'Fix login', holder: 'sess-A', mine: true, ended: null, archived: false, ...over })
const taskText = (s: StageState, ctx?: PaneTaskContext) => renderLines(paneModel(BAKE_GRAPH, s, 'bake', ctx), 80).map((l) => l.text)

test('D128 D4: a bound task is the first part of the context line, under the card', () => {
  const s = state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'] })
  const m = paneModel(BAKE_GRAPH, s, 'bake', taskCtx())
  assert.equal(m.context, 'Fix login · step 4 of 8 · Direct')
  const t = taskText(s, taskCtx())
  assert.equal(t[0], 'Bake · team-app · bake')
  assert.equal(t[2], '● Bake is writing code, tests first')
  assert.ok(t.indexOf('Fix login · step 4 of 8 · Direct') > 2, t.join('\n'))
  assert.doesNotMatch(t.join('\n'), /Task:|session/)
})

test('D128 D4: handed over: held by another session, no session id; a waiting card says where to answer', () => {
  const ctx = taskCtx({ holder: 'abcdef0123456789', mine: false })
  const s = state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'] })
  const t = taskText(s, ctx).join('\n')
  assert.match(t, /^Fix login · step 4 of 8 · held by another session$/m)
  assert.doesNotMatch(t, /abcdef01/)
  const w = taskText(state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true }), ctx).join('\n')
  assert.match(w, /^⏸ Your turn: Answer in the session that holds this task$/m)
  // The person's turn in the holding session reads as before.
  assert.match(taskText(state({ stage: 'spec-review', route: 'design-first', waiting: true }), taskCtx()).join('\n'), /Approve the spec in the chat/)
})

test('D128 D4: without a task the context line has only the step and the route', () => {
  const s = state({ stage: 'implement', route: 'direct' })
  const m = paneModel(BAKE_GRAPH, s, 'bake')
  assert.equal(m.context, 'step 4 of 8 · Direct')
  assert.equal(paneModel(BAKE_GRAPH, state({}), 'bake').context, null)
})

test('D128 D4: the svg draws the context line, escaped', () => {
  const s = state({ stage: 'implement', route: 'direct' })
  const svg = renderSvg(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ title: 'Fix <login>', holder: 'abcdef0123', mine: false })), 520)
  assert.match(svg, />Fix &lt;login&gt; · step 4 of 8 · held by another session</)
})

// A floor row is the task's progress summary (spec 2026-11-11-multi-spec-progress §4.4).
function floorTask(id: string, title: string, status: string, stage: string, holder: string | null, mode: 'interactive' | 'unattended', turn: 'waiting' | 'stopped' | null, updatedAt: number) {
  const summary = { id, project: 'p', title, stage, progress: 'Design first · step 3 of 12', turn, files: null, holder, mode, updatedAt }
  return { id, project: 'p', title, status, stage, holder, mode, waiting: turn !== null, summary }
}

test('D45 floor: interactive tasks show the holding session and waiting, unattended ones say so', () => {
  const f = {
    tasks: [
      floorTask('t1', 'fix', 'manual', 'Implementation', 'abcdef01', 'interactive', null, 3),
      floorTask('t2', 'ask', 'manual', 'Spec review', '12345678', 'interactive', 'waiting', 1),
      floorTask('t3', 'bot', 'running', 'Verification', null, 'unattended', null, 2),
    ],
    items: [],
  }
  const lines = renderFloorLines(f)
  const txt = lines.map((l) => l.text).join('\n')
  assert.match(txt, /^ {2}● Implementation · fix$/m)
  assert.match(txt, /^ {4}.*p\/t1 · session abcdef01 · manual$/m)
  assert.match(txt, /^ {2}⏸ Your turn: Spec review · ask$/m)
  assert.match(txt, /^ {4}.*p\/t3 · running · unattended$/m)
  assert.equal(lines.find((l) => l.text.includes('Your turn'))?.color, 'yellow')
  // The waiting task comes first; the others by the latest line.
  assert.ok(txt.indexOf('ask') < txt.indexOf('fix') && txt.indexOf('fix') < txt.indexOf('bot'))
  assert.match(renderFloorSvg(f), /session abcdef01/)
})

test('floor lists tasks and blocking items first', () => {
  const f = {
    tasks: [floorTask('t1', 'fix', 'waiting', 'Spec review', null, 'unattended', 'waiting', 1)],
    items: [
      { id: 'i2', project: 'p', kind: 'pr', blocking: false, title: 'PR ready' },
      { id: 'i1', project: 'p', kind: 'gate', blocking: true, title: 'Approve spec?' },
    ],
  }
  const lines = renderFloorLines(f)
  const txt = lines.map((l) => l.text).join('\n')
  assert.match(txt, /⏸ Your turn: Spec review · fix/)
  assert.match(txt, /p\/t1 · waiting · unattended/)
  assert.match(txt, /1 blocking, 1 other/)
  assert.ok(txt.indexOf('Approve spec?') < txt.indexOf('PR ready'))
  assert.match(renderFloorSvg(f), /Approve spec\?/)
})

// Independent review of e42e6fd (발견1–14).
const lineSet = (s: StageState, cols = 48, skill = 'bake') => renderLines(paneModel(BAKE_GRAPH, s, skill), cols)

test('발견1: terminal lines wrap to the pane width with a hanging indent; the action text is never cut', () => {
  const lines = lineSet(state({ stage: 'plan', route: 'direct', done: ['intake', 'triage'], waiting: true }), 40)
  assert.ok(lines.every((l) => [...l.text].length <= 40), lines.map((l) => l.text).join('\n'))
  const t = lines.map((l) => l.text).join('\n')
  assert.match(t, /^⏸ Your turn: Check the plan in the chat$/m)
  // A heading too long for the width wraps with a hanging indent instead of being cut.
  const g = { ...BAKE_GRAPH, nodes: BAKE_GRAPH.nodes.map((n) => (n.id === 'handoff' ? { ...n, label: 'Handoff to the release owner' } : n)) }
  const long = renderLines(paneModel(g, state({ stage: 'handoff', route: 'direct', waiting: true, blocked: 'push failed' }), 'bake'), 30).map((l) => l.text)
  assert.deepEqual(long.slice(2, 5), ['⏸ Your turn: Handoff to the', '  release owner stopped', '  push failed.'], long.join('\n'))
})

test('발견2: text that carries state uses the theme colour; colour only marks shapes', () => {
  const svg = renderSvg(paneModel(BAKE_GRAPH, state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true }), 'bake'), 360)
  for (const m of svg.matchAll(/<text [^>]*fill="([^"]+)"/g)) assert.equal(m[1], 'currentColor', m[0])
})

test('발견3: a gate stage that is not waiting does not say it waits for the person', () => {
  const t = text(state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'] }))
  assert.doesNotMatch(t, /Your turn/)
  assert.match(t, /^● Bake is going through the spec and its open decisions$/m)
})

test('발견4: a stage that ran or runs now is drawn with its mark even off the chosen route', () => {
  const t = text(state({ stage: 'research', route: 'direct', done: ['intake', 'triage'] }))
  assert.match(t, /^  ● Design$/m)
  assert.match(t, /^ {4}● Research$/m)
  const u = text(state({ stage: 'spec', route: 'design-first', done: ['intake', 'triage', 'research'] }))
  assert.match(u, /^ {4}✓ Research$/m)
})

test('발见5: after the pull request opens, handoff is the person\'s turn: review and merge', () => {
  const t = text(state({ stage: 'handoff', route: 'direct', done: ['intake', 'triage', 'implement', 'accept', 'verify', 'review'], waiting: true }))
  assert.match(t, /^⏸ Your turn: Review and merge the pull request$/m)
  assert.match(t, /^ {2}The checks and the review passed\.$/m)
})

test('발견6: a stage missing from the adapter graph is still the current stage', () => {
  const g = { ...BAKE_GRAPH, nodes: BAKE_GRAPH.nodes.filter((n) => n.id !== 'review') }
  const t = renderLines(paneModel(g, state({ stage: 'review', route: 'direct', done: ['intake', 'triage'] }), 'bake')).map((l) => l.text).join('\n')
  assert.match(t, /^● Bake is reviewing the change$/m)
  assert.doesNotMatch(t, /Not started|step 0/)
})

test('발견7: going back to an earlier stage shows the later ones as to do again', () => {
  const t = text(state({ stage: 'implement', route: 'direct', done: ['intake', 'triage', 'plan', 'implement', 'accept', 'verify', 'review'] }))
  assert.match(t, /^ {4}○ Acceptance$/m)
  assert.match(t, /^  ○ Check$/m)
  assert.match(t, /Then: Acceptance$/m)
})

test('발견8: long names and labels are shortened to fit, never drawn past the edge', () => {
  const g = { ...BAKE_GRAPH, nodes: BAKE_GRAPH.nodes.map((n) => (n.id === 'slice' ? { ...n, label: 'Task breakdown and approval by owner' } : n)) }
  const s = { ...state({ stage: 'slice', route: 'design-first', done: ['intake', 'triage', 'spec', 'spec-review'], waiting: true }), project: 'payments-platform-backend' }
  const svg = renderSvg(paneModel(g, s, 'bake'), 260)
  for (const m of svg.matchAll(/<text x="([\d.]+)"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)<\/text>/g)) {
    const [x, size, body] = [Number(m[1]), Number(m[2]), m[3].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')]
    if (/text-anchor="(end|middle)"/.test(m[0])) continue
    // The renderer's own glyph widths, with 5% for bold.
    assert.ok(x + measure(body, size) * 1.05 <= 260, `${body} at x=${x} runs past 260`)
  }
  assert.match(svg, /…/)
  // Hangul takes a full em, so a Korean line wraps about twice as soon as an English one of the same length.
  assert.equal(measure('사람 할 일', 10), 10 * 4 + 3 * 2)
  assert.ok(measure('abcdefghij', 10) < 60)
  const ko = paneModel(BAKE_GRAPH, state({ stage: 'spec-review', route: 'design-first', waiting: true }), 'bake', undefined, null, {
    path: '/w/s/spec.html', html: true, criteria: { proven: 0, total: 1 }, problems: 0,
    open: [{ id: 'O1', title: '사람 할 일이 여럿이면 어떤 순서로 1순위를 고를까', recommended: '채팅 질문(gate), spec 결정, inbox 순.' }],
  })
  for (const m of renderSvg(ko, 300).matchAll(/<text x="([\d.]+)"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)<\/text>/g)) {
    if (/text-anchor="(end|middle)"/.test(m[0])) continue
    assert.ok(Number(m[1]) + measure(m[3], Number(m[2])) * 1.05 <= 300, `${m[3]} runs past 300`)
  }
})

test('발견9–14: route not announced, triage after the route, you on finished steps, a gap before the right column, graph order, idle colour', () => {
  assert.match(text(state({ stage: 'plan', done: ['intake', 'triage'], waiting: true })), /^step 3$/m)
  assert.match(text(state({ stage: 'triage', route: 'direct', done: ['intake'] })), /^● Bake is going the Direct way$/m)
  assert.match(text(state({ stage: 'implement', route: 'direct', done: ['intake', 'triage', 'plan'] })), /^ {4}✓ Plan$/m)
  const g = { ...BAKE_GRAPH, nodes: BAKE_GRAPH.nodes.map((n) => (n.id === 'slice' ? { ...n, label: 'Task breakdown approval here' } : n)) }
  const long = renderLines(paneModel(g, state({ stage: 'spec', route: 'design-first', done: ['intake', 'triage'] }), 'bake'), 80).map((l) => l.text)
  assert.ok(long.some((l) => /Task breakdown approval here {2,}you$/.test(l)), long.join('\n'))
  const odd = { ...BAKE_GRAPH, nodes: ['intake', 'triage', 'implement', 'verify', 'accept', 'handoff'].map((id) => BAKE_GRAPH.nodes.find((n) => n.id === id)!) }
  const o = renderLines(paneModel(odd, state({ stage: 'accept', route: 'direct', done: ['intake', 'triage', 'implement', 'verify'] }), 'bake')).map((l) => l.text).join('\n')
  // Phases follow the graph: a graph that checks between two build stages shows Build, Check, Build.
  assert.ok(o.indexOf('Build') < o.indexOf('Check') && o.indexOf('Check') < o.lastIndexOf('Build'), o)
  const idle = renderLines(paneModel(BAKE_GRAPH, state({}), 'bake'))
  assert.equal(idle.find((l) => l.text.includes('Understand'))!.color, undefined)
})

test('A-4 resourceChip: the kind picks the badge; the meta is a file or folder name, never a path', () => {
  const chip = (label: string, kind: 'path' | 'copy' | 'url', target: string, pathKind?: 'file' | 'dir', role = 'x') =>
    resourceChip({ label, kind, target, role, ...(pathKind ? { pathKind } : {}) })
  assert.deepEqual(chip('Spec', 'path', '/h/p/specs/s1/spec.md', 'file'), { badge: 'MD', tone: 'magenta', title: 'Spec', meta: 'spec.md' })
  assert.deepEqual(chip('Brief', 'path', '/h/p/specs/s1/brief.md', 'file'), { badge: 'MD', tone: 'magenta', title: 'Brief', meta: 'brief.md' })
  assert.deepEqual(chip('Tasks', 'path', '/h/p/specs/s1/tasks', 'dir'), { badge: 'DIR', tone: 'yellow', title: 'Tasks', meta: '' })
  assert.deepEqual(chip('Task record', 'path', '/h/tasks/t-1', 'dir'), { badge: 'DIR', tone: 'yellow', title: 'Task record', meta: 't-1' })
  // The kind decides, not the label: a folder called "Spec" is a DIR.
  assert.equal(chip('Spec', 'path', '/r/plans/p1', 'dir').badge, 'DIR')
  // A task file's own name is its title, so the meta says which folder it is in.
  // D14: a task file's name is its title; a meta that only repeats the title is left out.
  assert.deepEqual(chip('1-a.md', 'path', '/r/specs/s1/tasks/1-a.md', 'file', 'task-file'), { badge: 'MD', tone: 'magenta', title: '1-a.md', meta: '' })
  assert.deepEqual(chip('Tasks', 'path', '/r/specs/s1/tasks', 'dir', 'tasks'), { badge: 'DIR', tone: 'yellow', title: 'Tasks', meta: '' })
  assert.deepEqual(chip('Branch feat/x', 'copy', 'feat/x'), { badge: 'GIT', tone: 'green', title: 'Branch', meta: 'feat/x' })
  assert.deepEqual(chip('Pull request', 'url', 'https://github.com/o/r/pull/42'), { badge: 'PR', tone: 'blue', title: 'Pull request', meta: '#42' })
  assert.deepEqual(chip('Pull request', 'url', 'https://example.com/review'), { badge: 'PR', tone: 'blue', title: 'Pull request', meta: 'link' })
  assert.deepEqual(chip('Notes', 'path', '/h/p/notes/today.txt', 'file'), { badge: 'FILE', tone: 'cyan', title: 'Notes', meta: 'today.txt' })
})

test('D128 D4: the spec title is not a line of its own; the context line keeps one line, cut with …', () => {
  const s = state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'] })
  const t = taskText(s, taskCtx({ spec: 'pane 복사 알림' }))
  assert.doesNotMatch(t.join('\n'), /Spec:|pane 복사 알림/)
  // No title: the spec title names the task.
  assert.match(taskText(s, taskCtx({ title: null, spec: 'pane 복사 알림' })).join('\n'), /^pane 복사 알림 · step 4 of 8 · Direct$/m)
  const long = 'a very long task title that goes on and on well past the width of a narrow pane'
  const narrow = renderLines(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ title: long })), 40).map((l) => l.text)
  const ctxLine = narrow.find((l) => l.startsWith('a very long'))!
  assert.ok(ctxLine.endsWith('…'), ctxLine)
  assert.equal([...ctxLine].length, 40)
})

const summary = (over: Partial<ProgressSummary>): ProgressSummary => ({
  id: 'a1b2c3', project: 'team-app', title: 'Fix login', stage: 'Implementation', progress: 'Direct · step 4 of 8', turn: null,
  files: null, holder: null, mode: 'interactive', updatedAt: 0, ...over,
})

test('A116 summaryLines: Your turn only on my-turn rows, symbols with colour, the second line drops missing parts', () => {
  const stop = summaryLines(summary({ stage: 'Review', turn: 'stopped' }), { project: true })
  assert.equal(stop.length, 2)
  assert.equal(stop[0].text, '⏸ Your turn: Review stopped · Fix login')
  assert.equal(stop[0].bold, true)
  assert.equal(stop[0].color, 'yellow')
  const wait = summaryLines(summary({ stage: 'Spec review', turn: 'waiting' }), { project: true })
  assert.equal(wait[0].text, '⏸ Your turn: Spec review · Fix login')
  assert.equal(wait[0].color, 'yellow')
  const now = summaryLines(summary({}), { project: true })
  assert.equal(now[0].text, '● Implementation · Fix login')
  assert.equal(now[0].bold, true)
  assert.doesNotMatch(now[0].text, /Your turn/)
  assert.doesNotMatch(now[1].text, /Your turn/)
  const idle = summaryLines(summary({ stage: null, progress: '' }), { project: true })
  assert.equal(idle[0].text, '○ Not started · Fix login')
  assert.doesNotMatch(idle[0].text, /Your turn/)

  // Second line: progress · tasks · project/id · session, dim.
  const full = summaryLines(summary({ files: { done: 2, total: 5 }, holder: 'abcdef1234567890' }), { project: true })
  assert.equal(full[1].text, 'Direct · step 4 of 8 · tasks 2 of 5 · team-app/a1b2c3 · session abcdef12')
  assert.equal(full[1].dim, true)
  // No task-files: no tasks part. No holder: no session part.
  assert.equal(now[1].text, 'Direct · step 4 of 8 · team-app/a1b2c3')
  assert.doesNotMatch(now[1].text, /tasks/)
  // The pick list leaves the project out.
  assert.equal(summaryLines(summary({ files: { done: 0, total: 3 } }), { project: false })[1].text, 'Direct · step 4 of 8 · tasks 0 of 3 · a1b2c3')
  assert.equal(idle[1].text, 'team-app/a1b2c3')
})

// spec 2026-11-24-pane-workflow-docs A2, A12, A13, A17 (D1, D11, D12, D14): pane Files from workflowDocs.
const STATUS = '/h/home/demo/specs'
const TASK_DIR = '/h/home/demo/tasks/t1'
const docRoots = (over: Partial<DocRoots> = {}): DocRoots => ({ taskDir: TASK_DIR, specStatus: STATUS, repo: '/w/repo', ...over })
const record = (events: object[]) => foldRecord('t1', events.map((e, i) => ({ at: i + 1, ...e })) as TaskEvent[])
const folderLayout = effectiveLayout({ layout: { spec: 'docs/specs/{id}/spec.md' } }, STATUS)

// A Files item holds its resource; the chip is drawn from it.
const chipOf = (i: FileItem) => resourceChip(i.resource)

const fullRecord = () =>
  record([
    { type: 'spec', spec_id: 's1' },
    { type: 'task-files', total: 3, done: '1-a.md' },
    { type: 'task-files', total: 3, done: '2-b.md' },
    { type: 'pushed', branch: 'feat/x' },
    { type: 'pr', url: 'https://github.com/o/r/pull/42' },
  ])
const fullLayout = effectiveLayout({ layout: { spec: 'docs/specs/{id}/spec.md', named: { Roadmap: 'docs/ROADMAP.md' } } }, STATUS)

test('A17: groups in Task, Spec, Project, Delivery order with counts; each item has badge, name and a meta without a path', () => {
  const v = fullRecord()
  const groups = filesModel(paneResources(v, fullLayout, docRoots()), { surface: 'terminal', taskFiles: v.taskFiles })
  assert.deepEqual(groups.map((g) => [g.title, g.count]), [['Task', 3], ['Spec', 5], ['Project', 1], ['Delivery', 2]])
  assert.deepEqual(groups.map((g) => g.items.length), [3, 5, 1, 2])
  assert.deepEqual(groups[1].items.map((i) => [chipOf(i).badge, chipOf(i).title, chipOf(i).meta]), [
    ['MD', 'Spec', 'spec.md'],
    ['MD', 'Brief', 'brief.md'],
    ['MD', 'Breakdown', 'breakdown.md'],
    ['DIR', 'Tasks', ''],
    ['DIR', 'Research', ''],
  ])
  assert.deepEqual(groups[2].items.map((i) => [chipOf(i).badge, chipOf(i).title, chipOf(i).meta]), [['MD', 'Roadmap', 'ROADMAP.md']])
  assert.deepEqual(groups[3].items.map((i) => chipOf(i).badge), ['GIT', 'PR'])
  // A local item's meta is a name, never a path (a branch name may hold a slash).
  for (const i of groups.flatMap((g) => g.items)) if (i.resource.kind === 'path') assert.doesNotMatch(chipOf(i).meta, /\//, chipOf(i).meta)
})

test('A12/D4: an empty group has no header', () => {
  const v = record([{ type: 'created', mode: 'interactive' }])
  const groups = filesModel(paneResources(v, folderLayout, docRoots()), { surface: 'desktop' })
  assert.deepEqual(groups.map((g) => g.title), ['Task'])
  const lines = renderFilesLines(filesModel(paneResources(v, folderLayout, docRoots()), { surface: 'terminal' })).map((l) => l.text)
  assert.ok(!lines.some((t) => /^(Spec|Project|Delivery)\b/.test(t)), lines.join('\n'))
})

test('A17: ✓ on finished task files, not yet on a missing item without open actions, ● and bold on the stage documents', () => {
  const v = fullRecord()
  const res = paneResources(v, fullLayout, docRoots())
  const brief = res.find((r) => r.role === 'brief')!.target
  const groups = filesModel(res, { surface: 'terminal', stage: 'spec-review', exists: { [brief]: false }, taskFiles: v.taskFiles })
  const items = groups.flatMap((g) => g.items)
  const item = (title: string) => items.find((i) => chipOf(i).title === title)!
  assert.equal(item('1-a.md').done, true)
  assert.equal(item('Brief').missing, true)
  assert.deepEqual(item('Brief').actions, ['copy'])
  assert.equal(item('Brief').primary, 'copy')
  // Unknown existence is not missing.
  assert.equal(item('Spec').missing, false)
  assert.deepEqual(items.filter((i) => i.current).map((i) => chipOf(i).title), ['Spec'])
  const lines = renderFilesLines(groups)
  const line = (re: RegExp) => lines.find((l) => re.test(l.text))!
  assert.equal(line(/^Task · 3$/).bold, true)
  assert.match(line(/1-a\.md/).text, /✓ MD 1-a\.md(  |$)/)
  assert.equal(line(/1-a\.md/).color, 'green')
  assert.match(line(/Brief/).text, /MD Brief · brief\.md · not yet/)
  assert.equal(line(/Brief/).dim, true)
  assert.doesNotMatch(line(/Brief/).text, /\[Open\]/)
  assert.match(line(/ Spec · spec\.md/).text, /^ {2}● MD Spec · spec\.md {2}\[Open\] \[Show in Finder\]$/)
  assert.equal(line(/ Spec · spec\.md/).bold, true)
  assert.match(line(/DIR Tasks  /).text, /\[Show in Finder\]$/)
  assert.doesNotMatch(line(/DIR Tasks  /).text, /\[Open\]|\[Show in Finder\] \[/)
  // No absolute path anywhere in the lines.
  for (const l of lines) assert.doesNotMatch(l.text, /\/w\/repo|\/h\/home/, l.text)
})

test('A12/D11: remote draws the task files as one count chip that acts as the tasks folder; the terminal lists each file', () => {
  const v = fullRecord()
  const res = paneResources(v, fullLayout, docRoots())
  const remote = filesModel(res, { surface: 'desktop', taskFiles: v.taskFiles })
  assert.deepEqual(remote[0].items.map((i) => chipOf(i).title), ['Task record', 'Task files · 2 of 3'])
  assert.equal(remote[0].count, 2)
  const chip = remote[0].items[1]
  assert.deepEqual(chip.resource, { label: 'Task files · 2 of 3', kind: 'path', target: '/w/repo/docs/specs/s1/tasks', group: 'task', role: 'task-files', pathKind: 'dir' })
  assert.deepEqual([chipOf(chip).badge, chipOf(chip).meta, chip.primary], ['DIR', 'tasks', 'finder'])
  const terminal = filesModel(res, { surface: 'terminal', taskFiles: v.taskFiles })
  assert.deepEqual(terminal[0].items.map((i) => chipOf(i).title), ['Task record', '1-a.md', '2-b.md'])
  // No finished file yet: the remote still shows how many there are.
  const none = record([{ type: 'spec', spec_id: 's1' }, { type: 'task-files', total: 4 }])
  const zero = filesModel(paneResources(none, fullLayout, docRoots()), { surface: 'vscode', taskFiles: none.taskFiles })
  assert.deepEqual(zero[0].items.map((i) => chipOf(i).title), ['Task record', 'Task files · 0 of 4'])
  // No tasks folder known: no count chip.
  const lost = filesModel(paneResources(record([{ type: 'task-files', total: 2 }]), folderLayout, docRoots()), { surface: 'desktop', taskFiles: { total: 2, done: [] } })
  assert.deepEqual(lost[0].items.map((i) => chipOf(i).title), ['Task record'])
})

test('A13/D12: the floor output has no document list', () => {
  const f = { tasks: [floorTask('t1', 'fix', 'manual', 'Implementation', 'abcdef01', 'interactive', null, 3)], items: [] }
  const txt = renderFloorLines(f).map((l) => l.text).join('\n')
  assert.doesNotMatch(txt, /Task record|Files|\[Open\]|Show in Finder|Brief|Spec ·/)
  assert.doesNotMatch(renderFloorSvg(f), /Task record|Show in Finder/)
})

test('SVG drawn as an image keeps its text readable in light and dark: currentColor comes from a color-scheme style', () => {
  const svg = renderSvg(paneModel(BAKE_GRAPH, emptyState('s', 'p', 0), 'bake'))
  const floor = renderFloorSvg({ tasks: [], items: [] })
  for (const s of [svg, floor]) {
    assert.match(s, /<style>svg\{color:#[0-9a-f]{6}\}@media \(prefers-color-scheme: dark\)\{svg\{color:#[0-9a-f]{6}\}\}<\/style>/)
    // The style comes first, before any drawn element.
    assert.match(s, /^<svg [^>]*><style>/)
  }
})

test('A158 (D121): the title is Bake · project · skill and the branch is the second line when known', async () => {
  const { parseGitHead } = await import('../lib/io.ts')
  const s = state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'] })
  const m = paneModel(BAKE_GRAPH, s, 'bake', taskCtx(), 'feat/html-spec')
  assert.equal(m.title, 'Bake · team-app · bake')
  assert.equal(m.branch, 'feat/html-spec')
  const lines = renderLines(m, 80)
  assert.equal(lines[0].text, 'Bake · team-app · bake')
  assert.equal(lines[1].text, 'feat/html-spec')
  assert.equal(lines[1].dim, true)
  assert.equal(lines[2].text, '')
  const svg = renderSvg(m, 360)
  const texts = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((x) => x[1])
  assert.deepEqual(texts.slice(0, 2), ['Bake · team-app · bake', 'feat/html-spec'])
  assert.ok(svgWords(svg).startsWith('Bake · team-app · bake feat/html-spec Bake is writing code, tests first'), svgWords(svg))
  const none = paneModel(BAKE_GRAPH, s, 'bake', taskCtx())
  assert.equal(none.branch, null)
  assert.equal(renderLines(none, 80)[1].text, '')
  assert.equal(parseGitHead('ref: refs/heads/feat/x\n'), 'feat/x')
  assert.equal(parseGitHead('1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b\n'), 'detached 1a2b3c4')
  assert.equal(parseGitHead(''), null)
})

test('A159 (D122, D128 I1): the branch line is marked and is the second line: a long title is cut, not wrapped', () => {
  const s = state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'] })
  const lines = renderLines(paneModel(BAKE_GRAPH, { ...s, project: 'a-very-long-project-name-that-wraps' }, 'bake', taskCtx(), 'main'), 24)
  const at = lines.findIndex((l) => l.role === 'branch')
  assert.equal(at, 1, lines.map((l) => l.text).join('\n'))
  assert.ok(lines[0].text.endsWith('…'))
  assert.equal(lines[at].text, 'main')
})
