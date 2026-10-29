import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nodeStatus, paneModel, renderLines, renderSvg, renderFloorLines, renderFloorSvg, shortPath, copyNotice, resourceChip, specTitle } from '../lib/render.ts'
import { BAKE_GRAPH } from '../lib/adapter.ts'
import { emptyState } from '../lib/types.ts'
import type { StageState } from '../lib/types.ts'
import type { PaneTaskContext } from '../lib/render.ts'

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

test('D45 floor: interactive tasks show the holding session and waiting, unattended ones say so', () => {
  const f = {
    tasks: [
      { id: 't1', project: 'p', title: 'fix', status: 'manual', stage: 'implement', holder: 'abcdef01', mode: 'interactive' as const, waiting: false },
      { id: 't2', project: 'p', title: 'ask', status: 'manual', stage: 'spec-review', holder: '12345678', mode: 'interactive' as const, waiting: true },
      { id: 't3', project: 'p', title: 'bot', status: 'running', stage: 'verify', holder: null, mode: 'unattended' as const, waiting: false },
    ],
    items: [],
  }
  const lines = renderFloorLines(f)
  const txt = lines.map((l) => l.text).join('\n')
  assert.match(txt, /^ {2}p\/t1 {2}manual @ implement · session abcdef01 {2}fix$/m)
  assert.match(txt, /^ {2}p\/t2 {2}manual @ spec-review · session 12345678 · waiting {2}ask$/m)
  assert.match(txt, /^ {2}p\/t3 {2}running @ verify · unattended {2}bot$/m)
  assert.equal(lines.find((l) => l.text.includes('p/t2'))?.color, 'yellow')
  assert.match(renderFloorSvg(f), /session abcdef01/)
})

test('floor lists tasks and blocking items first', () => {
  const f = {
    tasks: [{ id: 't1', project: 'p', title: 'fix', status: 'waiting', stage: 'spec-review', holder: null, mode: 'unattended' as const, waiting: true }],
    items: [
      { id: 'i2', project: 'p', kind: 'pr', blocking: false, title: 'PR ready' },
      { id: 'i1', project: 'p', kind: 'gate', blocking: true, title: 'Approve spec?' },
    ],
  }
  const lines = renderFloorLines(f)
  const txt = lines.map((l) => l.text).join('\n')
  assert.match(txt, /p\/t1 {2}waiting @ spec-review · unattended · waiting/)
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

test('A-4 resourceChip: badge, tone, title and meta for each kind of resource', () => {
  const chip = (label: string, kind: 'path' | 'copy' | 'url', target: string) => resourceChip({ label, kind, target })
  assert.deepEqual(chip('Spec', 'path', '/h/p/specs/s1/spec.md'), { badge: 'MD', tone: 'magenta', title: 'Spec', meta: 'spec.md' })
  assert.deepEqual(chip('Brief', 'path', '/h/p/specs/s1/brief.md'), { badge: 'MD', tone: 'magenta', title: 'Brief', meta: 'brief.md' })
  assert.deepEqual(chip('Tasks', 'path', '/h/p/specs/s1/tasks'), { badge: 'DIR', tone: 'yellow', title: 'Tasks', meta: 'folder' })
  assert.deepEqual(chip('Task record', 'path', '/h/tasks/t-1'), { badge: 'DIR', tone: 'yellow', title: 'Task record', meta: 'folder' })
  assert.deepEqual(chip('Branch feat/x', 'copy', 'feat/x'), { badge: 'GIT', tone: 'green', title: 'Branch', meta: 'feat/x' })
  assert.deepEqual(chip('Pull request', 'url', 'https://github.com/o/r/pull/42'), { badge: 'PR', tone: 'blue', title: 'Pull request', meta: '#42' })
  assert.deepEqual(chip('Pull request', 'url', 'https://example.com/review'), { badge: 'PR', tone: 'blue', title: 'Pull request', meta: 'link' })
  assert.deepEqual(chip('Notes', 'path', '/h/p/notes/today.txt'), { badge: 'FILE', tone: 'cyan', title: 'Notes', meta: 'today.txt' })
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
