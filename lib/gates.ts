// Gate records and gate reduction (D29). Pure.

import type { GateKind, StageId } from './types.ts'
import { maskSecrets } from './mask.ts'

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

// D129: what the person did with a gate. Decided from the answer text when counting; the log is not rewritten.
export type AnswerClass = 'picked' | 'other' | 'edited' | 'own' | 'clarify' | 'message' | 'none'
export const ANSWER_CLASSES: readonly AnswerClass[] = ['picked', 'other', 'edited', 'own', 'clarify', 'message', 'none']

const MESSAGE = /^\[User did not answer/
// Accepting the recommendation with a change: "추천안으로 하되", "제안대로 … 다만", "as recommended, but".
const EDITED = /(추천|권장|제안)(안)?\s*(으로|대로|데로)|as recommended|recommended,? but/i
// Asking back or sending the agent to check: a question mark, or words of not understanding.
const CLARIFY = /[?？]|무슨|모르겠|뭐야|뭔지|설명해|확인해|알지|what do you mean|unclear|don't understand/i

export function answerClass(r: GateRecord): AnswerClass {
  const a = r.answer
  if (a === null || a.trim() === '') return 'none'
  if (MESSAGE.test(a)) return 'message'
  if (r.recommended && a === r.recommended) return 'picked'
  if (r.options.includes(a)) return 'other'
  if (CLARIFY.test(a)) return 'clarify'
  if (EDITED.test(a)) return 'edited'
  return 'own'
}

// D130: what makes a gate question hard to answer. Each reason is a short name and a line the asker can act on.
export type LintReason = 'bundle' | 'long' | 'bare-code'
export const LINT_TEXT: Record<LintReason, string> = {
  bundle: 'one decision per question; do not ask to approve several as recommended',
  long: 'over 400 characters; keep the background, what changes and the risk to two lines each',
  'bare-code': 'a code (O3, D12, 결정2) without its meaning; write the meaning in parentheses',
}
export const LONG_QUESTION = 400
const RANGE = /\b[OADX]\d+\s*[~–—-]\s*[OADX]?\d+/
const BUNDLE_WORDS = /모두|전부|나머지|남은 결정|\ball\b|\bevery\b|\bremaining\b/i
const RECOMMEND = /추천|권장|제안|recommend/i
const CODE = /(?:\b[OADX]\d+\b|결정\d+)(?!\s*[(:（：])/

export function lintQuestion(text: string): LintReason[] {
  const out: LintReason[] = []
  if ((BUNDLE_WORDS.test(text) && RECOMMEND.test(text)) || RANGE.test(text)) out.push('bundle')
  if ([...text].length > LONG_QUESTION) out.push('long')
  if (CODE.test(text.replace(new RegExp(RANGE.source, 'g'), ''))) out.push('bare-code')
  return out
}

export interface GateStat {
  kind: GateKind | 'other'
  total: number
  recommendedPicked: number
  // picked over all (D29, kept).
  rate: number
  floor: number
  classes: Record<AnswerClass, number>
  // D129: picked over answered decisions (picked, other, edited, own); null when none.
  agreement: number | null
  // D129: clarify and message over all.
  questionFailure: number
  // D133: agreement without the picks made in under STAMP_MS.
  readAgreement: number | null
  // D130: per lint reason, how many questions had it and how many of those failed.
  lint: Partial<Record<LintReason, { total: number; failed: number }>>
}

// D133: a recommendation picked this fast was not read. 0 means the wait was not measured.
export const STAMP_MS = 5_000
const isStamp = (r: GateRecord) => r.waited_ms > 0 && r.waited_ms < STAMP_MS

export function gateStats(records: GateRecord[]): GateStat[] {
  const by = new Map<string, { s: GateStat; stamps: number }>()
  for (const r of records) {
    const e = by.get(r.kind) ?? {
      s: { kind: r.kind, total: 0, recommendedPicked: 0, rate: 0, floor: 0, classes: Object.fromEntries(ANSWER_CLASSES.map((c) => [c, 0])) as Record<AnswerClass, number>, agreement: null, questionFailure: 0, readAgreement: null, lint: {} },
      stamps: 0,
    }
    const s = e.s
    s.total += 1
    if (r.floor) s.floor += 1
    const c = answerClass(r)
    s.classes[c] += 1
    if (c === 'picked') {
      s.recommendedPicked += 1
      if (isStamp(r)) e.stamps += 1
    }
    const failed = c === 'clarify' || c === 'message'
    for (const reason of lintQuestion(r.question)) {
      const l = s.lint[reason] ?? { total: 0, failed: 0 }
      l.total += 1
      if (failed) l.failed += 1
      s.lint[reason] = l
    }
    by.set(r.kind, e)
  }
  for (const { s, stamps } of by.values()) {
    const k = s.classes
    const answered = k.picked + k.other + k.edited + k.own
    s.rate = s.total ? s.recommendedPicked / s.total : 0
    s.agreement = answered ? k.picked / answered : null
    s.readAgreement = answered ? (k.picked - stamps) / answered : null
    s.questionFailure = s.total ? (k.clarify + k.message) / s.total : 0
  }
  return [...by.values()].map((e) => e.s).sort((a, b) => a.kind.localeCompare(b.kind))
}

// D132: the gates the person answered differently from the recommendation, newest first, one line each.
export function gateHistory(records: GateRecord[], opts: { kinds: readonly string[]; limit: number }): string[] {
  const cut = (t: string, n: number) => {
    const one = maskSecrets(t.replace(/\s+/g, ' ').trim()).text
    const cs = [...one]
    return cs.length <= n ? one : cs.slice(0, n).join('')
  }
  return records
    .filter((r) => opts.kinds.includes(r.kind))
    .filter((r) => ['other', 'edited', 'own'].includes(answerClass(r)))
    .sort((a, b) => b.at - a.at)
    .slice(0, opts.limit)
    .map((r) => `${new Date(r.at).toISOString().slice(0, 10)} ${r.kind} Q: ${cut(r.question, 120)} → A: ${cut(r.answer ?? '', 200)}`)
}

// D133: the audit sample. `checks` is how many checks of this auto kind came before this one since it was enabled.
export const AUDIT_EVERY = 5
export function auditDue(checks: number): boolean {
  return checks % AUDIT_EVERY === AUDIT_EVERY - 1
}

export const AUDIT_MIN = 5
// D133: an auto kind whose asked answers since it was enabled agree less than AUTO_MIN_RATE goes back to asking.
export function auditRevert(records: GateRecord[], enabledAt: Record<string, number>): GateProposal[] {
  const out: GateProposal[] = []
  for (const [kind, since] of Object.entries(enabledAt)) {
    const st = gateStats(records.filter((r) => r.kind === kind && r.at >= since))[0]
    if (!st) continue
    const answered = st.classes.picked + st.classes.other + st.classes.edited + st.classes.own
    if (answered >= AUDIT_MIN && st.agreement !== null && st.agreement < AUTO_MIN_RATE) {
      out.push({ action: 'revert', kind: kind as GateKind, evidence: `the audit sample agreed ${st.classes.picked}/${answered} since it became automatic` })
    }
  }
  return out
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
export const MAX_QUESTION_FAILURE = 0.2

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
    // D133: judged on read agreement (rubber stamps left out), and never for a kind whose questions often fail.
    if (s.total >= AUTO_MIN_SAMPLES && s.readAgreement !== null && s.readAgreement >= AUTO_MIN_RATE && s.questionFailure <= MAX_QUESTION_FAILURE) {
      out.push({ action: 'auto-approve', kind: s.kind, evidence: `${s.recommendedPicked}/${s.total} answers picked the recommended option, read agreement ${s.readAgreement.toFixed(2)}, question failure ${s.questionFailure.toFixed(2)}` })
    }
  }
  if (escaped.after > escaped.before) {
    for (const k of autoApproved) {
      out.push({ action: 'revert', kind: k, evidence: `escaped defects per merged task rose from ${escaped.before.toFixed(2)} to ${escaped.after.toFixed(2)}` })
    }
  }
  return out
}
