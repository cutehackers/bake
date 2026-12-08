// Metrics (F3, §4.8 signals, D124): shipped PRs, my time, task time, stage correction rate, escaped defects,
// gate rejects, rework, first verify pass, '?' rate, revert rate, recurrence. Pure: callers pass the parsed records.

import type { Correction } from './types.ts'
import type { GateRecord } from './gates.ts'
import { gateStats } from './gates.ts'
import type { TaskRecord } from './record/record.ts'

export interface RunRecord {
  at: number
  project: string
  session_id: string
  agent_type: string
  agent_id: string
  branch?: string | null
}

export interface StageLogRecord {
  at: number
  session_id: string
  stage: string | null
  uncertain: boolean
}

// D124: the candidate fields metrics reads (revert candidates for revertRate).
export interface CandidateMark {
  source: string
  at: string
}

export interface MetricsInput {
  since: number
  runs: RunRecord[]
  corrections: Correction[]
  candidates: CandidateMark[]
  gates: GateRecord[]
  tasks: { record: TaskRecord; merged: boolean }[]
  stageLog: StageLogRecord[]
  // Inbox answer latency: created_at -> answer written, per answered item.
  answerLatencyMs: number[]
}

export interface Metrics {
  since: string
  shippedPrs: number
  mergedTasks: number
  myTimeMinutes: number
  taskTimeMinutes: number | null
  runsByAgent: Record<string, number>
  correctionsByStage: Record<string, number>
  stageCorrectionRate: Record<string, number | null>
  escapedDefects: number
  escapedPerMergedTask: number
  gateRejectRate: number
  rework: number
  firstVerifyPassRate: number | null
  uncertainRate: number
  tokens: number | null
  // D124: revert candidates per merged task.
  revertRate: number | null
  // D124: later corrections with the target of a promoted correction.
  recurrence: number
  // D129: the spec gate, split into agreement over answered decisions and questions the person could not answer.
  specGate: { total: number; agreement: number | null; questionFailure: number | null }
  // D124: why each null value could not be measured.
  unmeasured: Record<string, string>
}

// D124: the most one answer counts toward my time. A longer wait is time away, not time spent.
export const ANSWER_CAP_MS = 5 * 60_000

const ESCAPED = new Set(['ci', 'revert', 'regression-fix', 'monitor'])

export function computeMetrics(i: MetricsInput): Metrics {
  const runs = i.runs.filter((r) => r.at >= i.since)
  const corrections = i.corrections.filter((c) => Date.parse(c.created_at) >= i.since)
  const gates = i.gates.filter((g) => g.at >= i.since)
  const runsByAgent: Record<string, number> = {}
  for (const r of runs) {
    const name = r.agent_type.replace(/^[\w-]+:/, '')
    runsByAgent[name] = (runsByAgent[name] ?? 0) + 1
  }
  const correctionsByStage: Record<string, number> = {}
  for (const c of corrections) correctionsByStage[c.stage] = (correctionsByStage[c.stage] ?? 0) + 1
  const unmeasured: Record<string, string> = {}
  const log = i.stageLog.filter((s) => s.at >= i.since)
  // D124: per stage, the share of sessions that reached it and have a correction there.
  const reached = new Map<string, Set<string>>()
  for (const l of log) if (l.stage) (reached.get(l.stage) ?? reached.set(l.stage, new Set()).get(l.stage)!).add(l.session_id)
  const stageCorrectionRate: Record<string, number | null> = {}
  for (const stage of Object.keys(correctionsByStage)) {
    const sessions = reached.get(stage)
    if (!sessions?.size) {
      stageCorrectionRate[stage] = null
      unmeasured[`stageCorrectionRate.${stage}`] = '기간 안에 이 단계에 이른 세션 기록이 stage-log에 없다'
      continue
    }
    const corrected = new Set(corrections.filter((c) => c.stage === stage && c.session_id && sessions.has(c.session_id)).map((c) => c.session_id))
    stageCorrectionRate[stage] = corrected.size / sessions.size
  }
  let taskMs = 0
  let shipped = 0
  let tokens = 0
  let ran = 0
  let firstVerifyTotal = 0
  let firstVerifyPass = 0
  for (const t of i.tasks) {
    const r = t.record.runTotals(i.since)
    taskMs += r.taskMs
    tokens += r.tokens
    if (r.taskMs > 0) ran += 1
    shipped += r.prs
    if (r.firstVerifyPass !== null) {
      firstVerifyTotal += 1
      if (r.firstVerifyPass) firstVerifyPass += 1
    }
  }
  const merged = i.tasks.filter((t) => t.merged).length
  const escaped = corrections.filter((c) => ESCAPED.has(c.source)).length
  const answered = gates.filter((g) => g.recommended && g.answer)
  const rejects = answered.filter((g) => g.answer !== g.recommended).length
  const reviewsPerSession = new Map<string, number>()
  for (const r of runs) if (/reviewer$/.test(r.agent_type)) reviewsPerSession.set(r.session_id, (reviewsPerSession.get(r.session_id) ?? 0) + 1)
  const rework = [...reviewsPerSession.values()].filter((n) => n > 1).length
  const cap = (ms: number) => Math.min(Math.max(ms, 0), ANSWER_CAP_MS)
  const myMs = gates.filter((g) => g.answer).reduce((a, g) => a + cap(g.waited_ms), 0) + i.answerLatencyMs.reduce((a, b) => a + cap(b), 0)
  if (!ran) {
    unmeasured.taskTimeMinutes = '무인 실행 기록(started, exited 줄)이 있는 작업이 없다'
    unmeasured.tokens = '토큰은 무인 실행의 exited 줄에만 있고, 그런 작업이 없다'
  }
  if (!firstVerifyTotal) unmeasured.firstVerifyPassRate = '작업 기록에 verify 줄이 있는 작업이 없다'
  const reverts = i.candidates.filter((c) => c.source === 'revert' && Date.parse(c.at) >= i.since).length
  if (!merged) unmeasured.revertRate = '기간 안에 병합된 작업이 없다'
  // D124: no promotion time is recorded, so later means created after the promoted correction.
  let recurrence = 0
  for (const p of i.corrections.filter((c) => c.status === 'promoted')) {
    recurrence += corrections.filter((c) => c.id !== p.id && c.target === p.target && Date.parse(c.created_at) > Date.parse(p.created_at)).length
  }
  const sg = gateStats(gates.filter((g) => g.kind === 'spec-review'))[0]
  if (!sg) unmeasured.specGate = '기간 안에 spec-review gate 기록이 없다'
  const specGate = sg ? { total: sg.total, agreement: sg.agreement, questionFailure: sg.questionFailure } : { total: 0, agreement: null, questionFailure: null }
  return {
    since: new Date(i.since).toISOString(),
    shippedPrs: shipped,
    mergedTasks: merged,
    myTimeMinutes: Math.round(myMs / 60_000),
    taskTimeMinutes: ran ? Math.round(taskMs / 60_000) : null,
    runsByAgent,
    correctionsByStage,
    stageCorrectionRate,
    escapedDefects: escaped,
    escapedPerMergedTask: merged ? escaped / merged : escaped,
    gateRejectRate: answered.length ? rejects / answered.length : 0,
    rework,
    firstVerifyPassRate: firstVerifyTotal ? firstVerifyPass / firstVerifyTotal : null,
    uncertainRate: log.length ? log.filter((s) => s.uncertain).length / log.length : 0,
    tokens: ran ? tokens : null,
    revertRate: merged ? reverts / merged : null,
    recurrence,
    specGate,
    unmeasured,
  }
}

// A candidate is worse when any watched metric moved the wrong way by more than the margin.
export function regressed(before: Metrics, after: Metrics, margin = 0.1): string[] {
  const out: string[] = []
  if (after.escapedPerMergedTask > before.escapedPerMergedTask + margin) out.push('escaped defects per merged task rose')
  if (after.gateRejectRate > before.gateRejectRate + margin) out.push('gate reject rate rose')
  if (before.firstVerifyPassRate !== null && after.firstVerifyPassRate !== null && after.firstVerifyPassRate < before.firstVerifyPassRate - margin) {
    out.push('first verify pass rate fell')
  }
  if (after.uncertainRate > before.uncertainRate + margin) out.push("stage '?' rate rose")
  const b = before.specGate
  const a = after.specGate
  if (b && a && b.agreement !== null && a.agreement !== null && a.agreement < b.agreement - margin) out.push('spec gate agreement fell')
  if (b && a && b.questionFailure !== null && a.questionFailure !== null && a.questionFailure > b.questionFailure + margin) out.push('spec gate question failure rose')
  return out
}
