import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nodeStatus, paneModel, renderLines, renderSvg, renderFloorLines, renderFloorSvg, shortPath, copyNotice, resourceChip, specTitle, progressSummary, sortSummaries, summaryLines } from '../lib/render.ts'
import { actionLabel, filesModel, paneResources, renderFilesLines, stageDocRoles } from '../lib/render.ts'
import { BAKE_GRAPH } from '../lib/adapter.ts'
import { emptyState } from '../lib/types.ts'
import type { StageState } from '../lib/types.ts'
import type { FileAction, PaneResource, PaneTaskContext, ProgressSummary } from '../lib/render.ts'
import { foldRecord } from '../lib/record/fold.ts'
import type { TaskView } from '../lib/record/fold.ts'
import { workflowDocs } from '../lib/record/docs.ts'
import type { DocRoots } from '../lib/record/docs.ts'
import { effectiveLayout } from '../lib/speclayout.ts'
import type { TaskEvent } from '../lib/record/fold.ts'

const state = (over: Partial<StageState>): StageState => ({ ...emptyState('s', 'team-app', 0), ...over })
const text = (s: StageState, skill = 'ship') => renderLines(paneModel(BAKE_GRAPH, s, skill), 80).map((l) => l.text).join('\n')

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

test('SPEC §4.6 example: a YOUR TURN card, step count on the route, phases, you marks, off-route summary', () => {
  const s = state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true })
  const t = text(s)
  assert.match(t, /bake · team-app · ship/)
  assert.match(t, /Design-first · step 5 of 12/)
  assert.match(t, /⏸ YOUR TURN · Spec review/)
  assert.match(t, /Read the spec, then answer the question in the chat\./)
  assert.match(t, /Next: Task breakdown · you will be asked$/m)
  // Finished and later phases fold into one line each; only the current phase lists its steps.
  assert.match(t, /^  ✓ UNDERSTAND$/m)
  assert.match(t, /^      Intake, Triage → Design-first$/m)
  assert.match(t, /^  ● DESIGN$/m)
  assert.match(t, /^ {4}– Interview +skipped$/m)
  assert.match(t, /^ {4}✓ Spec$/m)
  assert.match(t, /^ {4}⏸ Spec review +you$/m)
  assert.match(t, /^ {4}○ Task breakdown +you$/m)
  assert.match(t, /^  ○ BUILD +you$/m)
  assert.match(t, /^      Plan, Implementation, Acceptance$/m)
  assert.match(t, /^  ○ CHECK$/m)
  assert.match(t, /^  ○ DELIVER +you$/m)
  assert.doesNotMatch(t, /○ Research/)
  assert.match(t, /Not on this route: Research$/m)
  const body = t.slice(t.indexOf('UNDERSTAND'))
  assert.ok(body.indexOf('DESIGN') < body.indexOf('Spec review') && body.indexOf('Spec review') < body.indexOf('BUILD'))
})

test('while an agent works the card says what is happening and who does it; colour is never the only signal', () => {
  const s = state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'], actor: 'implementer' })
  const lines = renderLines(paneModel(BAKE_GRAPH, s, 'bake'), 80)
  const t = lines.map((l) => l.text).join('\n')
  assert.match(t, /Direct · step 4 of 8/)
  assert.match(t, /● Now · Implementation/)
  assert.match(t, /Writing code, tests first \(implementer\)/)
  assert.match(t, /^ {4}– Plan +skipped$/m)
  assert.match(t, /^      Intake, Triage → Direct$/m)
  // A phase the route skips entirely is named once, not stage by stage.
  assert.match(t, /Not on this route: Design$/m)
  // The card says what comes next.
  assert.match(t, /Next: Acceptance$/m)
  assert.match(text(state({ stage: 'triage', route: 'direct', done: ['intake'] })), /Next: Plan · you may be asked$/m)
  const cur = lines.find((l) => /^ {4}● Implementation/.test(l.text))!
  assert.equal(cur.color, 'blue')
  assert.equal(cur.bold, true)
})

test('an estimated stage carries ?, and a question outside a gate still asks for the chat', () => {
  assert.match(text(state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'], uncertain: true })), /● Now · Implementation \?/)
  const t = text(state({ stage: 'intake', waiting: true }))
  assert.match(t, /⏸ YOUR TURN · Intake/)
  assert.match(t, /Answer the question in the chat\./)
})

test('before a route is chosen: only shared stages, the choices under triage, no step total', () => {
  const t = text(state({ stage: 'triage', done: ['intake'] }))
  assert.match(t, /Route not chosen yet · step 2/)
  assert.doesNotMatch(t, /Next: Plan/, 'the next stage depends on the route')
  assert.match(t, /Next: Direct, Design-first or Research-first/)
  assert.doesNotMatch(t, /Spec review|Interview|○ Research/)
  assert.match(t, /^ {4}● Triage$/m)
  assert.match(t, /^      Plan, Implementation, Acceptance$/m)
  assert.doesNotMatch(t, /Not on this route/)
})

test('a stage reached without a route announcement is still drawn', () => {
  const t = text(state({ stage: 'spec', done: ['intake', 'triage'] }))
  assert.match(t, /● Spec/)
})

test('not started: says how to start', () => {
  const t = text(state({}), 'ship')
  assert.equal(t.split('Not started').length - 1, 1, 'said once')
  assert.match(t, /Run \/ship <task> to start\./)
})

test('handoff before the pull request opens: the agent opens it, the merge is marked as yours', () => {
  const t = text(state({ stage: 'handoff', route: 'direct', done: ['intake', 'triage', 'implement', 'accept', 'verify', 'review'] }))
  assert.match(t, /● Now · Handoff\n {2}Opening the pull request$/m)
  assert.match(t, /● Handoff +you$/m)
})

test('svg: same content, escaped labels, a card and one marker per step', () => {
  const s = state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true })
  const svg = renderSvg(paneModel(BAKE_GRAPH, s, 'ship'), 360)
  assert.match(svg, /^<svg /)
  assert.match(svg, /YOUR TURN · Spec review/)
  assert.match(svg, /step 5 of 12/)
  assert.match(svg, /Not on this route: Research/)
  assert.equal((svg.match(/data-phase=/g) ?? []).length, 5)
  assert.equal((svg.match(/data-step=/g) ?? []).length, 4)
  assert.match(svg, /Plan, Implementation, Acceptance/)
  assert.doesNotMatch(svg, />Research</)
  const odd = renderSvg(paneModel({ ...BAKE_GRAPH, nodes: [{ id: 'intake', label: '<x&y>' }] }, state({ stage: 'intake' }), 'ship'))
  assert.match(odd, /&lt;x&amp;y&gt;/)
  // Narrow panes wrap the card text instead of cutting it.
  const narrow = renderSvg(paneModel(BAKE_GRAPH, s, 'ship'), 260)
  assert.match(narrow, /Read the spec, then answer/)
  assert.match(narrow, /question in the chat\./)
  const tri = renderSvg(paneModel(BAKE_GRAPH, state({ stage: 'triage', done: ['intake'] }), 'bake'), 260)
  assert.match(tri, />Next: Direct, Design-first or</)
  assert.match(tri, />Research-first</)
})

// D45 §3.9: what the own-session pane adds when the session points at a task record.
const taskCtx = (over: Partial<PaneTaskContext> = {}): PaneTaskContext => ({ id: 't-1', title: 'Fix login', holder: 'sess-A', mine: true, ended: null, archived: false, ...over })
const taskText = (s: StageState, ctx?: PaneTaskContext) => renderLines(paneModel(BAKE_GRAPH, s, 'bake', ctx), 80).map((l) => l.text)

test('D45 bound and holding: the task title line under the title, no other-session line', () => {
  const s = state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'] })
  const m = paneModel(BAKE_GRAPH, s, 'bake', taskCtx())
  assert.equal(m.task, 'Task: Fix login')
  assert.equal(m.elsewhere, null)
  const t = taskText(s, taskCtx())
  assert.equal(t[0], 'bake · team-app · bake')
  assert.equal(t[1], 'Task: Fix login')
  assert.doesNotMatch(t.join('\n'), /Continued in session/)
  assert.match(t.join('\n'), /● Now · Implementation/)
})

test('D45 handed over: the other session line with its first 8 characters, and a waiting card points there', () => {
  const ctx = taskCtx({ holder: 'abcdef0123456789', mine: false })
  const s = state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'] })
  const t = taskText(s, ctx).join('\n')
  assert.match(t, /^Task: Fix login$/m)
  assert.match(t, /^Continued in session abcdef01 · \/bake-floor$/m)
  const w = taskText(state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true }), ctx).join('\n')
  assert.match(w, /⏸ YOUR TURN · Spec review/)
  assert.match(w, /^ {2}Answer in the other session\.$/m)
  // The person's turn in the holding session reads as before.
  assert.match(taskText(state({ stage: 'spec-review', route: 'design-first', waiting: true }), taskCtx()).join('\n'), /Read the spec, then answer/)
})

test('D45 ended, abandoned and archived tasks say so on the task line', () => {
  const s = state({ stage: 'handoff', route: 'direct' })
  assert.equal(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ ended: 'pr' })).task, 'Task: Fix login · ended (PR opened)')
  assert.equal(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ ended: 'abandoned' })).task, 'Task: Fix login · abandoned')
  assert.equal(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ ended: 'pr', archived: true })).task, 'Task: Fix login · archived')
  // No title: the task id stands in.
  assert.equal(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ title: null })).task, 'Task: t-1')
})

test('D45 without a task the pane is as before: no task line, no other-session line', () => {
  const s = state({ stage: 'implement', route: 'direct' })
  const m = paneModel(BAKE_GRAPH, s, 'bake')
  assert.equal(m.task, null)
  assert.equal(m.elsewhere, null)
  assert.doesNotMatch(renderLines(m, 80).map((l) => l.text).join('\n'), /Task:|Continued in session/)
  assert.doesNotMatch(renderSvg(m), /Task:|Continued in session/)
})

test('D45 svg draws the task line and the other-session line', () => {
  const s = state({ stage: 'implement', route: 'direct' })
  const svg = renderSvg(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ title: 'Fix <login>', holder: 'abcdef0123', mine: false })))
  assert.match(svg, />Task: Fix &lt;login&gt;</)
  assert.match(svg, />Continued in session abcdef01 · \/bake-floor</)
})

// A floor row is the task's progress summary (spec 2026-11-11-multi-spec-progress §4.4).
function floorTask(id: string, title: string, status: string, stage: string, holder: string | null, mode: 'interactive' | 'unattended', turn: 'waiting' | 'stopped' | null, updatedAt: number) {
  const summary = { id, project: 'p', title, stage, progress: 'Design-first · step 3 of 12', turn, files: null, holder, mode, updatedAt }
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
  assert.match(txt, /^ {2}⏸ YOUR TURN · Spec review · ask$/m)
  assert.match(txt, /^ {4}.*p\/t3 · running · unattended$/m)
  assert.equal(lines.find((l) => l.text.includes('YOUR TURN'))?.color, 'yellow')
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
  assert.match(txt, /⏸ YOUR TURN · Spec review · fix/)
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
  assert.match(t, /Check the files and connection points,\n {2}then answer in the chat\./)
})

test('발견2: text that carries state uses the theme colour; colour only marks shapes', () => {
  const svg = renderSvg(paneModel(BAKE_GRAPH, state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'], waiting: true }), 'bake'), 360)
  for (const m of svg.matchAll(/<text [^>]*fill="([^"]+)"/g)) assert.equal(m[1], 'currentColor', m[0])
})

test('발견3: a gate stage that is not waiting does not say it waits for the person', () => {
  const t = text(state({ stage: 'spec-review', route: 'design-first', done: ['intake', 'triage', 'spec'] }))
  assert.doesNotMatch(t, /Waiting for your/)
  assert.match(t, /● Now · Spec review/)
})

test('발견4: a stage that ran or runs now is drawn with its mark even off the chosen route', () => {
  const t = text(state({ stage: 'research', route: 'direct', done: ['intake', 'triage'] }))
  assert.match(t, /^  ● DESIGN$/m)
  assert.match(t, /^ {4}● Research$/m)
  const u = text(state({ stage: 'spec', route: 'design-first', done: ['intake', 'triage', 'research'] }))
  assert.match(u, /^ {4}✓ Research$/m)
})

test('발见5: after the pull request opens, handoff is the person\'s turn: review and merge', () => {
  const t = text(state({ stage: 'handoff', route: 'direct', done: ['intake', 'triage', 'implement', 'accept', 'verify', 'review'], waiting: true }))
  assert.match(t, /⏸ YOUR TURN · Handoff/)
  assert.match(t, /Review and merge the pull request\./)
})

test('발견6: a stage missing from the adapter graph is still the current stage', () => {
  const g = { ...BAKE_GRAPH, nodes: BAKE_GRAPH.nodes.filter((n) => n.id !== 'review') }
  const t = renderLines(paneModel(g, state({ stage: 'review', route: 'direct', done: ['intake', 'triage'] }), 'bake')).map((l) => l.text).join('\n')
  assert.match(t, /● Now · review/)
  assert.doesNotMatch(t, /Not started|step 0/)
})

test('발견7: going back to an earlier stage shows the later ones as to do again', () => {
  const t = text(state({ stage: 'implement', route: 'direct', done: ['intake', 'triage', 'plan', 'implement', 'accept', 'verify', 'review'] }))
  assert.match(t, /^ {4}○ Acceptance$/m)
  assert.match(t, /^  ○ CHECK$/m)
  assert.match(t, /Next: Acceptance$/m)
})

test('발견8: long names and labels are shortened to fit, never drawn past the edge', () => {
  const g = { ...BAKE_GRAPH, nodes: BAKE_GRAPH.nodes.map((n) => (n.id === 'slice' ? { ...n, label: 'Task breakdown and approval by owner' } : n)) }
  const s = { ...state({ stage: 'slice', route: 'design-first', done: ['intake', 'triage', 'spec', 'spec-review'], waiting: true }), project: 'payments-platform-backend' }
  const svg = renderSvg(paneModel(g, s, 'bake'), 260)
  for (const m of svg.matchAll(/<text x="([\d.]+)"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)<\/text>/g)) {
    const [x, size, body] = [Number(m[1]), Number(m[2]), m[3].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')]
    if (/text-anchor="(end|middle)"/.test(m[0])) continue
    assert.ok(x + body.length * size * 0.56 <= 260, `${body} at x=${x} runs past 260`)
  }
  assert.match(svg, /…/)
})

test('발견9–14: route not announced, triage after the route, you on finished steps, a gap before the right column, graph order, idle colour', () => {
  assert.match(text(state({ stage: 'plan', done: ['intake', 'triage'], waiting: true })), /Route not announced · step 3/)
  assert.match(text(state({ stage: 'triage', route: 'direct', done: ['intake'] })), /Route chosen: Direct/)
  assert.match(text(state({ stage: 'implement', route: 'direct', done: ['intake', 'triage', 'plan'] })), /^ {4}✓ Plan$/m)
  const g = { ...BAKE_GRAPH, nodes: BAKE_GRAPH.nodes.map((n) => (n.id === 'slice' ? { ...n, label: 'Task breakdown approval here' } : n)) }
  const long = renderLines(paneModel(g, state({ stage: 'spec', route: 'design-first', done: ['intake', 'triage'] }), 'bake'), 80).map((l) => l.text)
  assert.ok(long.some((l) => /Task breakdown approval here {2,}you$/.test(l)), long.join('\n'))
  const odd = { ...BAKE_GRAPH, nodes: ['intake', 'triage', 'implement', 'verify', 'accept', 'handoff'].map((id) => BAKE_GRAPH.nodes.find((n) => n.id === id)!) }
  const o = renderLines(paneModel(odd, state({ stage: 'accept', route: 'direct', done: ['intake', 'triage', 'implement', 'verify'] }), 'bake')).map((l) => l.text).join('\n')
  // Phases follow the graph: a graph that checks between two build stages shows BUILD, CHECK, BUILD.
  assert.ok(o.indexOf('BUILD') < o.indexOf('CHECK') && o.indexOf('CHECK') < o.lastIndexOf('BUILD'), o)
  const idle = renderLines(paneModel(BAKE_GRAPH, state({}), 'bake'))
  assert.equal(idle.find((l) => l.text.includes('UNDERSTAND'))!.color, undefined)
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

test('A-6 spec line: right above the Task line, one line cut with …, above Task in svg, absent without ctx.spec', () => {
  const s = state({ stage: 'implement', route: 'direct', done: ['intake', 'triage'] })
  const t = taskText(s, taskCtx({ spec: 'pane 복사 알림' }))
  assert.equal(t[0], 'bake · team-app · bake')
  assert.equal(t[1], 'Spec: pane 복사 알림')
  assert.equal(t[2], 'Task: Fix login')
  const long = 'a very long spec title that goes on and on well past the width of a narrow pane'
  const narrow = renderLines(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ spec: long })), 40).map((l) => l.text)
  assert.ok(narrow[1].startsWith('Spec: a very long'), narrow.join('\n'))
  assert.ok(narrow[1].endsWith('…'), narrow[1])
  assert.equal([...narrow[1]].length, 40)
  assert.ok(narrow[2].startsWith('Task: '), narrow.join('\n'))
  const svg = renderSvg(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ spec: 'Fix <it>' })))
  const y = (re: RegExp) => Number(re.exec(svg)![1])
  const specY = y(/<text x="14" y="([\d.]+)"[^>]*>Spec: Fix &lt;it&gt;</)
  const taskY = y(/<text x="14" y="([\d.]+)"[^>]*>Task: Fix login</)
  assert.ok(specY < taskY, `${specY} < ${taskY}`)
  const titleY = y(/<text x="14" y="([\d.]+)"[^>]*>bake · team-app · bake</)
  assert.ok(titleY < specY)
  // No spec, or no task: the output is as before.
  assert.equal(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ spec: null })).spec, null)
  assert.equal(paneModel(BAKE_GRAPH, s, 'bake').spec, null)
  assert.deepEqual(taskText(s, taskCtx({ spec: null })), taskText(s, taskCtx()))
  assert.doesNotMatch(renderSvg(paneModel(BAKE_GRAPH, s, 'bake', taskCtx({ spec: null }))), /Spec:/)
  assert.doesNotMatch(renderSvg(paneModel(BAKE_GRAPH, s, 'bake')), /Spec:/)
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
  assert.equal(first.progress, 'Design-first · step 5 of 12')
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

test('A116 summaryLines: YOUR TURN only on my-turn rows, symbols with colour, the second line drops missing parts', () => {
  const stop = summaryLines(summary({ stage: 'Review', turn: 'stopped' }), { project: true })
  assert.equal(stop.length, 2)
  assert.equal(stop[0].text, '⏸ YOUR TURN · Review stopped · Fix login')
  assert.equal(stop[0].bold, true)
  assert.equal(stop[0].color, 'yellow')
  const wait = summaryLines(summary({ stage: 'Spec review', turn: 'waiting' }), { project: true })
  assert.equal(wait[0].text, '⏸ YOUR TURN · Spec review · Fix login')
  assert.equal(wait[0].color, 'yellow')
  const now = summaryLines(summary({}), { project: true })
  assert.equal(now[0].text, '● Implementation · Fix login')
  assert.equal(now[0].bold, true)
  assert.doesNotMatch(now[0].text, /YOUR TURN/)
  assert.doesNotMatch(now[1].text, /YOUR TURN/)
  const idle = summaryLines(summary({ stage: null, progress: '' }), { project: true })
  assert.equal(idle[0].text, '○ Not started · Fix login')
  assert.doesNotMatch(idle[0].text, /YOUR TURN/)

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

test('A119 a picked task says who holds it and that it is view only', () => {
  const graph = BAKE_GRAPH
  const st = { ...emptyState('s', 'p', 0), stage: 'spec-review' as const, route: 'design-first', waiting: true }
  const ctx = { id: 'T1', title: 'x', holder: 'bbbb2222-session', mine: false, ended: null, archived: false, picked: true }
  const held = paneModel(graph, st, 'bake', ctx)
  assert.equal(held.elsewhere, 'Held by session bbbb2222 · view only')
  assert.equal(held.card.body, 'Answer in the other session.')
  assert.equal(paneModel(graph, st, 'bake', { ...ctx, holder: null }).elsewhere, 'No session holds it · view only')
  // Without `picked`, another session's task keeps the D45 line.
  assert.match(String(paneModel(graph, st, 'bake', { ...ctx, picked: false }).elsewhere), /^Continued in session bbbb2222/)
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

test('A17: groups in Task, Spec, Project, Delivery order with counts; each item has badge, name and a meta without a path', () => {
  const v = fullRecord()
  const groups = filesModel(paneResources(v, fullLayout, docRoots()), { surface: 'terminal', taskFiles: v.taskFiles })
  assert.deepEqual(groups.map((g) => [g.title, g.count]), [['Task', 3], ['Spec', 5], ['Project', 1], ['Delivery', 2]])
  assert.deepEqual(groups.map((g) => g.items.length), [3, 5, 1, 2])
  assert.deepEqual(groups[1].items.map((i) => [i.chip.badge, i.chip.title, i.chip.meta]), [
    ['MD', 'Spec', 'spec.md'],
    ['MD', 'Brief', 'brief.md'],
    ['MD', 'Breakdown', 'breakdown.md'],
    ['DIR', 'Tasks', ''],
    ['DIR', 'Research', ''],
  ])
  assert.deepEqual(groups[2].items.map((i) => [i.chip.badge, i.chip.title, i.chip.meta]), [['MD', 'Roadmap', 'ROADMAP.md']])
  assert.deepEqual(groups[3].items.map((i) => i.chip.badge), ['GIT', 'PR'])
  // A local item's meta is a name, never a path (a branch name may hold a slash).
  for (const i of groups.flatMap((g) => g.items)) if (i.resource.kind === 'path') assert.doesNotMatch(i.chip.meta, /\//, i.chip.meta)
})

test('A12/D4: an empty group has no header', () => {
  const v = record([{ type: 'created', mode: 'interactive' }])
  const groups = filesModel(paneResources(v, folderLayout, docRoots()), { surface: 'desktop' })
  assert.deepEqual(groups.map((g) => g.title), ['Task'])
  const lines = renderFilesLines(filesModel(paneResources(v, folderLayout, docRoots()), { surface: 'terminal' })).map((l) => l.text)
  assert.ok(!lines.some((t) => /^(Spec|Project|Delivery)\b/.test(t)), lines.join('\n'))
})

test('D6/D14: a file opens and reveals, a folder shows in Finder; the name press is the first action', () => {
  const v = fullRecord()
  const groups = filesModel(paneResources(v, fullLayout, docRoots()), { surface: 'desktop', taskFiles: v.taskFiles })
  const item = (title: string) => groups.flatMap((g) => g.items).find((i) => i.chip.title === title)!
  assert.deepEqual(item('Spec').actions, ['open', 'reveal', 'copy'])
  assert.equal(item('Spec').primary, 'open')
  assert.deepEqual(item('Tasks').actions, ['finder', 'copy'])
  assert.equal(item('Task record').primary, 'finder')
  assert.deepEqual(item('Branch').actions, ['copy'])
  assert.deepEqual(item('Pull request').actions, ['link', 'copy'])
  assert.equal(item('Pull request').primary, 'link')
  const all: FileAction[] = ['open', 'reveal', 'finder', 'copy', 'link']
  assert.deepEqual(all.map((a) => actionLabel(a)), ['Open', 'Reveal', 'Show in Finder', 'Copy', 'Link'])
  assert.deepEqual(all.map((a) => actionLabel(a, true)), ['[Open]', '[Reveal]', '[Show in Finder]', '[Copy]', '[Link]'])
})

test('I6: a phone has no open, reveal or Finder action; the name press copies', () => {
  const v = fullRecord()
  const groups = filesModel(paneResources(v, fullLayout, docRoots()), { surface: 'mobile', taskFiles: v.taskFiles })
  for (const i of groups.flatMap((g) => g.items)) {
    assert.ok(!i.actions.some((a) => a === 'open' || a === 'reveal' || a === 'finder'), i.chip.title)
    if (i.resource.kind !== 'url') assert.equal(i.primary, 'copy', i.chip.title)
  }
})

test('A17: ✓ on finished task files, not yet on a missing item without open actions, ● and bold on the stage documents', () => {
  const v = fullRecord()
  const res = paneResources(v, fullLayout, docRoots())
  const brief = res.find((r) => r.role === 'brief')!.target
  const groups = filesModel(res, { surface: 'terminal', stage: 'spec-review', exists: { [brief]: false }, taskFiles: v.taskFiles })
  const items = groups.flatMap((g) => g.items)
  const item = (title: string) => items.find((i) => i.chip.title === title)!
  assert.equal(item('1-a.md').done, true)
  assert.equal(item('Brief').missing, true)
  assert.deepEqual(item('Brief').actions, ['copy'])
  assert.equal(item('Brief').primary, 'copy')
  // Unknown existence is not missing.
  assert.equal(item('Spec').missing, false)
  assert.deepEqual(items.filter((i) => i.current).map((i) => i.chip.title), ['Spec'])
  const lines = renderFilesLines(groups)
  const line = (re: RegExp) => lines.find((l) => re.test(l.text))!
  assert.equal(line(/^Task · 3$/).bold, true)
  assert.match(line(/1-a\.md/).text, /✓ MD 1-a\.md(  |$)/)
  assert.equal(line(/1-a\.md/).color, 'green')
  assert.match(line(/Brief/).text, /MD Brief · brief\.md · not yet/)
  assert.equal(line(/Brief/).dim, true)
  assert.doesNotMatch(line(/Brief/).text, /\[Open\]/)
  assert.match(line(/ Spec · spec\.md/).text, /^ {2}● MD Spec · spec\.md {2}\[Open\] \[Reveal\]$/)
  assert.equal(line(/ Spec · spec\.md/).bold, true)
  assert.match(line(/DIR Tasks  /).text, /\[Show in Finder\]$/)
  assert.doesNotMatch(line(/DIR Tasks  /).text, /\[Open\]|\[Reveal\]/)
  // No absolute path anywhere in the lines.
  for (const l of lines) assert.doesNotMatch(l.text, /\/w\/repo|\/h\/home/, l.text)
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
  assert.deepEqual(items.filter((i) => i.current).map((i) => i.chip.title), ['Task files · 2 of 3', 'Tasks'])
})

test('A12/D11: remote draws the task files as one count chip that acts as the tasks folder; the terminal lists each file', () => {
  const v = fullRecord()
  const res = paneResources(v, fullLayout, docRoots())
  const remote = filesModel(res, { surface: 'desktop', taskFiles: v.taskFiles })
  assert.deepEqual(remote[0].items.map((i) => i.chip.title), ['Task record', 'Task files · 2 of 3'])
  assert.equal(remote[0].count, 2)
  const chip = remote[0].items[1]
  assert.deepEqual(chip.resource, { label: 'Task files · 2 of 3', kind: 'path', target: '/w/repo/docs/specs/s1/tasks', group: 'task', role: 'task-files', pathKind: 'dir' })
  assert.deepEqual([chip.chip.badge, chip.chip.meta, chip.primary], ['DIR', 'tasks', 'finder'])
  const terminal = filesModel(res, { surface: 'terminal', taskFiles: v.taskFiles })
  assert.deepEqual(terminal[0].items.map((i) => i.chip.title), ['Task record', '1-a.md', '2-b.md'])
  // No finished file yet: the remote still shows how many there are.
  const none = record([{ type: 'spec', spec_id: 's1' }, { type: 'task-files', total: 4 }])
  const zero = filesModel(paneResources(none, fullLayout, docRoots()), { surface: 'vscode', taskFiles: none.taskFiles })
  assert.deepEqual(zero[0].items.map((i) => i.chip.title), ['Task record', 'Task files · 0 of 4'])
  // No tasks folder known: no count chip.
  const lost = filesModel(paneResources(record([{ type: 'task-files', total: 2 }]), folderLayout, docRoots()), { surface: 'desktop', taskFiles: { total: 2, done: [] } })
  assert.deepEqual(lost[0].items.map((i) => i.chip.title), ['Task record'])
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
