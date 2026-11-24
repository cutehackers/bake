// Draws the README pane images with the pane's own renderers (lib/view, lib/draw), so they match what the mod shows.
// Run: node docs/images/render-pane.ts

import fs from 'node:fs'
import path from 'node:path'
import { BAKE_GRAPH } from '../../lib/adapter.ts'
import { paneModel } from '../../lib/view/pane.ts'
import type { FloorModel, FloorTask } from '../../lib/view/floor.ts'
import { renderLines } from '../../lib/draw/term.ts'
import type { TermLine } from '../../lib/draw/term.ts'
import { renderFloorSvg, renderSvg } from '../../lib/draw/svg.ts'
import { emptyState } from '../../lib/types.ts'
import type { StageId, StageState } from '../../lib/types.ts'

const out = path.dirname(new URL(import.meta.url).pathname)
const INK = '#1f2328'
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function state(stage: StageId, route: string, done: StageId[], waiting = false): StageState {
  return { ...emptyState('s', 'my-app', 0), stage, route, done, waiting }
}

// A light window around a Desktop pane: rounded card, title bar, soft shadow.
function desktopFrame(title: string, inner: string): string {
  const w = Number(/width="(\d+)"/.exec(inner)![1])
  const h = Number(/height="(\d+)"/.exec(inner)![1])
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

const designFirst = paneModel(BAKE_GRAPH, state('spec-review', 'design-first', ['intake', 'triage', 'interview', 'spec'], true), 'bake')
const direct = paneModel(BAKE_GRAPH, state('implement', 'direct', ['intake', 'triage', 'plan']), 'bake')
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
  'pane-waiting.svg': desktopFrame('bake · waiting for you', renderSvg(designFirst, 340)),
  'pane-working.svg': desktopFrame('bake · working', renderSvg(direct, 340)),
  'pane-terminal.svg': terminalFrame('bake · terminal', renderLines(direct, 48), 48),
  'pane-floor.svg': desktopFrame('bake · factory floor', renderFloorSvg(floor, 440)),
}
for (const [name, svg] of Object.entries(files)) fs.writeFileSync(path.join(out, name), svg)
console.log(Object.keys(files).join('\n'))
