// SVG drawing for Desktop (D16, D21, D27; spec 2026-11-24-arch-restructure D10): the pane model as a vertical stepper
// and the floor lines as text. This file adds shapes, colour, widths and escaping; every word comes from lib/view.

import type { NodeStatus, PaneModel } from '../view/pane.ts'
import { offRouteText, YOU_TAG } from '../view/pane.ts'
import type { FloorModel } from '../view/floor.ts'
import { clip, renderFloorLines } from './term.ts'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// Every text uses currentColor, so it keeps the theme's contrast in light and dark; secondary text is the same
// colour at lower opacity, never below 0.66 (about 4.5:1 on white), so small text stays readable. Colour marks only
// the shapes, and each state also has its own shape (check, ring, pause sign, circle) and word.
// D128 (design): one type scale for the pane. Sizes are px at 1x; line heights give each line room to read.
const C = { done: '#1f9d63', current: '#2f6fec', waiting: '#d97706', muted: '#8a919c', line: 'rgba(138,145,156,0.35)' }
// The remote surfaces draw an Svg as an image, where currentColor is black whatever the theme, so the text vanished
// on a dark pane. The SVG sets its own color for each color scheme; every currentColor below follows it.
const THEME = '<style>svg{color:#1f2328}@media (prefers-color-scheme: dark){svg{color:#e8eaed}}</style>'
const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, 'Segoe UI', sans-serif"
const MONO = "ui-monospace, 'SF Mono', Menlo, monospace"
const SOFT = 'fill="currentColor" fill-opacity="0.68"'
const FAINT = 'fill="currentColor" fill-opacity="0.66"'
const T = { title: 14, branch: 11.5, heading: 15, body: 13.5, soft: 12.5, context: 12.5, phase: 13.5, step: 13.5, note: 12, pill: 11 }
const MONO_CHAR = 0.6

// A glyph's width as a share of the font size, close to the system UI font: Hangul, kana and CJK take a full em,
// capitals and wide marks a little more than the average, thin letters and punctuation about a third. Wrapping by
// this, not by letter count, keeps a Korean decision title inside the card.
function em(ch: string): number {
  const c = ch.codePointAt(0) ?? 0
  if ((c >= 0x1100 && c <= 0x11ff) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xff60)) return 1
  if (/[iljtf.,:;'!|() \[\]·]/.test(ch)) return 0.3
  if (/[mwMW@%]/.test(ch)) return 0.82
  if (/[A-Z0-9#&?]/.test(ch)) return 0.62
  return 0.52
}

export function measure(text: string, size: number): number {
  let w = 0
  for (const ch of text) w += em(ch)
  return w * size
}

// Words onto lines no wider than width px.
function wrapPx(text: string, width: number, size: number): string[] {
  const out: string[] = []
  let cur = ''
  for (const w of text.split(' ')) {
    const next = cur ? cur + ' ' + w : w
    if (cur && measure(next, size) > width) {
      out.push(cur)
      cur = w
    } else cur = next
  }
  if (cur) out.push(cur)
  return out.flatMap((l) => (measure(l, size) > width ? [fit(l, width, size)] : [l]))
}

// One line no wider than width px, with … when cut.
function fit(text: string, width: number, size: number): string {
  if (measure(text, size) <= width) return text
  const cs = [...text]
  let w = measure('…', size)
  let n = 0
  while (n < cs.length && w + em(cs[n]) * size <= width) w += em(cs[n++]) * size
  return cs.slice(0, Math.max(1, n)).join('') + '…'
}

function marker(status: NodeStatus, cx: number, cy: number, r = 8): string {
  switch (status) {
    case 'done':
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.done}"/><path d="M${cx - r * 0.42} ${cy + 0.2} l${r * 0.28} ${r * 0.3} l${r * 0.52} -${r * 0.58}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    case 'current':
      return `<circle cx="${cx}" cy="${cy}" r="${r - 1}" fill="none" stroke="${C.current}" stroke-width="2.2"/><circle cx="${cx}" cy="${cy}" r="${r * 0.42}" fill="${C.current}"/>`
    case 'waiting':
      return `<circle cx="${cx}" cy="${cy}" r="${r + 0.5}" fill="${C.waiting}"/><rect x="${cx - r * 0.4}" y="${cy - r * 0.45}" width="${r * 0.27}" height="${r * 0.9}" rx="0.8" fill="#fff"/><rect x="${cx + r * 0.13}" y="${cy - r * 0.45}" width="${r * 0.27}" height="${r * 0.9}" rx="0.8" fill="#fff"/>`
    default:
      return `<circle cx="${cx}" cy="${cy}" r="${r - 1.5}" fill="none" stroke="${C.muted}" stroke-width="1.6"/>`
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
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 ${top} ${width} ${h}" font-family="${FONT}" text-rendering="optimizeLegibility">${THEME}${parts.join('')}</svg>`
}

// The card's look by whose turn it is. Amber is the person's turn only (D128 D3); the agent's turn is a calm blue.
const CARD = {
  you: { fill: 'rgba(217,119,6,0.10)', stroke: 'rgba(217,119,6,0.45)', mark: 'waiting' as NodeStatus },
  now: { fill: 'rgba(47,111,236,0.07)', stroke: 'rgba(47,111,236,0.28)', mark: 'current' as NodeStatus },
  idle: { fill: 'rgba(138,145,156,0.08)', stroke: 'rgba(138,145,156,0.32)', mark: 'pending' as NodeStatus },
}

function drawSvg(m: PaneModel, width: number): { parts: string[]; h: number; cut: number } {
  const x = 16
  const inner = width - x * 2
  const parts: string[] = []
  const text = (tx: number, ty: number, size: number, body: string, extra = '') =>
    `<text x="${tx}" y="${ty}" font-size="${size}" ${extra.includes('fill-opacity') ? '' : 'fill="currentColor" '}${extra}>${esc(body)}</text>`
  let y = 24
  parts.push(text(x, y, T.title, fit(m.title, inner, T.title), 'font-weight="600"'))
  // D121: the branch under the title, as a small code chip.
  if (m.branch) {
    const label = clip(m.branch, Math.floor((inner - 16) / (T.branch * MONO_CHAR)))
    const bw = Math.ceil(label.length * T.branch * MONO_CHAR) + 16
    y += 10
    parts.push(`<rect x="${x}" y="${y}" width="${bw}" height="20" rx="6" fill="currentColor" fill-opacity="0.07"/>`)
    parts.push(text(x + 8, y + 14, T.branch, label, `font-family="${MONO}" ${SOFT}`))
    y += 20
  }
  y += 14

  // D128 D1, D3: the card says the one thing now, with the same mark as its stage in front.
  const look = CARD[m.card.kind]
  const pad = 14
  const tx = x + pad + 30
  const textW = inner - (tx - x) - pad
  const head = wrapPx(m.card.heading, textW, T.heading)
  // D128 D10: a picture has no buttons, so the spec button is the mod's, between the picture's halves.
  const bodyLines = m.card.lines.flatMap((l) => wrapPx(l, textW, T.body))
  const softLines = [m.card.check, m.card.next].filter((l): l is string => Boolean(l)).flatMap((l) => wrapPx(l, textW, T.soft))
  const cardH = pad + head.length * 21 + (bodyLines.length ? 4 + bodyLines.length * 19 : 0) + (softLines.length ? 8 + softLines.length * 17 : 0) + pad - 2
  parts.push(`<rect x="${x}" y="${y}" width="${inner}" height="${cardH}" rx="12" fill="${look.fill}" stroke="${look.stroke}"/>`)
  parts.push(marker(look.mark, x + pad + 11, y + pad + 10, 10))
  let cy = y + pad + 15
  for (const l of head) {
    parts.push(text(tx, cy, T.heading, l, 'font-weight="650"'))
    cy += 21
  }
  if (bodyLines.length) cy += 4
  for (const l of bodyLines) {
    parts.push(text(tx, cy, T.body, l, 'fill="currentColor" fill-opacity="0.86"'))
    cy += 19
  }
  if (softLines.length) cy += 8
  for (const l of softLines) {
    parts.push(text(tx, cy, T.soft, l, SOFT))
    cy += 17
  }
  y += cardH
  // D128 D4: the task, where on the route and whose it is. It wraps rather than cut, so the route name stays whole.
  if (m.context) {
    y += 5
    for (const l of wrapPx(m.context, inner - 2, T.context)) {
      y += 17
      parts.push(text(x + 2, y, T.context, l, SOFT))
    }
  }
  const cut = y + 10
  y += 22

  // The stepper: one row per phase, the current phase opened into its steps, one line through every marker.
  const mx = x + 11
  const pill = { w: 38, h: 18 }
  const tops: number[] = []
  const rows: string[] = []
  const youPill = (py: number, on: boolean): string => {
    const px = width - x - pill.w
    const box = on
      ? `<rect x="${px}" y="${py - pill.h / 2}" width="${pill.w}" height="${pill.h}" rx="9" fill="rgba(217,119,6,0.16)" stroke="${C.waiting}"/>`
      : `<rect x="${px}" y="${py - pill.h / 2}" width="${pill.w}" height="${pill.h}" rx="9" fill="none" stroke="currentColor" stroke-opacity="0.3"/>`
    return box + text(px + pill.w / 2, py + 4, T.pill, YOU_TAG, `text-anchor="middle" font-weight="600"${on ? '' : ' fill-opacity="0.72" fill="currentColor"'}`)
  }
  for (const p of m.phases) {
    const py = y + 10
    tops.push(py)
    const look = p.status === 'current' ? 'font-weight="650"' : `font-weight="600" ${FAINT}`
    rows.push(`<g data-phase="${esc(p.id)}">${marker(p.status, mx, py)}${text(mx + 20, py + 5, T.phase, p.label, look)}`)
    if (p.you) rows.push(youPill(py, false))
    rows.push('</g>')
    y += 30
    if (!p.open) continue
    for (const st of p.steps) {
      const sy = y + 8
      const on = st.status === 'current' || st.status === 'waiting'
      const right = st.note ? measure(st.note, T.note) + 10 : st.you ? pill.w + 10 : 0
      const lx = mx + 46
      const label = fit(st.label, width - x - lx - right, T.step)
      rows.push(`<g data-step="${esc(st.id)}">${marker(st.status, mx + 26, sy, 7)}`)
      rows.push(text(lx, sy + 5, T.step, label, on ? 'font-weight="650"' : st.status === 'done' ? 'fill="currentColor" fill-opacity="0.86"' : FAINT))
      if (st.note) rows.push(text(width - x, sy + 4, T.note, st.note, `text-anchor="end" ${FAINT}`))
      else if (st.you) rows.push(youPill(sy, st.status === 'waiting'))
      rows.push('</g>')
      y += 28
      if (st.id === 'triage' && m.choices) {
        for (const l of wrapPx(m.choices, width - lx - x, T.soft)) {
          rows.push(text(lx, y + 2, T.soft, l, SOFT))
          y += 17
        }
        y += 2
      }
    }
    y += 6
  }
  if (tops.length > 1) parts.push(`<line x1="${mx}" y1="${tops[0]}" x2="${mx}" y2="${tops[tops.length - 1]}" stroke="${C.line}" stroke-width="2" stroke-linecap="round"/>`)
  parts.push(...rows)
  const off = offRouteText(m)
  if (off) {
    y += 4
    for (const l of wrapPx(off, inner, T.soft)) {
      parts.push(text(x + 2, y + 4, T.soft, l, SOFT))
      y += 17
    }
  }
  return { parts, h: y + 14, cut }
}

export function renderFloorSvg(f: FloorModel, width = 420): string {
  // The floor lines with the pane's type and contrast rules: text in the theme colour (a yellow or blue line of text
  // is hard to read on a light pane), colour only on the leading mark, and a gap before each header.
  const colorOf = (c?: string): string | null =>
    c === 'blue' ? C.current : c === 'yellow' ? C.waiting : c === 'green' ? C.done : null
  const x = 16
  let y = 8
  const rows: string[] = []
  renderFloorLines(f).forEach((l, i) => {
    // The terminal indents with spaces, which an SVG text drops: a header has none, an entry two, its detail four.
    const [, pad, body] = /^( *)(.*)$/su.exec(l.text)!
    const header = pad.length === 0
    y += header && i > 0 ? 30 : l.dim ? 19 : 23
    const lx = header ? x : pad.length >= 4 ? x + 18 : x
    const color = colorOf(l.color)
    const size = l.dim ? T.soft : T.body
    const lead = /^(\S)\s(.*)$/su.exec(fit(body, width - lx - x, size * (l.bold ? 1.05 : 1)))
    const style = l.dim ? SOFT : 'fill="currentColor"'
    const weight = l.bold ? ' font-weight="600"' : ''
    const words =
      color && lead && !/[\p{L}\p{N}]/u.test(lead[1])
        ? `<tspan fill="${color}" fill-opacity="1" font-weight="700">${esc(lead[1])}</tspan> ${esc(lead[2])}`
        : esc(fit(body, width - lx - x, size * (l.bold ? 1.05 : 1)))
    rows.push(`<text x="${lx}" y="${y}" font-size="${size}" ${style}${weight}>${words}</text>`)
  })
  const h = y + 14
  return svgDoc(width, 0, h, rows)
}
