// Mixed-flow detection (SPEC D69, D70). Decides when a session mixes the project skill's flow with
// bake's: (a) implement twice with no slice, (b) implement after a spec edit past slice with no slice
// between. Pure: no node built-ins. The hook keeps `flow` in the session state file and writes the inbox item.

import { STAGE_IDS } from './types.ts'
import type { StageId } from './types.ts'

export type FlowWarning = 'a' | 'b'

export interface Flow {
  // Main-session Agent calls that stage_map moved to slice / implement (D69: counted by stage, not name).
  slice: number
  implement: number
  // A linked spec path was edited while the stage was slice or later (D70), and no slice call since.
  spec_edited: boolean
  // Warning kinds already given in this run. Each kind is given once.
  warned: FlowWarning[]
}

export interface FlowInput {
  // The stage an Agent call moved the session to, or null when the event moved nothing.
  moved: StageId | null
  // The event edited a linked spec path.
  spec_edited: boolean
  // The session's stage when the event happened.
  stage: StageId | null
  // The session holds an open task (rule (a) needs one).
  has_task: boolean
  // The event came from inside a subagent. Such events count nothing: not spec edits, not calls.
  subagent?: boolean
}

export interface FlowStep {
  flow: Flow
  warning: FlowWarning | null
}

export function emptyFlow(): Flow {
  return { slice: 0, implement: 0, spec_edited: false, warned: [] }
}

const SLICE_INDEX = STAGE_IDS.indexOf('slice')

// D70: at slice or later the spec has passed spec-review.
export function afterSlice(stage: StageId | null): boolean {
  return stage !== null && STAGE_IDS.indexOf(stage) >= SLICE_INDEX
}

// One event. When (a) and (b) both apply on the same call, (a) is given now and (b) stays pending
// (spec_edited is kept), so the next implement call gives it.
export function stepFlow(flow: Flow, input: FlowInput): FlowStep {
  const next: Flow = { ...flow, warned: [...flow.warned] }
  if (input.subagent) return { flow: next, warning: null }

  if (input.spec_edited && afterSlice(input.stage)) next.spec_edited = true

  if (input.moved === 'slice') {
    next.slice += 1
    next.spec_edited = false
    return { flow: next, warning: null }
  }
  if (input.moved !== 'implement') return { flow: next, warning: null }

  next.implement += 1
  let warning: FlowWarning | null = null
  if (input.has_task && next.slice === 0 && next.implement === 2 && !next.warned.includes('a')) warning = 'a'
  else if (next.spec_edited && !next.warned.includes('b')) warning = 'b'
  if (warning) next.warned.push(warning)
  return { flow: next, warning }
}
