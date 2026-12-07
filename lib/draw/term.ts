// Terminal drawing (D16, D21, D27; spec 2026-11-24-arch-restructure D10): the view models as styled lines. This file
// adds marks, indents, colour, width and wrapping; every word comes from lib/view.

import type { NodeStatus, PaneInbox, PaneModel, PaneSpecLink } from '../view/pane.ts'
import { CARD_LINES, offRouteText, YOU_TAG } from '../view/pane.ts'
import type { ProgressSummary } from '../view/summary.ts'
import { summaryText } from '../view/summary.ts'
import type { FileGroup } from '../view/files.ts'
import { actionLabel, MISSING_NOTE } from '../view/files.ts'
import type { FloorModel, FloorRow } from '../view/floor.ts'
import { floorRows } from '../view/floor.ts'
import { resourceChip } from './chip.ts'

export interface TermLine {
  text: string
  color?: string
  bold?: boolean
  dim?: boolean
  // main:D122: the branch line, so the mod can put the VS Code button beside it. D128 D7: the spec button line, which
  // the mod draws as a Link.
  role?: 'branch' | 'spec' | 'inbox'
}

// D128 D6: three shapes (past, now, left); the person's turn pauses the now shape, and a skipped step is a left one
// with `skipped` beside it.
const MARK: Record<NodeStatus, string> = { done: '✓', current: '●', waiting: '⏸', skipped: '○', pending: '○', 'off-route': ' ' }

const TERM_COLOR: Partial<Record<NodeStatus, string>> = { done: 'green', current: 'blue', waiting: 'yellow' }

export function wrap(text: string, chars: number): string[] {
  const out: string[] = []
  let cur = ''
  for (const w of text.split(' ')) {
    if (cur && [...(cur + ' ' + w)].length > chars) {
      out.push(cur)
      cur = w
    } else cur = cur ? cur + ' ' + w : w
  }
  if (cur) out.push(cur)
  return out
}

export function clip(text: string, chars: number): string {
  const cs = [...text]
  return cs.length <= chars ? text : cs.slice(0, Math.max(1, chars - 1)).join('') + '…'
}

// One logical line, wrapped to the pane width; continuation lines keep the first line's indent.
function push(lines: TermLine[], cols: number, line: TermLine): void {
  const indent = /^ */.exec(line.text)![0]
  const parts = wrap(line.text.slice(indent.length), Math.max(12, cols - indent.length))
  for (const part of parts) lines.push({ ...line, text: indent + part })
}

// Left part, then the right column ("you", "skipped") after at least two spaces, or on its own line.
function row(left: string, right: string, cols: number): string[] {
  if (!right) return [left]
  const width = Math.max(30, [...left].length + 2)
  if (width + right.length <= cols) return [left.padEnd(width) + right]
  return [clip(left, cols - right.length - 2).padEnd(cols - right.length) + right]
}

export function renderLines(m: PaneModel, cols = 48): TermLine[] {
  const lines: TermLine[] = []
  // D128 I1: every line above the stages is one line, cut to the pane width, so their count is fixed.
  const one = (line: TermLine) => lines.push({ ...line, text: clip(line.text, cols) })
  one({ text: m.title, bold: true })
  // D121: the branch under the title.
  if (m.branch) one({ text: m.branch, dim: true, role: 'branch' })
  lines.push({ text: '' })
  // D128 D1, D3: the one thing now. Yellow is the person's turn only.
  const mark = m.card.kind === 'you' ? '⏸' : m.card.kind === 'now' ? '●' : '○'
  // The one thing is never cut: it wraps, and each extra line it takes drops one card line from the end instead.
  const heading = wrap(`${mark} ${m.card.heading}`, Math.max(12, cols)).map((l, i) => (i ? '  ' + l : l))
  for (const l of heading) lines.push({ text: l, bold: true, ...(m.card.kind === 'you' ? { color: 'yellow' } : {}) })
  // Each line under the heading with the order it goes in when they do not all fit (lower goes first).
  type Slot = TermLine & { keep: number }
  const body: Slot[] = [
    ...m.card.lines.map((l, i) => ({ text: `  ${l}`, keep: 40 - i })),
    // The spec button is what the person presses, so it is the last card line to go.
    ...(m.card.spec ? [{ text: `  ${specButtonText(m.card.spec)}`, role: 'spec' as const, keep: 60 }] : []),
    ...(m.card.check ? [{ text: `  ${m.card.check}`, dim: true, keep: 20 }] : []),
    ...(m.card.next ? [{ text: `  ${m.card.next}`, dim: true, keep: 10 }] : []),
  ]
  const inbox: Slot[] = inboxLines(m.inbox)
  // D128 I1: the card lines and the inbox lines share the room under the heading.
  const all = [...body, ...inbox]
  const room = Math.max(0, CARD_LINES - heading.length)
  while (all.length > room) all.splice(all.indexOf(all.reduce((a, b) => (b.keep < a.keep ? b : a))), 1)
  const strip = ({ keep: _keep, ...l }: Slot): TermLine => l
  for (const l of body) if (all.includes(l)) one(strip(l))
  if (m.context) one({ text: m.context, dim: true })
  for (const l of inbox) if (all.includes(l)) one(strip(l))
  lines.push({ text: '' })
  for (const p of m.phases) {
    const active = p.status === 'current'
    for (const t of row(`  ${MARK[p.status]} ${p.label}`, p.you ? YOU_TAG : '', cols)) lines.push({ text: t, color: TERM_COLOR[p.status], bold: active, dim: !active && p.status !== 'done' })
    if (!p.open) continue
    for (const st of p.steps) {
      const on = st.status === 'current' || st.status === 'waiting'
      for (const t of row(`    ${MARK[st.status]} ${st.label}`, st.note || (st.you ? YOU_TAG : ''), cols)) {
        lines.push({ text: t, color: TERM_COLOR[st.status], bold: on, dim: st.status === 'skipped' || st.status === 'pending' })
      }
      if (st.id === 'triage' && m.choices) push(lines, cols, { text: `      ${m.choices}`, dim: true })
    }
  }
  const off = offRouteText(m)
  if (off) push(lines, cols, { text: `  ${off}`, dim: true })
  return lines
}

// D128 D8: the inbox under the context line. Open: a header with the count, the first item as the person's (yellow)
// line, and how many more wait on the floor. Folded under a person's-turn card: one line, which opens the first item.
// When room is short the folded line outlasts the card's second line (the recommendation is one press away in the
// spec, the inbox item is nowhere else on the pane), and the count of more outlasts the `Then` line.
function inboxLines(b: PaneInbox | null): (TermLine & { keep: number })[] {
  if (!b) return []
  if (b.folded) return [{ text: `  Waiting for you · ${b.count} in the inbox`, role: 'inbox', keep: 39.5 }]
  const more = b.count - 1
  return [
    { text: `Waiting for you · ${b.count}`, bold: true, keep: 50 },
    { text: `  ▸ ${b.title}`, color: 'yellow', bold: true, role: 'inbox', keep: 70 },
    ...(more > 0 ? [{ text: `  + ${more} more on the floor (/bake-floor)`, dim: true, keep: 15 }] : []),
  ]
}

// The inbox lines alone, for a picture (it has no lines budget: the mod draws them under it).
export function renderInboxLines(b: PaneInbox | null): TermLine[] {
  return inboxLines(b).map(({ keep: _keep, ...l }) => l)
}

// D128 D7: the spec button's text: the file kind as a badge, then what a press does.
export function specButtonText(s: PaneSpecLink): string {
  return `[${s.html ? 'HTML' : 'MD'}] ${s.label}`
}

// Two lines: what stage and whose turn (bold, a mark in front), then where on the route and which task (dim).
export function summaryLines(s: ProgressSummary, opts: { project: boolean }): TermLine[] {
  const { head, sub } = summaryText(s, opts)
  return [headLine(s, head), { text: sub, dim: true }]
}

function headLine(s: ProgressSummary, head: string): TermLine {
  return s.turn ? { text: `⏸ ${head}`, bold: true, color: 'yellow' } : { text: `${s.stage === null ? '○' : '●'} ${head}`, bold: true }
}

// D14: the terminal Files rows. A header with its count, then `● ✓ BADGE name · meta · not yet  [Open] [Reveal]`.
// Copy is the name press there, so only the open actions become text buttons.
export function renderFilesLines(groups: FileGroup[]): TermLine[] {
  const lines: TermLine[] = []
  for (const g of groups) {
    lines.push({ text: `${g.title} · ${g.count}`, bold: true })
    for (const i of g.items) {
      const chip = resourceChip(i.resource)
      const mark = (i.current ? '● ' : '') + (i.done ? '✓ ' : '')
      const buttons = i.actions.filter((a) => a === 'open' || a === 'reveal' || a === 'finder').map((a) => actionLabel(a, true, i.resource))
      const text = `  ${mark}${chip.badge} ${chip.title}${chip.meta ? ' · ' + chip.meta : ''}${i.missing ? ' · ' + MISSING_NOTE : ''}${buttons.length ? '  ' + buttons.join(' ') : ''}`
      lines.push({ text, ...(i.current ? { bold: true } : {}), ...(i.missing ? { dim: true } : {}), ...(i.done ? { color: 'green' } : {}) })
    }
  }
  return lines
}

// A floor line, with the view row it draws: the mod makes a `task` row and an `item` row a button.
export interface FloorLine extends TermLine {
  row: FloorRow
}

function floorStyle(r: FloorRow): TermLine {
  switch (r.kind) {
    case 'title':
    case 'inbox':
      return { text: r.text, bold: true }
    case 'none':
      return { text: '  ' + r.text, dim: true }
    case 'task': {
      const head = headLine(r.summary, r.text)
      return { ...head, text: '  ' + head.text }
    }
    case 'task-sub':
      return { text: '    ' + r.text, dim: true }
    case 'item':
      return r.item.blocking ? { text: `  ! ${r.text}`, color: 'yellow', bold: true } : { text: `  · ${r.text}` }
  }
}

export function renderFloorLines(f: FloorModel): FloorLine[] {
  return floorRows(f).map((row) => ({ ...floorStyle(row), row }))
}
