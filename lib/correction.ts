// Correction record format (SPEC §7). Pure: build, validate, serialize, parse.

import { isStageId } from './types.ts'
import type { Correction, CorrectionSource, CorrectionStatus, Severity } from './types.ts'
import { sanitize } from './mask.ts'

export const SEVERITIES: Severity[] = ['blocker', 'major', 'minor']
export const SOURCES: CorrectionSource[] = ['human', 'ci', 'revert', 'regression-fix', 'monitor']
export const STATUSES: CorrectionStatus[] = ['open', 'promoted', 'dismissed']

// A reference to code: path, optional line range, optional sha. Never the code itself (D32).
export const REF_RE = /^[^\s:@]+(?::\d+(?:-\d+)?)?(?:@[0-9a-f]{7,40})?$|^[0-9a-f]{7,40}$|^https?:\/\/\S+$/

export function slugify(text: string): string {
  const s = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '')
  return s || 'correction'
}

export function correctionId(createdAt: Date, slugSource: string): string {
  const d = createdAt.toISOString().slice(0, 10)
  return `${d}-${slugify(slugSource)}`
}

export interface DraftInput {
  project: string
  session_id?: string
  run_id?: string
  stage?: string
  target: string
  basis?: string
  source?: CorrectionSource
  severity: Severity
  refs?: string[]
  produced: string
  corrected_to: string
  reason: string
  slug?: string
}

export interface BuildResult {
  correction: Correction
  secrets: string[]
  codeBlocks: number
  errors: string[]
}

const FREE_TEXT = ['target', 'basis', 'produced', 'corrected_to', 'reason'] as const

export function buildCorrection(input: DraftInput, now: Date): BuildResult {
  const errors: string[] = []
  const secrets: string[] = []
  let codeBlocks = 0
  const clean: Record<string, string | undefined> = {}
  for (const k of FREE_TEXT) {
    const v = input[k]
    if (v === undefined) continue
    const s = sanitize(String(v))
    secrets.push(...s.secrets)
    codeBlocks += s.codeBlocks
    clean[k] = s.text.trim()
  }
  for (const k of ['target', 'produced', 'corrected_to', 'reason'] as const) {
    if (!clean[k]) errors.push(`${k} is required`)
  }
  if (!SEVERITIES.includes(input.severity)) errors.push(`severity must be one of ${SEVERITIES.join(', ')}`)
  const source = input.source ?? 'human'
  if (!SOURCES.includes(source)) errors.push(`source must be one of ${SOURCES.join(', ')}`)
  const stage = input.stage ?? 'conversation'
  if (stage !== 'conversation' && !isStageId(stage)) errors.push(`stage must be "conversation" or a stage id`)
  const refs = (input.refs ?? []).map((r) => r.trim()).filter(Boolean)
  for (const r of refs) if (!REF_RE.test(r)) errors.push(`ref "${r}" must look like path:line-range@sha, a sha, or a URL`)
  const correction: Correction = {
    id: correctionId(now, input.slug ?? clean.target ?? 'correction'),
    created_at: now.toISOString(),
    project: input.project,
    session_id: input.session_id,
    run_id: input.run_id,
    stage: stage as Correction['stage'],
    target: clean.target ?? '',
    basis: clean.basis,
    source,
    severity: input.severity,
    status: 'open',
    refs,
    produced: clean.produced ?? '',
    corrected_to: clean.corrected_to ?? '',
    reason: clean.reason ?? '',
  }
  return { correction, secrets, codeBlocks, errors }
}

// Plain YAML scalar when safe, JSON-quoted otherwise.
function yamlScalar(v: string): string {
  const unsafe =
    v === '' ||
    /\n|: | #|^\s|\s$/.test(v) ||
    /^[-?:,\[\]{}#&*!|>'"%@`]/.test(v) ||
    /^(?:true|false|yes|no|null|~|-?\d+(?:\.\d+)?)$/i.test(v)
  return unsafe ? JSON.stringify(v) : v
}

const HEADER_KEYS = [
  'id',
  'created_at',
  'project',
  'session_id',
  'run_id',
  'stage',
  'target',
  'basis',
  'source',
  'severity',
  'status',
  'promoted_to',
] as const

export function serializeCorrection(c: Correction): string {
  const lines = ['---']
  for (const k of HEADER_KEYS) {
    const v = c[k]
    if (v === undefined || v === '') continue
    lines.push(`${k}: ${yamlScalar(String(v))}`)
  }
  if (c.refs.length) {
    lines.push('refs:')
    for (const r of c.refs) lines.push(`  - ${yamlScalar(r)}`)
  } else {
    lines.push('refs: []')
  }
  lines.push('---')
  lines.push(`produced: ${oneBlock(c.produced)}`)
  lines.push(`corrected_to: ${oneBlock(c.corrected_to)}`)
  lines.push(`reason: ${oneBlock(c.reason)}`)
  return lines.join('\n') + '\n'
}

// Body fields keep their text; continuation lines are indented two spaces.
function oneBlock(text: string): string {
  return text.replace(/\n/g, '\n  ')
}

function parseScalar(raw: string): string {
  const t = raw.trim()
  if (t.startsWith('"')) {
    try {
      return JSON.parse(t) as string
    } catch {
      return t
    }
  }
  return t
}

export function parseCorrection(text: string): Correction | null {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text)
  if (!m) return null
  const head: Record<string, string> = {}
  const refs: string[] = []
  let inRefs = false
  for (const line of m[1].split('\n')) {
    if (inRefs && /^\s+-\s/.test(line)) {
      refs.push(parseScalar(line.replace(/^\s+-\s/, '')))
      continue
    }
    inRefs = false
    const kv = /^([a-z_]+):\s?(.*)$/.exec(line)
    if (!kv) continue
    if (kv[1] === 'refs') {
      inRefs = kv[2].trim() !== '[]'
      continue
    }
    head[kv[1]] = parseScalar(kv[2])
  }
  const body: Record<string, string> = {}
  let key: string | null = null
  for (const line of m[2].split('\n')) {
    const kv = /^(produced|corrected_to|reason):\s?(.*)$/.exec(line)
    if (kv) {
      key = kv[1]
      body[key] = kv[2]
    } else if (key && line.startsWith('  ')) {
      body[key] += '\n' + line.slice(2)
    }
  }
  if (!head.id) return null
  return {
    id: head.id,
    created_at: head.created_at ?? '',
    project: head.project ?? '',
    session_id: head.session_id,
    run_id: head.run_id,
    stage: (head.stage ?? 'conversation') as Correction['stage'],
    target: head.target ?? '',
    basis: head.basis,
    source: (head.source ?? 'human') as CorrectionSource,
    severity: (head.severity ?? 'minor') as Severity,
    status: (head.status ?? 'open') as CorrectionStatus,
    promoted_to: head.promoted_to,
    refs,
    produced: (body.produced ?? '').trimEnd(),
    corrected_to: (body.corrected_to ?? '').trimEnd(),
    reason: (body.reason ?? '').trimEnd(),
  }
}
