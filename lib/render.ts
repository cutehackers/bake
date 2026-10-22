// Drawing the workflow graph and the factory floor (D16, D21, D27). Pure: returns an SVG string
// for Desktop and a list of styled lines for the terminal, from the same model.

import type { Graph, GraphNode, StageState } from './types.ts'

export type NodeStatus = 'done' | 'current' | 'waiting' | 'skipped' | 'pending' | 'off-route'

export function onRoute(node: GraphNode, route: string | null): boolean {
  if (!node.routes || route === null) return true
  return node.routes.includes(route)
}

export function nodeStatus(graph: Graph, state: StageState, node: GraphNode): NodeStatus {
  if (state.route !== null && !onRoute(node, state.route)) return 'off-route'
  if (node.id === state.stage) return state.waiting ? 'waiting' : 'current'
  if (state.done.includes(node.id)) return 'done'
  const cur = graph.nodes.findIndex((n) => n.id === state.stage)
  const idx = graph.nodes.indexOf(node)
  if (cur >= 0 && idx < cur) return 'skipped'
  return 'pending'
}

export interface PaneModel {
  project: string
  skill: string
  route: string | null
  routeLabel: string | null
  stageLabel: string | null
  waiting: boolean
  uncertain: boolean
  actor: string | null
  nodes: { id: string; label: string; status: NodeStatus }[]
  routes: { id: string; label: string; chosen: boolean }[]
  branchAfter: string | null
}

export function paneModel(graph: Graph, state: StageState, skill: string): PaneModel {
  const routeLabel = graph.routes.find((r) => r.id === state.route)?.label ?? state.route
  const stageNode = graph.nodes.find((n) => n.id === state.stage)
  return {
    project: state.project,
    skill,
    route: state.route,
    routeLabel: routeLabel ?? null,
    stageLabel: stageNode?.label ?? state.stage,
    waiting: state.waiting,
    uncertain: state.uncertain,
    actor: state.actor,
    nodes: graph.nodes.map((n) => ({ id: n.id, label: n.label, status: nodeStatus(graph, state, n) })),
    routes: graph.routes.map((r) => ({ id: r.id, label: r.label, chosen: r.id === state.route })),
    branchAfter: graph.branch_after ?? null,
  }
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const COLORS: Record<NodeStatus, { stroke: string; fill: string; text: string; dash?: string }> = {
  done: { stroke: '#2f9e6b', fill: 'rgba(47,158,107,0.14)', text: 'currentColor' },
  current: { stroke: '#3b6fe0', fill: 'rgba(59,111,224,0.20)', text: 'currentColor' },
  waiting: { stroke: '#d98a1c', fill: 'rgba(217,138,28,0.24)', text: 'currentColor' },
  skipped: { stroke: '#8a919c', fill: 'none', text: '#8a919c', dash: '4 3' },
  pending: { stroke: '#8a919c', fill: 'none', text: 'currentColor' },
  'off-route': { stroke: 'rgba(138,145,156,0.35)', fill: 'none', text: 'rgba(138,145,156,0.6)', dash: '2 3' },
}

const NOTE: Record<NodeStatus, string> = {
  done: 'done',
  current: 'now',
  waiting: 'WAITING ON YOU',
  skipped: 'skipped',
  pending: '',
  'off-route': '',
}

export function renderSvg(m: PaneModel, width = 360): string {
  const rowH = 34
  const boxW = Math.min(200, width - 140)
  const x = 16
  const parts: string[] = []
  let y = 16
  parts.push(
    `<text x="${x}" y="${y + 4}" font-size="13" font-weight="600" fill="currentColor">bake · ${esc(m.project)} · ${esc(m.skill)}</text>`,
  )
  y += 18
  const routeText = m.routeLabel ? `route: ${m.routeLabel}` : 'route: not chosen yet'
  parts.push(`<text x="${x}" y="${y + 4}" font-size="11" fill="#8a919c">${esc(routeText)}</text>`)
  y += 18
  for (const n of m.nodes) {
    const c = COLORS[n.status]
    const label = n.label + (n.status === 'current' && m.uncertain ? ' ?' : '')
    const strokeW = n.status === 'current' || n.status === 'waiting' ? 2 : 1
    parts.push(
      `<rect x="${x}" y="${y}" width="${boxW}" height="${rowH - 8}" rx="6" fill="${c.fill}" stroke="${c.stroke}" stroke-width="${strokeW}"${c.dash ? ` stroke-dasharray="${c.dash}"` : ''}/>`,
    )
    parts.push(`<text x="${x + 10}" y="${y + 17}" font-size="12" fill="${c.text}"${n.status === 'current' || n.status === 'waiting' ? ' font-weight="600"' : ''}>${esc(label)}</text>`)
    const note = n.status === 'current' && m.actor ? `now (${m.actor})` : NOTE[n.status]
    if (note) {
      parts.push(`<text x="${x + boxW + 10}" y="${y + 17}" font-size="11" fill="${c.stroke}"${n.status === 'waiting' ? ' font-weight="700"' : ''}>${esc(note)}</text>`)
    }
    y += rowH
    if (m.branchAfter === n.id && m.routes.length) {
      const routes = m.routes.map((r) => (r.chosen ? `[${r.label}]` : r.label)).join('   ')
      parts.push(`<text x="${x + 10}" y="${y + 6}" font-size="11" fill="#8a919c">${esc(routes)}</text>`)
      y += 20
    }
  }
  const h = y + 8
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}" font-family="-apple-system, system-ui, sans-serif">${parts.join('')}</svg>`
}

export interface TermLine {
  text: string
  color?: string
  bold?: boolean
  dim?: boolean
}

const TERM_COLOR: Partial<Record<NodeStatus, string>> = { done: 'green', current: 'blue', waiting: 'yellow' }

export function renderLines(m: PaneModel): TermLine[] {
  const lines: TermLine[] = []
  lines.push({ text: `bake | ${m.project} | ${m.skill}`, bold: true })
  lines.push({ text: m.routeLabel ? `route: ${m.routeLabel}` : 'route: not chosen yet', dim: true })
  for (const n of m.nodes) {
    const mark = n.status === 'done' ? '✓' : n.status === 'current' ? '▶' : n.status === 'waiting' ? '⏸' : n.status === 'skipped' ? '·' : ' '
    const label = n.label + (n.status === 'current' && m.uncertain ? ' ?' : '')
    const note = n.status === 'current' && m.actor ? `now (${m.actor})` : NOTE[n.status]
    lines.push({
      text: `${mark} ${label}${note ? '  ' + note : ''}`,
      color: TERM_COLOR[n.status],
      bold: n.status === 'waiting',
      dim: n.status === 'skipped' || n.status === 'off-route' || n.status === 'pending',
    })
    if (m.branchAfter === n.id && m.routes.length) {
      lines.push({ text: '   ' + m.routes.map((r) => (r.chosen ? `[${r.label}]` : r.label)).join('  '), dim: true })
    }
  }
  return lines
}

// Factory floor (D27): every task's place and the inbox.
export interface FloorTask {
  id: string
  project: string
  title: string
  status: string
  stage: string | null
}

export interface FloorItem {
  id: string
  project: string
  kind: string
  blocking: boolean
  title: string
}

export interface FloorModel {
  tasks: FloorTask[]
  items: FloorItem[]
}

export function renderFloorLines(f: FloorModel): TermLine[] {
  const lines: TermLine[] = [{ text: 'factory floor', bold: true }]
  if (!f.tasks.length) lines.push({ text: '  no tasks', dim: true })
  for (const t of f.tasks) {
    const color = t.status === 'running' ? 'blue' : t.status === 'waiting' || t.status === 'interactive' || t.status === 'failed' ? 'yellow' : t.status === 'done' ? 'green' : undefined
    lines.push({ text: `  ${t.project}/${t.id}  ${t.status}${t.stage ? ' @ ' + t.stage : ''}  ${t.title}`, color })
  }
  const blocking = f.items.filter((i) => i.blocking)
  const other = f.items.filter((i) => !i.blocking)
  lines.push({ text: `inbox: ${blocking.length} blocking, ${other.length} other`, bold: true })
  for (const i of blocking) lines.push({ text: `  ! ${i.project}/${i.id}  ${i.kind}: ${i.title}`, color: 'yellow', bold: true })
  for (const i of other) lines.push({ text: `  · ${i.project}/${i.id}  ${i.kind}: ${i.title}` })
  return lines
}

export function renderFloorSvg(f: FloorModel, width = 420): string {
  const lines = renderFloorLines(f)
  const colorOf = (c?: string): string =>
    c === 'blue' ? '#3b6fe0' : c === 'yellow' ? '#d98a1c' : c === 'green' ? '#2f9e6b' : 'currentColor'
  const rows = lines.map(
    (l, i) =>
      `<text x="12" y="${22 + i * 18}" font-size="12" fill="${l.dim ? '#8a919c' : colorOf(l.color)}"${l.bold ? ' font-weight="600"' : ''}>${esc(l.text)}</text>`,
  )
  const h = 30 + lines.length * 18
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}" font-family="-apple-system, system-ui, sans-serif">${rows.join('')}</svg>`
}
