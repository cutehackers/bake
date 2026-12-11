import { FIELD_ORDER } from '../../specblocks.ts'
import type { Block } from '../../specblocks.ts'
import { escapeHtml } from '../../spechtml.ts'

export interface AmendBlock {
  title: string
  text: string
  fields: { name: string; value: string }[]
}

export interface NumberedBlock extends AmendBlock {
  id: string
}

export const fieldOf = (b: AmendBlock, name: string): string => b.fields.find((f) => f.name === name)?.value ?? ''

const oneLine = (s: unknown): string => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '')
const pairKey = (from: string, to: string): string => [from, to].sort().join('\u0000')
const REQUIRED_NONEMPTY = ['by', 'from', 'rel', 'to'] as const

function readBlock(raw: unknown, n: number): AmendBlock | string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return `block ${n} is not a JSON object`
  const o = raw as Record<string, unknown>
  if (o.kind !== 'M') return `block ${n} is not an M block (kind ${JSON.stringify(o.kind ?? null)})`
  if (!Array.isArray(o.fields)) return `block ${n} has no fields array`
  const order = FIELD_ORDER.M
  const given = new Map<string, string>()
  for (const f of o.fields as unknown[]) {
    const name = f && typeof f === 'object' ? (f as { name?: unknown }).name : undefined
    if (typeof name !== 'string' || !order.includes(name)) return `block ${n} has the field ${JSON.stringify(name ?? null)}; an M block takes ${order.join(', ')}`
    if (given.has(name)) return `block ${n} has the field ${name} twice`
    given.set(name, oneLine((f as { value?: unknown }).value))
  }
  for (const name of REQUIRED_NONEMPTY) if (!given.get(name)) return `block ${n} has an empty ${name}`
  const fields = order.filter((name) => given.get(name)).map((name) => ({ name, value: given.get(name)! }))
  const title = oneLine(o.title) || [given.get('from'), given.get('rel'), given.get('to')].filter(Boolean).join(' ')
  const text = typeof o.text === 'string' ? o.text.trim() : ''
  return { title, text, fields }
}

export function readAmendBlocks(raw: string, existing: Block[]): AmendBlock[] | string {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return 'stdin is not JSON (a JSON array of SpecBlock objects, as vg new-links draft prints)'
  }
  if (!Array.isArray(parsed)) return 'stdin is not a JSON array of SpecBlock objects'
  if (!parsed.length) return 'no block on stdin'
  const taken = new Map<string, string>()
  for (const b of existing) {
    if (b.kind !== 'M') continue
    const get = (name: string) => b.fields.find((f) => f.name === name)?.value ?? ''
    if (get('from') && get('to')) taken.set(pairKey(get('from'), get('to')), b.id)
  }
  const blocks: AmendBlock[] = []
  for (let i = 0; i < parsed.length; i++) {
    const b = readBlock(parsed[i], i + 1)
    if (typeof b === 'string') return b
    const [from, to] = [fieldOf(b, 'from'), fieldOf(b, 'to')]
    const key = pairKey(from, to)
    const there = taken.get(key)
    if (there) return there.startsWith('stdin ') ? `block ${i + 1}: ${from} -> ${to} is twice on stdin` : `block ${i + 1}: ${from} -> ${to} is already in ${there}`
    taken.set(key, `stdin ${i + 1}`)
    blocks.push(b)
  }
  return blocks
}

export function nextMNumber(blocks: Block[], specFile: string): number {
  return Math.max(0, ...blocks.filter((b) => b.kind === 'M' && b.file === specFile).map((b) => Number(b.id.slice(1)))) + 1
}

function htmlBlock(b: NumberedBlock): string[] {
  const attrs = b.fields.map((f, i) => `  data-${f.name}="${escapeHtml(f.value)}"${i === b.fields.length - 1 ? '>' : ''}`)
  const paragraphs = b.text ? b.text.split(/\n\s*\n/).map((p) => `<p>${escapeHtml(p.replace(/\s+/g, ' ').trim())}</p>`) : []
  return [`<article class="block" id="${b.id}"`, ...attrs, `<h3>${b.id}. ${escapeHtml(b.title)}</h3>`, ...paragraphs, '</article>']
}

function markdownBlock(b: NumberedBlock): string[] {
  return [`### ${b.id}. ${b.title}`, ...b.fields.map((f) => `- ${f.name}: ${f.value}`), ...(b.text ? ['', ...b.text.split('\n')] : [])]
}

function htmlDesignEnd(lines: string[]): number | null {
  const start = lines.findIndex((l) => /<section\b[^>]*\bdata-section="4"/.test(l))
  if (start < 0) return null
  const end = lines.findIndex((l, i) => i > start && /^\s*<\/section>\s*$/.test(l))
  return end < 0 ? null : end
}

function markdownDesignEnd(lines: string[]): number | null {
  let fence = false
  let start = -1
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) fence = !fence
    if (fence) continue
    if (start < 0 && /^##\s+4\./.test(lines[i])) start = i
    else if (start >= 0 && /^#{1,2}\s/.test(lines[i])) {
      let last = i - 1
      while (last > start && lines[last].trim() === '') last--
      return last + 1
    }
  }
  if (start < 0) return null
  let last = lines.length - 1
  while (last > start && lines[last].trim() === '') last--
  return last + 1
}

export function amendText(text: string, blocks: NumberedBlock[], html: boolean): string | null {
  const lines = text.split('\n')
  const at = html ? htmlDesignEnd(lines) : markdownDesignEnd(lines)
  if (at === null) return null
  const added = html ? blocks.flatMap(htmlBlock) : blocks.flatMap((b) => ['', ...markdownBlock(b)])
  return [...lines.slice(0, at), ...added, ...lines.slice(at)].join('\n')
}
