// Terminal drawing (D16, D21, D27; spec 2026-11-24-arch-restructure D10): the view models as styled lines. This file
// adds marks, indents, colour, width and wrapping; every word comes from lib/view.

import type { NodeStatus, PaneModel } from '../view/pane.ts'
import { offRouteText, YOU_TAG } from '../view/pane.ts'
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
  // main:D122: the branch line, so the mod can put the VS Code button beside it.
  role?: 'branch'
}

const MARK: Record<NodeStatus, string> = { done: '✓', current: '●', waiting: '⏸', skipped: '–', pending: '○', 'off-route': ' ' }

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
  push(lines, cols, { text: m.title, bold: true })
  // D121: the branch under the title, cut to the pane width.
  if (m.branch) lines.push({ text: clip(m.branch, cols), dim: true, role: 'branch' })
  // D54: the spec line is never wrapped; a long title is cut to the pane width.
  if (m.spec) lines.push({ text: clip(m.spec, cols) })
  if (m.task) push(lines, cols, { text: m.task })
  if (m.elsewhere) push(lines, cols, { text: m.elsewhere, color: 'yellow' })
  if (m.progress) push(lines, cols, { text: m.progress, dim: true })
  lines.push({ text: '' })
  const mark = m.card.kind === 'you' ? '⏸' : m.card.kind === 'now' ? '●' : '○'
  const color = m.card.kind === 'you' ? 'yellow' : m.card.kind === 'now' ? 'blue' : undefined
  push(lines, cols, { text: `${mark} ${m.card.heading}`, color, bold: true })
  push(lines, cols, { text: `  ${m.card.body}` })
  if (m.card.next) push(lines, cols, { text: `  ${m.card.next}`, dim: true })
  lines.push({ text: '' })
  for (const p of m.phases) {
    const active = p.status === 'current'
    for (const t of row(`  ${MARK[p.status]} ${p.label}`, p.you ? YOU_TAG : '', cols)) lines.push({ text: t, color: TERM_COLOR[p.status], bold: active, dim: !active && p.status !== 'done' })
    if (!p.open) {
      push(lines, cols, { text: `      ${p.summary}`, dim: true })
      continue
    }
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
      const buttons = i.actions.filter((a) => a === 'open' || a === 'reveal' || a === 'finder').map((a) => actionLabel(a, true))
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
