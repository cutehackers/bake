// Gate records and gate reduction (D29). Pure.

import type { GateKind, StageId } from './types.ts'

export interface GateRecord {
  at: number
  project: string
  session_id: string
  stage: StageId | null
  kind: GateKind | 'other'
  // Floor gates may never become automatic.
  floor: boolean
  question: string
  options: string[]
  recommended: string | null
  answer: string | null
  waited_ms: number
}

// A spec gate that sets a new boundary or public contract is a floor gate (D29).
export const BOUNDARY = /boundary|contract|public api|interface|경계|계약|공개|인터페이스/i

export function isFloorSpecGate(text: string): boolean {
  return BOUNDARY.test(text)
}

export function gateKind(stage: StageId | null): GateKind | 'other' {
  if (stage === 'spec-review' || stage === 'slice' || stage === 'plan' || stage === 'interview' || stage === 'triage') return stage
  return 'other'
}

interface AskQuestion {
  question?: string
  header?: string
  options?: { label?: string }[]
}

// Builds one record per question from the AskUserQuestion PostToolUse input (spike S2: `answers` maps question -> label).
export function gateRecords(
  input: { questions?: AskQuestion[]; answers?: Record<string, string> },
  base: { at: number; project: string; session_id: string; stage: StageId | null; waited_ms: number },
): GateRecord[] {
  const qs = Array.isArray(input.questions) ? input.questions : []
  return qs.map((q) => {
    const options = (q.options ?? []).map((o) => String(o.label ?? ''))
    const recommended = options.find((o) => /\(recommended\)|\(추천\)/i.test(o)) ?? null
    const kind = gateKind(base.stage)
    const question = String(q.question ?? '')
    return {
      ...base,
      kind,
      floor: kind === 'spec-review' && BOUNDARY.test(question + ' ' + options.join(' ')),
      question,
      options,
      recommended,
      answer: input.answers?.[question] ?? null,
    }
  })
}

export interface GateStat {
  kind: GateKind | 'other'
  total: number
  recommendedPicked: number
  rate: number
  floor: number
}

export function gateStats(records: GateRecord[]): GateStat[] {
  const by = new Map<string, GateStat>()
  for (const r of records) {
    const s = by.get(r.kind) ?? { kind: r.kind, total: 0, recommendedPicked: 0, rate: 0, floor: 0 }
    s.total += 1
    if (r.floor) s.floor += 1
    if (r.recommended && r.answer === r.recommended) s.recommendedPicked += 1
    by.set(r.kind, s)
  }
  for (const s of by.values()) s.rate = s.total ? s.recommendedPicked / s.total : 0
  return [...by.values()].sort((a, b) => a.kind.localeCompare(b.kind))
}

export interface GateProposal {
  action: 'auto-approve' | 'revert'
  kind: GateKind
  evidence: string
}

// Gate kinds that never become automatic, whatever the answers show (D29, D47).
// Interview answers are the person's goal and constraints; a recommendation cannot stand in for them.
export const NEVER_AUTO: readonly GateKind[] = ['interview']

export const AUTO_MIN_SAMPLES = 10
export const AUTO_MIN_RATE = 0.9

// D29: propose auto-approval for gate kinds where the recommendation is almost always picked;
// never for floor gates or NEVER_AUTO kinds (a spec gate that sets a new boundary or public contract counts as floor).
// Propose reverting an auto-approved kind when escaped defects rose after it was enabled.
export function gateProposals(
  stats: GateStat[],
  autoApproved: GateKind[],
  escaped: { before: number; after: number },
): GateProposal[] {
  const out: GateProposal[] = []
  for (const s of stats) {
    if (s.kind === 'other') continue
    if (autoApproved.includes(s.kind)) continue
    if (NEVER_AUTO.includes(s.kind)) continue
    if (s.floor > 0 && s.kind === 'spec-review') continue
    if (s.total >= AUTO_MIN_SAMPLES && s.rate >= AUTO_MIN_RATE) {
      out.push({ action: 'auto-approve', kind: s.kind, evidence: `${s.recommendedPicked}/${s.total} answers picked the recommended option` })
    }
  }
  if (escaped.after > escaped.before) {
    for (const k of autoApproved) {
      out.push({ action: 'revert', kind: k, evidence: `escaped defects per merged task rose from ${escaped.before.toFixed(2)} to ${escaped.after.toFixed(2)}` })
    }
  }
  return out
}
