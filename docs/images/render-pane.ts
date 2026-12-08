// Draws the README pane images with the pane's own renderers (lib/view, lib/draw), so they match what the mod shows.
// Run: node docs/images/render-pane.ts

import fs from 'node:fs'
import path from 'node:path'
import { BAKE_GRAPH } from '../../lib/adapter.ts'
import { paneModel } from '../../lib/view/pane.ts'
import type { PaneInboxFacts, PaneModel, PaneSpecFacts, PaneTaskContext } from '../../lib/view/pane.ts'
import type { FloorModel, FloorTask } from '../../lib/view/floor.ts'
import { renderInboxLines, renderLines, specButtonText } from '../../lib/draw/term.ts'
import type { TermLine } from '../../lib/draw/term.ts'
import { renderFloorSvg, renderSvg, renderSvgSplit } from '../../lib/draw/svg.ts'
import { emptyState } from '../../lib/types.ts'
import type { StageId, StageState } from '../../lib/types.ts'

const out = path.dirname(new URL(import.meta.url).pathname)
const INK = '#1f2328'
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function state(stage: StageId, route: string, done: StageId[], over: Partial<StageState> = {}): StageState {
  return { ...emptyState('s', 'my-app', 0), stage, route, done, ...over }
}

// D128 D7, D8, D10: the picture has no buttons, so the mod draws the spec button and the inbox under it. The README
// draws them the same way: the spec button and the waiting item as bordered buttons, the inbox header in bold and
// the count of more in a softer tone.
const SANS = 'font-family="-apple-system, BlinkMacSystemFont, system-ui, sans-serif"'
function betweenHalves(m: PaneModel, w: number): { svg: string; h: number } {
  const parts: string[] = []
  // The picture's own left edge (its card starts there).
  const x = 16
  let y = 4
  const button = (label: string) => {
    const bw = Math.min(w - 2 * x, Math.ceil(label.length * 7.1) + 28)
    parts.push(`<rect x="${x}" y="${y}" width="${bw}" height="30" rx="8" fill="#f6f8fa" stroke="#d0d7de"/>`)
    parts.push(`<text x="${x + 14}" y="${y + 19.5}" ${SANS} font-size="13" font-weight="600" fill="${INK}">${esc(label)}</text>`)
    y += 38
  }
  if (m.card.spec) button(specButtonText(m.card.spec))
  for (const l of renderInboxLines(m.inbox)) {
    if (l.role === 'inbox') {
      button(l.text.trim().replace(/^▸ /, ''))
      continue
    }
    const fill = l.dim ? '#57606a' : INK
    parts.push(`<text x="${x}" y="${y + 14}" ${SANS} font-size="13"${l.bold ? ' font-weight="600"' : ''} fill="${fill}">${esc(l.text.trim())}</text>`)
    y += 24
  }
  return parts.length ? { svg: parts.join('\n'), h: y + 4 } : { svg: '', h: 0 }
}

// The frame is always light, so a picture keeps its light ink: its dark-scheme rule would draw light text on the white
// frame in a dark-mode browser (GitHub included).
const light = (svg: string) => svg.replace(/<style>[\s\S]*?<\/style>/, '')
const sizeOf = (svg: string) => ({ w: Number(/width="(\d+)"/.exec(svg)![1]), h: Number(/height="(\d+)"/.exec(svg)![1]) })

// A Desktop pane as the mod draws it: the picture, or with a spec button or an inbox, its head, those, then its stages.
function desktopPane(m: PaneModel, width: number): string {
  const between = betweenHalves(m, width)
  if (!between.svg) return renderSvg(m, width)
  const split = renderSvgSplit(m, width)
  const head = light(split.head)
  const stages = light(split.stages)
  const hh = sizeOf(head).h
  const sh = sizeOf(stages).h
  const h = hh + between.h + sh
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}">${head}<g transform="translate(0,${hh})">${between.svg}</g><g transform="translate(0,${hh + between.h})">${stages}</g></svg>`
}

// A light window around a Desktop pane: rounded card, title bar, soft shadow.
function desktopFrame(title: string, raw: string): string {
  const inner = light(raw)
  const { w, h } = sizeOf(inner)
  const pad = 16
  const bar = 34
  const W = w + pad * 2
  const H = h + bar + pad * 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><filter id="sh" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="4" stdDeviation="5" flood-color="#000" flood-opacity="0.16"/></filter></defs>
<rect x="${pad / 2}" y="${pad / 2}" width="${W - pad}" height="${H - pad}" rx="12" fill="#ffffff" stroke="#d0d7de" filter="url(#sh)"/>
<circle cx="${pad + 10}" cy="${pad / 2 + bar / 2}" r="5" fill="#ff5f57"/><circle cx="${pad + 26}" cy="${pad / 2 + bar / 2}" r="5" fill="#febc2e"/><circle cx="${pad + 42}" cy="${pad / 2 + bar / 2}" r="5" fill="#28c840"/>
<text x="${W / 2}" y="${pad / 2 + bar / 2 + 4}" text-anchor="middle" font-family="-apple-system, system-ui, sans-serif" font-size="12" fill="#57606a">${esc(title)}</text>
<line x1="${pad / 2}" y1="${pad / 2 + bar}" x2="${W - pad / 2}" y2="${pad / 2 + bar}" stroke="#d0d7de"/>
<g transform="translate(${pad},${pad / 2 + bar + 6})" style="color:${INK}" color="${INK}">${inner}</g>
</svg>
`
}

// A dark terminal window for the Box/Text lines the terminal pane draws.
function terminalFrame(title: string, lines: TermLine[], cols: number): string {
  const lh = 18
  const cw = 7.4
  const pad = 16
  const bar = 30
  const W = Math.ceil(cols * cw) + pad * 3
  const H = lines.length * lh + bar + pad * 2 + 8
  const color = (l: TermLine) =>
    l.dim ? '#7d8590' : l.color === 'blue' ? '#58a6ff' : l.color === 'yellow' ? '#e3b341' : l.color === 'green' ? '#3fb950' : '#e6edf3'
  const rows = lines
    .map((l, i) => `<text x="${pad * 1.5}" y="${bar + pad + 10 + i * lh}" fill="${color(l)}"${l.bold ? ' font-weight="700"' : ''} xml:space="preserve">${esc(l.text)}</text>`)
    .join('\n')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><filter id="sh" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="4" stdDeviation="5" flood-color="#000" flood-opacity="0.22"/></filter></defs>
<rect x="${pad / 2}" y="${pad / 2}" width="${W - pad}" height="${H - pad}" rx="10" fill="#0d1117" stroke="#30363d" filter="url(#sh)"/>
<circle cx="${pad + 10}" cy="${pad / 2 + bar / 2}" r="5" fill="#ff5f57"/><circle cx="${pad + 26}" cy="${pad / 2 + bar / 2}" r="5" fill="#febc2e"/><circle cx="${pad + 42}" cy="${pad / 2 + bar / 2}" r="5" fill="#28c840"/>
<text x="${W / 2}" y="${pad / 2 + bar / 2 + 4}" text-anchor="middle" font-family="-apple-system, system-ui, sans-serif" font-size="12" fill="#7d8590">${esc(title)}</text>
<g font-family="SFMono-Regular, Menlo, Consolas, monospace" font-size="12.5">
${rows}
</g>
</svg>
`
}

// The four states of D11: the person's turn, the agent's turn, a stop and the end. One task, as a person sees it.
const task = (over: Partial<PaneTaskContext> = {}): PaneTaskContext => ({ id: 't-0413', title: 'Add CSV export', holder: 's', mine: true, ended: null, archived: false, ...over })
const spec: PaneSpecFacts = {
  path: '/Users/you/work/my-app/docs/specs/2026-12-07-csv-export/spec.html',
  html: true,
  open: [
    { id: 'O1', title: 'Where the export button goes', recommended: 'In the report header, next to Filter' },
    { id: 'O2', title: 'Which columns go in the file', recommended: '' },
  ],
  criteria: { proven: 4, total: 6 },
  problems: 0,
}
const inbox: PaneInboxFacts = { count: 2, key: 'my-app/gate-t-0412', title: 'Approve the retry limit for uploads' }
const BRANCH = 'feat/csv-export'
const DONE_ALL: StageId[] = ['intake', 'triage', 'interview', 'spec', 'spec-review', 'slice', 'plan', 'implement', 'accept', 'verify', 'review']
const yourTurn = paneModel(BAKE_GRAPH, state('spec-review', 'design-first', ['intake', 'triage', 'interview', 'spec'], { waiting: true }), 'bake', task(), BRANCH, spec)
const working = paneModel(BAKE_GRAPH, state('implement', 'design-first', ['intake', 'triage', 'interview', 'spec', 'spec-review', 'slice', 'plan'], { actor: 'bake:bake-implementer' }), 'bake', task(), BRANCH, spec, inbox)
const stopped = paneModel(
  BAKE_GRAPH,
  state('handoff', 'design-first', DONE_ALL, { waiting: true, blocked: 'The review found 2 problems on this commit' }),
  'bake',
  task(),
  BRANCH,
  spec,
  { count: 1, key: 'my-app/review-t-0413', title: 'Review found 2 problems on 366bbfd0' },
)
const done = paneModel(BAKE_GRAPH, state('handoff', 'design-first', DONE_ALL, { waiting: true }), 'bake', task({ ended: 'pr' }), BRANCH, { ...spec, criteria: { proven: 6, total: 6 } })
// A floor row draws the task's progress summary (spec 2026-11-11-multi-spec-progress §4.4).
function floorTask(id: string, project: string, title: string, status: string, stage: StageId, progress: string, turn: FloorTask['summary']['turn'], updatedAt: number): FloorTask {
  const label = BAKE_GRAPH.nodes.find((n) => n.id === stage)?.label ?? stage
  return {
    id,
    project,
    title,
    status,
    stage,
    holder: null,
    mode: 'interactive',
    waiting: turn !== null,
    summary: { id, project, title, stage: label, progress, turn, files: null, holder: null, mode: 'interactive', updatedAt },
  }
}
const floor: FloorModel = {
  tasks: [
    floorTask('t-0412', 'my-app', 'Retry failed uploads', 'running', 'implement', 'Direct · step 4 of 8', null, 3),
    floorTask('t-0413', 'my-app', 'Add CSV export', 'waiting', 'spec-review', 'Design first · step 5 of 12', 'waiting', 2),
    floorTask('t-0409', 'api', 'Fix token refresh race', 'done', 'handoff', 'Direct · step 8 of 8', null, 1),
  ],
  items: [
    { id: 'gate-t-0413', project: 'my-app', kind: 'gate', blocking: true, title: 'Approve the export spec?' },
    { id: 'pr-t-0409', project: 'api', kind: 'pr', blocking: false, title: 'PR ready to merge' },
  ],
}

const files: Record<string, string> = {
  'pane-waiting.svg': desktopFrame('bake · your turn', desktopPane(yourTurn, 340)),
  'pane-working.svg': desktopFrame('bake · working', desktopPane(working, 340)),
  'pane-stopped.svg': desktopFrame('bake · stopped', desktopPane(stopped, 340)),
  'pane-done.svg': desktopFrame('bake · pull request opened', desktopPane(done, 340)),
  'pane-terminal.svg': terminalFrame('bake · terminal', renderLines(working, 48), 48),
  'pane-floor.svg': desktopFrame('bake · factory floor', renderFloorSvg(floor, 440)),
}
for (const [name, svg] of Object.entries(files)) fs.writeFileSync(path.join(out, name), svg)
console.log(Object.keys(files).join('\n'))
