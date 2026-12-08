// HTML spec (main:D119): the line form a /bake spec takes as one HTML file, read into the same blocks and fields as
// the Markdown block form, and turned back into that Markdown form as text for agents. Pure: no node built-ins.
//
// A block is
//   <article class="block" id="D1"
//     data-by="가정"
//     data-status="proposed">
//   <h3>D1. title</h3>
//   ...body...
//   </article>
// one field per line, the last field line (or the start line when there is none) closing the tag with `>`.

export const BLOCK_START = /^\s*<article\s+class="block"\s+id="([DIAFRXOM])(\d+)"(\s*>)?\s*$/
export const FIELD_ATTR = /^\s+data-([a-z][a-z_-]*)="([^"]*)"(\s*>)?\s*$/
export const BLOCK_END = /^\s*<\/article>\s*$/

/** A spec file is HTML when it starts (after comments and blank space) with a doctype or an html tag. */
export function isHtmlSpec(text: string): boolean {
  return /^﻿?\s*(?:<!--[\s\S]*?-->\s*)*(?:<!doctype\s+html\b|<html\b)/i.test(text)
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

export function unescapeHtml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

/** The characters an attribute value or text must not hold raw. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const stripTags = (s: string) => s.replace(/<[^>]*>/g, ' ')
/** One line of visible text: tags removed, entities resolved, white space made single. */
export function inlineText(s: string): string {
  return unescapeHtml(stripTags(s)).replace(/\s+/g, ' ').trim()
}

/** The line index (0-based) of `<body`, or -1: lines up to it are the head. */
export function bodyLine(lines: string[]): number {
  return lines.findIndex((l) => /<body\b/i.test(l))
}

/**
 * The text a reference scan may read, one entry per line of `text`: lines in `<head>` and inside comments, tags
 * (also tags over several lines), `<style>`, `<script>` and attribute values are blank. Entities are resolved.
 */
export function visibleLines(text: string): string[] {
  const lines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l))
  const body = bodyLine(lines)
  const out: string[] = []
  // `raw`: inside <style> or <script> up to its end tag. `tag`: inside a start or end tag, quotes respected.
  let state: 'text' | 'tag' | 'comment' | 'raw' = 'text'
  let quote = ''
  let opened = ''
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    let vis = ''
    for (let k = 0; k < l.length; k++) {
      const ch = l[k]
      if (state === 'comment') {
        if (l.startsWith('-->', k)) { state = 'text'; k += 2 }
        continue
      }
      if (state === 'raw') {
        if (l.slice(k, k + opened.length + 2).toLowerCase() === `</${opened}`) { state = 'tag'; opened = ''; k += 1 }
        continue
      }
      if (state === 'tag') {
        if (quote) { if (ch === quote) quote = ''; continue }
        if (ch === '"' || ch === "'") { quote = ch; continue }
        if (ch === '>') { state = opened ? 'raw' : 'text'; vis += ' ' }
        continue
      }
      if (l.startsWith('<!--', k)) { state = 'comment'; k += 3; continue }
      const tag = ch === '<' ? /^<(\/?)([a-z][a-z0-9-]*|!)/i.exec(l.slice(k)) : null
      if (tag) {
        state = 'tag'
        quote = ''
        const name = tag[2].toLowerCase()
        opened = !tag[1] && (name === 'style' || name === 'script') ? name : ''
        continue
      }
      vis += ch
    }
    out.push(body >= 0 && i <= body ? '' : unescapeHtml(vis))
  }
  return out
}

/**
 * The HTML spec as Markdown-form text (D119 (5)): `<head>`, comments, style, script and SVG are dropped; a block
 * becomes `### <ID>. <title>` and its `- <field>: <value>` lines; headings, list items, table rows and paragraphs
 * become lines. Markdown text passes through unchanged.
 */
export function htmlToText(html: string): string {
  let s = html.replace(/\r\n/g, '\n')
  const body = /<body\b[^>]*>/i.exec(s)
  if (body) s = s.slice(body.index + body[0].length)
  s = s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(style|script|svg|head)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?(?:body|html)\b[^>]*>/gi, '')
  // A <pre> keeps its lines and indentation: it is set aside here and put back as a code fence at the end.
  const pres: string[] = []
  s = s.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre\s*>/gi, (_, body: string) => {
    pres.push(unescapeHtml(body.replace(/<[^>]*>/g, '')).replace(/^\n/, '').trimEnd())
    return `\n\n\u0000${pres.length - 1}\u0000\n\n`
  })
  // A block: the heading first, then one line per field (values stay escaped until the last step).
  s = s.replace(/<article\b([^>]*)>\s*(?:<h3\b[^>]*>([\s\S]*?)<\/h3\s*>)?/gi, (_, attrs: string, title: string | undefined) => {
    const fields = [...attrs.matchAll(/\sdata-([a-z][a-z_-]*)="([^"]*)"/g)].map((m) => `- ${m[1]}: ${m[2]}`)
    const head = title === undefined ? [] : [`### ${stripTags(title).replace(/\s+/g, ' ').trim()}`]
    return '\n\n' + [...head, ...fields].join('\n') + '\n\n'
  })
  s = s
    .replace(/<\/article\s*>/gi, '\n\n')
    .replace(/<h([1-6])\b[^>]*>/gi, (_, n: string) => `\n\n${'#'.repeat(Math.min(Number(n), 4))} `)
    .replace(/<\/h[1-6]\s*>/gi, '\n\n')
    .replace(/<(?:li|dt)\b[^>]*>/gi, '\n- ')
    .replace(/<dd\b[^>]*>/gi, '\n  ')
    .replace(/<figcaption\b[^>]*>/gi, '\n(그림) ')
    .replace(/<tr\b[^>]*>/gi, '\n|')
    .replace(/<\/t[hd]\s*>/gi, ' |')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:p|div|section|ul|ol|dl|details|summary|figure|table|thead|tbody|pre|blockquote)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
  s = unescapeHtml(s)
  const lines = s.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim())
  const out: string[] = []
  for (const l of lines) {
    if (!l && (!out.length || out[out.length - 1] === '')) continue
    const pre = /^\u0000(\d+)\u0000$/.exec(l)
    if (pre) out.push('```', ...pres[Number(pre[1])].split('\n'), '```')
    else out.push(l)
  }
  while (out.length && out[out.length - 1] === '') out.pop()
  return out.join('\n') + '\n'
}

/** The `<h1>` of an HTML spec, else its `<title>`, as one line; null when neither has text. */
export function htmlTitle(html: string): string | null {
  for (const re of [/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i, /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i]) {
    const m = re.exec(html)
    const t = m ? inlineText(m[1]) : ''
    if (t) return t
  }
  return null
}

/** The `data-evidence` line with its value replaced; the closing `>` stays. */
export function evidenceAttr(line: string, value: string): string {
  return line.replace(/(data-evidence=")[^"]*(")/, (_, a: string, b: string) => a + escapeHtml(value) + b)
}
