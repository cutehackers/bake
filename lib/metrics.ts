// Metrics (F3, §4.8 signals): shipped PRs, my time, task time, stage correction rate, escaped defects,
// gate rejects, rework, first verify pass, '?' rate. Pure: callers pass the parsed records.

import type { Correction } from './types.ts'
import type { GateRecord } from './gates.ts'
import type { TaskEvent } from './status.ts'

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

export interface MetricsInput {
  since: number
  runs: RunRecord[]
  corrections: Correction[]
  gates: GateRecord[]
  tasks: { id: string; events: TaskEvent[]; merged: boolean }[]
  stageLog: StageLogRecord[]
  // Inbox answer latency: created_at -> answer written, per answered item.
  answerLatencyMs: number[]
}

export interface Metrics {
  since: string
  shippedPrs: number
  mergedTasks: number
  myTimeMinutes: number
  taskTimeMinutes: number
  runsByAgent: Record<string, number>
  correctionsByStage: Record<string, number>
  stageCorrectionRate: Record<string, number>
  escapedDefects: number
  escapedPerMergedTask: number
  gateRejectRate: number
  rework: number
  firstVerifyPassRate: number | null
  uncertainRate: number
  tokens: number
}

const ESCAPED = new Set(['ci', 'revert', 'regression-fix', 'monitor'])

const STAGE_AGENT: Record<string, string> = {
  spec: 'specifier',
  slice: 'tasker',
  implement: 'implementer',
  review: 'reviewer',
}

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
  const stageCorrectionRate: Record<string, number> = {}
  for (const [stage, n] of Object.entries(correctionsByStage)) {
    const agent = STAGE_AGENT[stage]
    const denom = agent ? Object.entries(runsByAgent).filter(([k]) => k.endsWith(agent)).reduce((a, [, v]) => a + v, 0) : 0
    stageCorrectionRate[stage] = denom ? n / denom : n
  }
  let taskMs = 0
  let shipped = 0
  let tokens = 0
  let firstVerifyTotal = 0
  let firstVerifyPass = 0
  for (const t of i.tasks) {
    let open: number | null = null
    let sawVerify = false
    for (const e of t.events) {
      if (e.at < i.since) continue
      if (e.type === 'started') open = e.at
      if (e.type === 'exited') {
        if (open !== null) taskMs += e.at - open
        open = null
        tokens += e.tokens ?? 0
      }
      if (e.type === 'pr') shipped += 1
      if (e.type === 'verify' && !sawVerify) {
        sawVerify = true
        firstVerifyTotal += 1
        if (e.code === 0 && e.tests > 0) firstVerifyPass += 1
      }
    }
  }
  const merged = i.tasks.filter((t) => t.merged).length
  const escaped = corrections.filter((c) => ESCAPED.has(c.source)).length
  const answered = gates.filter((g) => g.recommended && g.answer)
  const rejects = answered.filter((g) => g.answer !== g.recommended).length
  const reviewsPerSession = new Map<string, number>()
  for (const r of runs) if (/reviewer$/.test(r.agent_type)) reviewsPerSession.set(r.session_id, (reviewsPerSession.get(r.session_id) ?? 0) + 1)
  const rework = [...reviewsPerSession.values()].filter((n) => n > 1).length
  const log = i.stageLog.filter((s) => s.at >= i.since)
  const myMs = gates.reduce((a, g) => a + g.waited_ms, 0) + i.answerLatencyMs.reduce((a, b) => a + b, 0)
  return {
    since: new Date(i.since).toISOString(),
    shippedPrs: shipped,
    mergedTasks: merged,
    myTimeMinutes: Math.round(myMs / 60_000),
    taskTimeMinutes: Math.round(taskMs / 60_000),
    runsByAgent,
    correctionsByStage,
    stageCorrectionRate,
    escapedDefects: escaped,
    escapedPerMergedTask: merged ? escaped / merged : escaped,
    gateRejectRate: answered.length ? rejects / answered.length : 0,
    rework,
    firstVerifyPassRate: firstVerifyTotal ? firstVerifyPass / firstVerifyTotal : null,
    uncertainRate: log.length ? log.filter((s) => s.uncertain).length / log.length : 0,
    tokens,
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
  return out
}
