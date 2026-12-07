// SVG drawing for Desktop (D16, D21, D27; spec 2026-11-24-arch-restructure D10): the pane model as a vertical stepper
// and the floor lines as text. This file adds shapes, colour, widths and escaping; every word comes from lib/view.

import type { NodeStatus, PaneModel } from '../view/pane.ts'
import { offRouteText, YOU_TAG } from '../view/pane.ts'
import type { FloorModel } from '../view/floor.ts'
import { clip, renderFloorLines, wrap } from './term.ts'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// Every text uses currentColor, so it keeps the theme's contrast in light and dark; secondary text is the same
// colour at lower opacity. Colour marks only the shapes, and each state also has its own shape (check, ring,
// pause sign, dashed circle) and word.
const C = { done: '#2f9e6b', current: '#3b82f6', waiting: '#c27803', muted: '#8a919c', line: 'rgba(138,145,156,0.45)' }
// The remote surfaces draw an Svg as an image, where currentColor is black whatever the theme, so the text vanished
// on a dark pane. The SVG sets its own color for each color scheme; every currentColor below follows it.
const THEME = '<style>svg{color:#1f2328}@media (prefers-color-scheme: dark){svg{color:#e6e6e6}}</style>'
const SOFT = 'fill="currentColor" fill-opacity="0.66"'
const CHAR = 0.56 // average glyph width as a share of the font size, for wrapping and shortening

function fit(text: string, width: number, size: number): string {
  return clip(text, Math.floor(width / (size * CHAR)))
}

function marker(status: NodeStatus, cx: number, cy: number): string {
  const r = 7
  switch (status) {
    case 'done':
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.done}"/><path d="M${cx - 3.2} ${cy + 0.2} l2.2 2.3 l4.2 -4.6" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    case 'current':
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.current}" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="3.2" fill="${C.current}"/>`
    case 'waiting':
      return `<circle cx="${cx}" cy="${cy}" r="${r + 1}" fill="${C.waiting}"/><rect x="${cx - 3}" y="${cy - 3.5}" width="2.2" height="7" rx="0.6" fill="#fff"/><rect x="${cx + 0.8}" y="${cy - 3.5}" width="2.2" height="7" rx="0.6" fill="#fff"/>`
    default:
      return `<circle cx="${cx}" cy="${cy}" r="${r - 1}" fill="none" stroke="${C.muted}" stroke-width="1.4"/>`
  }
}

export function renderSvg(m: PaneModel, width = 360): string {
  const d = drawSvg(m, width)
  return svgDoc(width, 0, d.h, d.parts)
}

// D128 D8, D10: the picture in two, cut under the context line, so the mod can put the spec button and the inbox
// between them in the terminal's order. Both halves draw the same parts through their own viewBox.
export function renderSvgSplit(m: PaneModel, width = 360): { head: string; stages: string } {
  const d = drawSvg(m, width)
  return { head: svgDoc(width, 0, d.cut, d.parts), stages: svgDoc(width, d.cut, d.h - d.cut, d.parts) }
}

function svgDoc(width: number, top: number, h: number, parts: string[]): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 ${top} ${width} ${h}" font-family="-apple-system, system-ui, sans-serif">${THEME}${parts.join('')}</svg>`
}

function drawSvg(m: PaneModel, width: number): { parts: string[]; h: number; cut: number } {
  const x = 14
  const inner = width - x * 2
  const parts: string[] = []
  const text = (tx: number, ty: number, size: number, body: string, extra = '') =>
    `<text x="${tx}" y="${ty}" font-size="${size}" ${extra.includes('fill-opacity') ? '' : 'fill="currentColor" '}${extra}>${esc(body)}</text>`
  let y = 20
  parts.push(text(x, y, 13, fit(m.title, inner, 13), 'font-weight="600"'))
  y += 17
  // D121: the branch under the title.
  if (m.branch) {
    parts.push(text(x, y, 12, fit(m.branch, inner, 12), SOFT))
    y += 16
  }
  y += 2

  // D128 D1, D3: the card says the one thing now. Yellow is the person's turn only; the agent's turn is grey.
  const accent = m.card.kind === 'you' ? C.waiting : C.muted
  const textW = inner - 24
  const heading = (m.card.kind === 'you' ? '⏸ ' : '') + m.card.heading
  // D128 D10: a picture has no buttons, so the spec button is the mod's, under the picture.
  const body = m.card.lines
  const soft = [m.card.check, m.card.next].filter((l): l is string => Boolean(l))
  // On a picture nothing is cut: the card lines wrap.
  const head = wrap(heading, Math.floor(textW / (12.5 * CHAR)))
  const bodyLines = body.flatMap((l) => wrap(l, Math.floor(textW / (11.5 * CHAR))))
  const softLines = soft.flatMap((l) => wrap(l, Math.floor(textW / (11 * CHAR))))
  const cardH = 14 + head.length * 16 + bodyLines.length * 15 + (softLines.length ? 4 + softLines.length * 14 : 0) + 6
  const tint = m.card.kind === 'you' ? 'rgba(194,120,3,0.14)' : 'rgba(138,145,156,0.10)'
  parts.push(`<rect x="${x}" y="${y}" width="${inner}" height="${cardH}" rx="8" fill="${tint}" stroke="${accent}" stroke-opacity="0.6"/>`)
  parts.push(`<rect x="${x}" y="${y}" width="${m.card.kind === 'you' ? 6 : 4}" height="${cardH}" rx="2" fill="${accent}"/>`)
  let cy = y + 19
  for (const l of head) {
    parts.push(text(x + 16, cy, 12.5, l, 'font-weight="700"'))
    cy += 16
  }
  for (const l of bodyLines) {
    parts.push(text(x + 16, cy + 1, 11.5, l))
    cy += 15
  }
  if (softLines.length) cy += 4
  for (const l of softLines) {
    parts.push(text(x + 16, cy + 1, 11, l, SOFT))
    cy += 14
  }
  y += cardH + 6
  // D128 D4: the task, where on the route and whose it is, in one line.
  if (m.context) {
    y += 12
    parts.push(text(x, y, 11.5, fit(m.context, inner, 11.5), SOFT))
  }
  const cut = y + 8
  y += 18

  // The stepper: one row per phase, the current phase opened into its steps, one line through every marker.
  const mx = x + 10
  const pill = 34
  const tops: number[] = []
  const rows: string[] = []
  const youPill = (py: number, on: boolean): string => {
    const c = on ? C.waiting : C.muted
    return `<rect x="${width - x - pill}" y="${py - 8}" width="${pill}" height="16" rx="8" fill="${on ? 'rgba(194,120,3,0.16)' : 'none'}" stroke="${c}" stroke-width="1"/>${text(width - x - pill / 2, py + 3.5, 10, YOU_TAG, `text-anchor="middle"${on ? ' font-weight="700"' : ''}`)}`
  }
  for (const p of m.phases) {
    const py = y + 8
    tops.push(py)
    const head = p.status === 'current' ? 'font-weight="700" letter-spacing="0.8"' : `font-weight="700" letter-spacing="0.8" ${SOFT}`
    rows.push(`<g data-phase="${esc(p.id)}">${marker(p.status, mx, py)}${text(mx + 16, py + 4, 11, p.label, head)}`)
    if (p.you) rows.push(youPill(py, false))
    rows.push('</g>')
    y += 24
    if (!p.open) continue
    for (const st of p.steps) {
      const sy = y + 6
      const on = st.status === 'current' || st.status === 'waiting'
      const right = st.note ? st.note.length * 11 * CHAR + 8 : st.you ? pill + 8 : 0
      const lx = mx + 38
      const label = fit(st.label, width - x - lx - right, 12.5)
      rows.push(`<g data-step="${esc(st.id)}">${marker(st.status, mx + 22, sy)}`)
      rows.push(text(lx, sy + 4, 12.5, label, on ? 'font-weight="700"' : st.status === 'skipped' || st.status === 'pending' ? SOFT : ''))
      if (st.note) rows.push(text(width - x, sy + 4, 11, st.note, `text-anchor="end" ${SOFT}`))
      else if (st.you) rows.push(youPill(sy, st.status === 'waiting'))
      rows.push('</g>')
      y += 24
      if (st.id === 'triage' && m.choices) {
        for (const l of wrap(m.choices, Math.floor((width - lx - x) / (11 * CHAR)))) {
          rows.push(text(lx, y, 11, l, SOFT))
          y += 15
        }
        y += 1
      }
    }
    y += 6
  }
  if (tops.length > 1) parts.push(`<line x1="${mx}" y1="${tops[0]}" x2="${mx}" y2="${tops[tops.length - 1]}" stroke="${C.line}" stroke-width="1.5"/>`)
  parts.push(...rows)
  const off = offRouteText(m)
  if (off) {
    for (const l of wrap(off, Math.floor(inner / (11 * CHAR)))) {
      parts.push(text(x, y + 4, 11, l, SOFT))
      y += 15
    }
  }
  return { parts, h: y + 10, cut }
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
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}" font-family="-apple-system, system-ui, sans-serif">${THEME}${rows.join('')}</svg>`
}
