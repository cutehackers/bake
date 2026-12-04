// bake-reviewer verdict lines (D19 (3)), its per-criterion evidence lines, and the evidence-only commit
// check (spec 2026-11-12 D8). Pure.

import { parseSpec } from './specblocks.ts'
import { evidenceAttr } from './spechtml.ts'

export interface Verdict {
  verdict: string
  ready: boolean
  sensitive: string | null
  lines: string[]
  /** Criterion ID → the reviewer's evidence line (D8). The last line for an ID wins. */
  evidence: Record<string, string>
}

const LINE = /^[\s`>*_-]*(판정|민감 변경|수용 근거)\s*:\s*(.+?)[\s`*_]*$/
// A report line that starts with an acceptance criterion ID (`A3`, or `A-3` in a section-format spec),
// with optional list or bold marks and a `:`, `.`, `)`, dash or space after it.
const EVIDENCE = /^[\s>*_`-]*(A-?\d+)(?![\w-])[*_`]*\s*(?:[:.)—–]|-(?=\s))?\s*(\S.*?)[\s`*_]*$/

export function parseVerdict(message: string | null | undefined): Verdict | null {
  if (!message) return null
  let verdict: string | null = null
  let sensitive: string | null = null
  let evidence: string | null = null
  const lines: string[] = []
  const evidenceById: Record<string, string> = {}
  // Evidence lines count only under the `## 수용 근거` heading, up to the next heading or verdict line, so a
  // finding that starts with a criterion ID cannot replace them (review 2026-11-12).
  let inEvidence = false
  for (const raw of message.split('\n')) {
    if (/^\s*#{1,6}\s/.test(raw)) inEvidence = /^\s*#{1,6}\s*수용 근거\s*$/.test(raw)
    else if (LINE.test(raw)) inEvidence = false
    const e = inEvidence ? EVIDENCE.exec(raw) : null
    if (e) evidenceById[e[1]] = e[2]
    const m = LINE.exec(raw)
    if (!m) continue
    lines.push(`${m[1]}: ${m[2]}`)
    if (m[1] === '판정') verdict = m[2]
    else if (m[1] === '민감 변경') sensitive = m[2]
    else evidence = m[2]
  }
  if (verdict === null) return null
  // Only the exact value counts: a copied template line ("Ready to merge | Changes required") is not ready.
  // 수용 근거 (D49): no line or 해당 없음 keeps today's result (direct path, A13). k/n counts only when k == n.
  // Anything else (k < n, k > n, no numbers) is not ready.
  const counts = evidence === null ? null : /^(\d+)\s*\/\s*(\d+)$/.exec(evidence.trim())
  const evidenced = evidence === null || evidence.trim() === '해당 없음' || (counts !== null && Number(counts[1]) === Number(counts[2]))
  return { verdict, ready: evidenced && /^ready to merge[.!]?$/i.test(verdict.trim()), sensitive, lines, evidence: evidenceById }
}

export function isReviewerAgent(agentType: string | undefined): boolean {
  // Only bake's own reviewer: a project agent with the same bare name does not count (D19 (3)).
  return agentType === 'bake:bake-reviewer'
}

// ---------- evidence-only commits (spec 2026-11-12 D8) ----------

/**
 * The text with the value of every `- evidence:` field line of an acceptance block emptied (the line stays as
 * `- evidence:`); all other bytes kept. Two versions equal under this are the same spec except for evidence values:
 * adding, removing or moving an evidence line changes the result (review 2026-11-12).
 */
export function blankEvidence(text: string): string {
  const spec = parseSpec('x', { path: 'x', text })
  const blank = new Set<number>()
  for (const b of spec.blocks) if (b.kind === 'A') for (const f of b.fields) if (f.name === 'evidence') blank.add(f.line)
  // HTML spec (main:D119 (6)): the value of the data-evidence attribute is emptied, the rest of the line kept.
  return text.split('\n').map((l, i) => (blank.has(i + 1) ? l.replace(/^(- evidence:).*?(\r?)$/, '$1$2').replace(/data-evidence="[^"]*"/, (a) => evidenceAttr(a, '')) : l)).join('\n')
}

export interface RawDiffEntry {
  srcMode: string
  dstMode: string
  srcSha: string
  dstSha: string
  status: string
  path: string
}

/** Records of `git diff --raw -z --no-renames --no-abbrev`. */
export function parseRawDiff(raw: string): RawDiffEntry[] {
  const parts = raw.split('\0')
  const out: RawDiffEntry[] = []
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const m = /^:(\d{6}) (\d{6}) ([0-9a-f]+) ([0-9a-f]+) ([A-Z])\d*$/.exec(parts[i])
    if (!m) return []
    out.push({ srcMode: m[1], dstMode: m[2], srcSha: m[3], dstSha: m[4], status: m[5], path: parts[i + 1] })
  }
  return out
}

export interface ChangedFile {
  status: string
  srcMode: string
  dstMode: string
  path: string
  before: string | null
  after: string | null
}

/**
 * D8: true only when the commit changes at least one file, every change is a modification of a regular file
 * the layout finds as a spec file (no add, delete, rename, mode or type change), and each file is byte-equal to
 * its parent version once the acceptance blocks' evidence lines are removed from both.
 */
export function evidenceOnlyCommit(files: ChangedFile[], isSpecFile: (path: string) => boolean): boolean {
  if (!files.length) return false
  return files.every(
    (f) =>
      f.status === 'M' &&
      f.srcMode === '100644' &&
      f.dstMode === '100644' &&
      isSpecFile(f.path) &&
      f.before !== null &&
      f.after !== null &&
      blankEvidence(f.before) === blankEvidence(f.after),
  )
}
