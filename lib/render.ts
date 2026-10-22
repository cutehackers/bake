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

// What each stage is for, in the person's terms (SPEC §4.6). Stage ids are core vocabulary, so this table
// belongs to core; labels still come from the adapter graph.
type PhaseId = 'understand' | 'design' | 'build' | 'check' | 'deliver'

const PHASES: { id: PhaseId; label: string }[] = [
  { id: 'understand', label: 'UNDERSTAND' },
  { id: 'design', label: 'DESIGN' },
  { id: 'build', label: 'BUILD' },
  { id: 'check', label: 'CHECK' },
  { id: 'deliver', label: 'DELIVER' },
]

// `maybe`: the stage asks only when it has to (interview when purpose or limits are open, plan when the change
// touches a contract, a boundary, security or dependencies).
const STAGE_INFO: Record<string, { phase: PhaseId; doing: string; you?: string; maybe?: boolean }> = {
  intake: { phase: 'understand', doing: 'Reading the request and the project rules' },
  triage: { phase: 'understand', doing: 'Choosing a route for this change' },
  research: { phase: 'design', doing: 'Researching the open questions' },
  interview: { phase: 'design', doing: 'Asking about purpose, limits and success', you: 'Answer the questions in the chat.', maybe: true },
  spec: { phase: 'design', doing: 'Writing the spec' },
  'spec-review': { phase: 'design', doing: 'Waiting for your review of the spec', you: 'Read the spec, then answer the question in the chat.' },
  slice: { phase: 'design', doing: 'Splitting the work into tasks', you: 'Approve, merge or split the tasks in the chat.' },
  plan: { phase: 'build', doing: 'Planning the files and connection points', you: 'Check the files and connection points, then answer in the chat.', maybe: true },
  implement: { phase: 'build', doing: 'Writing code, tests first' },
  accept: { phase: 'build', doing: 'Checking each result against the request' },
  verify: { phase: 'check', doing: "Running the project's checks" },
  review: { phase: 'check', doing: 'Reviewing the change' },
  handoff: { phase: 'deliver', doing: 'Opening the pull request. Then you review and merge it.', you: 'Review and merge the pull request.' },
}

const ASK_IN_CHAT = 'Answer the question in the chat.'

export interface PaneStep {
  id: string
  label: string
  status: NodeStatus
  you: boolean
  note: string
}

export interface PanePhase {
  id: string
  label: string
  status: NodeStatus
  // Only the phase that holds the current stage lists its steps; the others fold into `summary`.
  open: boolean
  steps: PaneStep[]
  summary: string
  you: boolean
}

export interface PaneModel {
  title: string
  progress: string
  route: string | null
  card: { kind: 'now' | 'you' | 'idle'; heading: string; body: string; next: string | null }
  phases: PanePhase[]
  choices: string | null
  offRoute: string[]
}

function phaseStatus(steps: PaneStep[]): NodeStatus {
  const live = steps.find((st) => st.status === 'current' || st.status === 'waiting')
  if (live) return 'current'
  if (steps.every((st) => st.status === 'skipped')) return 'skipped'
  if (steps.every((st) => st.status === 'done' || st.status === 'skipped')) return 'done'
  return 'pending'
}

function joinOr(xs: string[]): string {
  return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`
}

export function paneModel(graph: Graph, state: StageState, skill: string): PaneModel {
  const routeLabel = graph.routes.find((r) => r.id === state.route)?.label ?? state.route
  // A stage that ran is drawn even when no route was announced (§9: stages are estimates).
  const drawn = graph.nodes.filter((n) => (state.route === null ? !n.routes : onRoute(n, state.route)) || n.id === state.stage || state.done.includes(n.id))
  // A phase the route skips entirely is named once ("Design"), otherwise the skipped stages are listed.
  const offRoute: string[] = []
  if (state.route !== null) {
    for (const p of PHASES) {
      const own = graph.nodes.filter((n) => (STAGE_INFO[n.id]?.phase ?? 'build') === p.id)
      const off = own.filter((n) => !drawn.includes(n))
      if (!off.length) continue
      if (off.length === own.length) offRoute.push(p.label[0] + p.label.slice(1).toLowerCase())
      else offRoute.push(...off.map((n) => n.label))
    }
  }
  const steps: PaneStep[] = drawn.map((n) => {
    const status = nodeStatus(graph, state, n)
    const label = n.label + (n.id === state.stage && state.uncertain ? ' ?' : '') + (n.id === graph.branch_after && routeLabel ? ` → ${routeLabel}` : '')
    return { id: n.id, label, status, you: Boolean(STAGE_INFO[n.id]?.you), note: status === 'skipped' ? 'skipped' : '' }
  })
  const phases: PanePhase[] = PHASES.map((p) => {
    const own = steps.filter((st) => (STAGE_INFO[st.id]?.phase ?? 'build') === p.id)
    const status = phaseStatus(own)
    const open = status === 'current' || (state.stage === null && p.id === 'understand')
    return { id: p.id, label: p.label, status, open, steps: own, summary: own.map((st) => st.label).join(', '), you: !open && own.some((st) => st.you && st.status === 'pending') }
  }).filter((p) => p.steps.length)
  const index = drawn.findIndex((n) => n.id === state.stage) + 1
  const progress = state.stage === null ? '' : routeLabel ? `${routeLabel} · step ${index} of ${drawn.length}` : `Route not chosen yet · step ${index}`
  const cur = steps.find((st) => st.id === state.stage)
  const info = state.stage ? STAGE_INFO[state.stage] : undefined
  // Before a route is chosen the next stage is not known yet; the choices under triage say what can come.
  const after = cur && state.route !== null ? steps.slice(steps.indexOf(cur) + 1).find((st) => st.status === 'pending') : undefined
  const asks = after?.you ? (STAGE_INFO[after.id]?.maybe ? ' · you may be asked' : ' · you will be asked') : ''
  const next = after ? `Next: ${after.label}${asks}` : null
  let card: PaneModel['card']
  if (!cur) card = { kind: 'idle', heading: 'Not started', body: `Run /${skill} <task> to start.`, next: null }
  else if (state.waiting) card = { kind: 'you', heading: `YOUR TURN · ${cur.label}`, body: info?.you && state.stage !== 'handoff' ? info.you : ASK_IN_CHAT, next }
  else card = { kind: 'now', heading: `Now · ${cur.label}`, body: `${info?.doing ?? 'Working'}${state.actor ? ` (${state.actor})` : ''}`, next }
  const choices = state.route === null && graph.routes.length ? `Next: ${joinOr(graph.routes.map((r) => r.label))}` : null
  return { title: `bake · ${state.project} · ${skill}`, progress, route: routeLabel ?? null, card, phases, choices, offRoute }
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const MARK: Record<NodeStatus, string> = { done: '✓', current: '●', waiting: '⏸', skipped: '–', pending: '○', 'off-route': ' ' }

export interface TermLine {
  text: string
  color?: string
  bold?: boolean
  dim?: boolean
}

const TERM_COLOR: Partial<Record<NodeStatus, string>> = { done: 'green', current: 'blue', waiting: 'yellow' }

function row(left: string, right: string, width: number): string {
  return right ? `${left.padEnd(width)}${right}` : left
}

export function renderLines(m: PaneModel): TermLine[] {
  const lines: TermLine[] = []
  lines.push({ text: m.title, bold: true })
  if (m.progress) lines.push({ text: m.progress, dim: true })
  lines.push({ text: '' })
  const mark = m.card.kind === 'you' ? '⏸' : m.card.kind === 'now' ? '●' : '○'
  const color = m.card.kind === 'you' ? 'yellow' : m.card.kind === 'now' ? 'blue' : undefined
  lines.push({ text: `${mark} ${m.card.heading}`, color, bold: true })
  lines.push({ text: `  ${m.card.body}` })
  if (m.card.next) lines.push({ text: `  ${m.card.next}`, dim: true })
  lines.push({ text: '' })
  for (const p of m.phases) {
    lines.push({ text: row(`  ${MARK[p.status]} ${p.label}`, p.you ? 'you' : '', 30), color: p.open ? 'blue' : TERM_COLOR[p.status], bold: p.open, dim: !p.open && p.status !== 'done' })
    if (!p.open) {
      lines.push({ text: `      ${p.summary}`, dim: true })
      continue
    }
    for (const st of p.steps) {
      const active = st.status === 'current' || st.status === 'waiting'
      lines.push({ text: row(`    ${MARK[st.status]} ${st.label}`, st.note || (st.you ? 'you' : ''), 30), color: TERM_COLOR[st.status], bold: active, dim: st.status === 'skipped' || st.status === 'pending' })
      if (st.id === 'triage' && m.choices) lines.push({ text: `      ${m.choices}`, dim: true })
    }
  }
  if (m.offRoute.length) lines.push({ text: `  Not on this route: ${m.offRoute.join(', ')}`, dim: true })
  return lines
}

// Desktop: a vertical stepper. Shapes carry the state as well as colour (done is a check, waiting is a
// pause sign), and text uses currentColor so it follows the light or dark theme.
const C = { done: '#2f9e6b', current: '#3b82f6', waiting: '#e09a2b', muted: '#8a919c', line: 'rgba(138,145,156,0.45)' }

function wrap(text: string, chars: number): string[] {
  const out: string[] = []
  let cur = ''
  for (const w of text.split(' ')) {
    if (cur && (cur + ' ' + w).length > chars) {
      out.push(cur)
      cur = w
    } else cur = cur ? cur + ' ' + w : w
  }
  if (cur) out.push(cur)
  return out
}

function marker(st: PaneStep, cx: number, cy: number): string {
  const r = 7
  switch (st.status) {
    case 'done':
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.done}"/><path d="M${cx - 3.2} ${cy + 0.2} l2.2 2.3 l4.2 -4.6" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    case 'current':
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.current}" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="3.2" fill="${C.current}"/>`
    case 'waiting':
      return `<circle cx="${cx}" cy="${cy}" r="${r + 1}" fill="${C.waiting}"/><rect x="${cx - 3}" y="${cy - 3.5}" width="2.2" height="7" rx="0.6" fill="#fff"/><rect x="${cx + 0.8}" y="${cy - 3.5}" width="2.2" height="7" rx="0.6" fill="#fff"/>`
    case 'skipped':
      return `<circle cx="${cx}" cy="${cy}" r="${r - 1}" fill="none" stroke="${C.muted}" stroke-dasharray="2 2"/><line x1="${cx - 3}" y1="${cy}" x2="${cx + 3}" y2="${cy}" stroke="${C.muted}" stroke-width="1.4"/>`
    default:
      return `<circle cx="${cx}" cy="${cy}" r="${r - 1}" fill="none" stroke="${C.muted}" stroke-width="1.4"/>`
  }
}

export function renderSvg(m: PaneModel, width = 360): string {
  const x = 14
  const parts: string[] = []
  let y = 20
  parts.push(`<text x="${x}" y="${y}" font-size="13" font-weight="600" fill="currentColor">${esc(m.title)}</text>`)
  y += 17
  if (m.progress) {
    parts.push(`<text x="${x}" y="${y}" font-size="11.5" fill="${C.muted}">${esc(m.progress)}</text>`)
    y += 14
  } else y -= 4

  // The card: what is happening now, or what the person must do.
  const accent = m.card.kind === 'you' ? C.waiting : m.card.kind === 'now' ? C.current : C.muted
  const cardW = width - x * 2
  const body = wrap(m.card.body, Math.max(24, Math.floor((cardW - 24) / 6.3)))
  const nextLines = m.card.next ? wrap(m.card.next, Math.max(24, Math.floor((cardW - 24) / 6.3))) : []
  const cardH = 30 + body.length * 15 + (nextLines.length ? 6 + nextLines.length * 14 : 0)
  const tint = m.card.kind === 'you' ? 'rgba(224,154,43,0.16)' : m.card.kind === 'now' ? 'rgba(59,130,246,0.12)' : 'rgba(138,145,156,0.10)'
  parts.push(`<rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" rx="8" fill="${tint}" stroke="${accent}" stroke-opacity="0.55"/>`)
  parts.push(`<rect x="${x}" y="${y}" width="4" height="${cardH}" rx="2" fill="${accent}"/>`)
  parts.push(`<text x="${x + 14}" y="${y + 19}" font-size="12.5" font-weight="700" fill="${m.card.kind === 'you' ? C.waiting : 'currentColor'}">${esc((m.card.kind === 'you' ? '⏸ ' : '') + m.card.heading)}</text>`)
  body.forEach((l, i) => parts.push(`<text x="${x + 14}" y="${y + 36 + i * 15}" font-size="11.5" fill="currentColor">${esc(l)}</text>`))
  nextLines.forEach((l, i) => parts.push(`<text x="${x + 14}" y="${y + 42 + body.length * 15 + i * 14}" font-size="11" fill="${C.muted}">${esc(l)}</text>`))
  y += cardH + 18

  // The stepper: one row per phase, the current phase opened into its steps, one line through every marker.
  const cx = x + 10
  const tops: number[] = []
  const rows: string[] = []
  const youPill = (cy: number, on: boolean): string => {
    const c = on ? C.waiting : C.muted
    return `<rect x="${width - x - 30}" y="${cy - 8}" width="30" height="16" rx="8" fill="${on ? 'rgba(224,154,43,0.18)' : 'none'}" stroke="${c}" stroke-width="1"/><text x="${width - x - 15}" y="${cy + 3.5}" font-size="10" text-anchor="middle" fill="${c}">you</text>`
  }
  for (const p of m.phases) {
    const cy = y + 8
    tops.push(cy)
    const headColor = p.open ? 'currentColor' : C.muted
    rows.push(`<g data-phase="${esc(p.id)}">${marker({ id: p.id, label: p.label, status: p.status, you: false, note: '' }, cx, cy)}`)
    rows.push(`<text x="${cx + 16}" y="${cy + 4}" font-size="11" font-weight="700" letter-spacing="0.8" fill="${headColor}">${esc(p.label)}</text>`)
    if (p.you) rows.push(youPill(cy, false))
    rows.push('</g>')
    y += 24
    if (!p.open) {
      for (const l of wrap(p.summary, Math.floor((width - cx - 30) / 6.2))) {
        rows.push(`<text x="${cx + 16}" y="${y}" font-size="11.5" fill="${C.muted}">${esc(l)}</text>`)
        y += 15
      }
      y += 8
      continue
    }
    for (const st of p.steps) {
      const sy = y + 6
      const active = st.status === 'current' || st.status === 'waiting'
      const color = st.status === 'skipped' || st.status === 'pending' ? C.muted : st.status === 'waiting' ? C.waiting : 'currentColor'
      rows.push(`<g data-step="${esc(st.id)}">${marker(st, cx + 22, sy)}`)
      rows.push(`<text x="${cx + 38}" y="${sy + 4}" font-size="12.5" fill="${color}"${active ? ' font-weight="700"' : ''}>${esc(st.label)}</text>`)
      if (st.note) rows.push(`<text x="${width - x}" y="${sy + 4}" font-size="11" text-anchor="end" fill="${C.muted}">${esc(st.note)}</text>`)
      else if (st.you) rows.push(youPill(sy, st.status === 'waiting'))
      rows.push('</g>')
      y += 24
      if (st.id === 'triage' && m.choices) {
        for (const l of wrap(m.choices, Math.floor((width - cx - 38 - x) / 5.9))) {
          rows.push(`<text x="${cx + 38}" y="${y}" font-size="11" fill="${C.muted}">${esc(l)}</text>`)
          y += 15
        }
        y += 1
      }
    }
    y += 6
  }
  if (tops.length > 1) parts.push(`<line x1="${cx}" y1="${tops[0]}" x2="${cx}" y2="${tops[tops.length - 1]}" stroke="${C.line}" stroke-width="1.5"/>`)
  parts.push(...rows)
  if (m.offRoute.length) {
    for (const l of wrap(`Not on this route: ${m.offRoute.join(', ')}`, Math.floor((width - x * 2) / 6))) {
      parts.push(`<text x="${x}" y="${y + 4}" font-size="11" fill="${C.muted}">${esc(l)}</text>`)
      y += 15
    }
  }
  const h = y + 10
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}" font-family="-apple-system, system-ui, sans-serif">${parts.join('')}</svg>`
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
