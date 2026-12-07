// D128 D7 (spec 2026-12-07-pane-one-thing): what the pane reads from a task's spec file. Pure: the caller passes the
// text it read. The pane draws the open decisions, the recommended option, how many criteria are proven and how many
// problems `bake spec check` would find on this file alone.

import { checkSpec, parseSpec } from '../specblocks.ts'
import type { Block } from '../specblocks.ts'
import { inlineText, isHtmlSpec } from '../spechtml.ts'
import type { PaneSpecFacts } from './pane.ts'

export type SpecFactsOfText = Omit<PaneSpecFacts, 'path'>


function field(b: Block, name: string): string {
  return b.fields.find((f) => f.name === name)?.value.trim() ?? ''
}

function list(v: string): string[] {
  return v.split(/[,\s]+/).filter(Boolean)
}

// An open decision: an O block one of whose decided blocks the person has not answered yet (its `by` does not
// start with 사람), or names a block that is not there.
function isOpen(o: Block, byId: Map<string, Block>): boolean {
  const decides = list(field(o, 'decides'))
  if (!decides.length) return true
  return decides.some((id) => {
    const b = byId.get(id)
    return !b || !field(b, 'by').startsWith('사람')
  })
}

// The recommended option's first paragraph, as one line of text ('' when the block marks none).
function recommended(o: Block): string {
  const at = o.text.search(/class="option recommended"/)
  if (at < 0) return ''
  const p = /<p\b[^>]*>([\s\S]*?)<\/p>/.exec(o.text.slice(at))
  return p ? inlineText(p[1]) : ''
}

// A problem the pane can see from the spec file alone. References are left out: they may point into the research
// files or another spec, which the pane does not read. So are task files and paths in the repository, and the index
// table as a whole (its task column needs the task files); a block whose text moved past its index hash still counts.
function local(reason: string): boolean {
  return !/풀리지 않는 (참조|unit)|checks 경로|units에도 없다|색인 오래됨: bake spec index/.test(reason)
}

// The spec id of a spec file: its folder for `<id>/spec.html` or `<id>/spec.md`, else the file name without the
// extension (a flat layout). The index hash uses it, so the stale-index check needs the real one.
export function specIdOf(path: string): string {
  const parts = path.split('/').filter(Boolean)
  const name = parts[parts.length - 1] ?? ''
  return /^spec\.(html|md)$/.test(name) && parts.length > 1 ? parts[parts.length - 2] : name.replace(/\.(html|md)$/, '')
}

// Null when the text is not a spec in the block form (a section-format spec has no blocks to count).
export function specFacts(text: string, id: string): SpecFactsOfText | null {
  const html = isHtmlSpec(text)
  const spec = parseSpec(id, { path: html ? 'spec.html' : 'spec.md', text })
  if (spec.format !== 'blocks') return null
  const byId = new Map(spec.blocks.map((b) => [b.id, b]))
  const open = spec.blocks.filter((b) => b.kind === 'O' && isOpen(b, byId)).map((b) => ({ id: b.id, title: b.title, recommended: recommended(b) }))
  const criteria = spec.blocks.filter((b) => b.kind === 'A')
  const proven = criteria.filter((b) => field(b, 'evidence') !== '').length
  const problems = checkSpec(spec).errors.filter((e) => local(e.reason)).length
  return { html, open, criteria: { proven, total: criteria.length }, problems }
}
