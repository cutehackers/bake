// Shared types for bake. Pure: no node built-ins, so the mod can import it.

export const STAGE_IDS = [
  'intake',
  'triage',
  'research',
  'interview',
  'spec',
  'spec-review',
  'slice',
  'plan',
  'implement',
  'accept',
  'verify',
  'review',
  'handoff',
] as const

export type StageId = (typeof STAGE_IDS)[number]

export function isStageId(value: unknown): value is StageId {
  return typeof value === 'string' && (STAGE_IDS as readonly string[]).includes(value)
}

// One rule of an adapter's stage_map (SPEC §4.9). The first rule that matches wins.
export interface StageRule {
  on: 'prompt' | 'pre' | 'post' | 'subagent_stop'
  // Regex matched against the whole tool name, e.g. "Agent" or "Edit|Write".
  tool?: string
  // Input field to test; dotted path. For prompts the field is the prompt text.
  field?: string
  // Regex (JavaScript syntax) tested against the field value. Arrays and objects are JSON-encoded.
  match?: string
  flags?: string
  // Only when the current stage is one of these. "none" means no stage yet.
  when?: (StageId | 'none')[]
  stage?: StageId
  route?: string
  // Set the route even when one is already set. A list replaces only those routes (D97).
  force_route?: boolean | string[]
  // "start": a gate question is open on the stage; "end": the answer came back.
  wait?: 'start' | 'end'
  // Entry into the workflow: clears done, route and waiting.
  reset?: boolean
  // The stage is a guess after this event; the pane shows "?".
  uncertain?: boolean
  // Display name of who is working, e.g. "specifier".
  actor?: string
  // Stages this event proves were passed without their own event (e.g. triage when a route starts).
  passes?: StageId[]
  // Why the stage stopped and waits on the person (D52); "$1" takes the first capture group, as in `route`.
  blocked?: string
}

export interface GraphNode {
  id: StageId
  label: string
  // Routes that pass this node. Absent means every route.
  routes?: string[]
}

export interface GraphRoute {
  id: string
  label: string
}

// A move back the graph expects (D52), and how many times it may happen.
export interface GraphRework {
  from: StageId
  to: StageId
  max?: number
}

export interface Graph {
  nodes: GraphNode[]
  routes: GraphRoute[]
  // The node after which the routes branch (drawn as a fork).
  branch_after?: StageId
  // Absent: every move back is a rework. Present: a move back not listed is drawn with "?".
  rework?: GraphRework[]
  // D95: moves back that are the normal flow (a wave's accept -> implement). Not a rework, not counted.
  cycles?: { from: StageId; to: StageId }[]
}

export interface Adapter {
  project: string
  // D92: `remote` (origin URL pattern) and/or `path` (absolute main worktree path, for a repository without origin).
  match?: { remote?: string; path?: string }
  status: 'approved' | 'inferred'
  skill?: string
  stage_map: StageRule[]
  graph: Graph
  verify?: { command: string; approved: boolean; test_count?: string }
  git?: { allowed_remotes: string[]; sensitive_paths: string[]; base?: string; protected?: string[] }
  // `branch`: the branch `create` makes, when the command names it itself (e.g. a team wrapper).
  worktree?: { create: string; dispose: string; branch?: string }
  // allowed_domains: hosts sandboxed commands may reach (D41), e.g. a package registry.
  headless?: { allowed_tools: string[]; allowed_domains?: string[] }
  limits?: { concurrent?: number; task_minutes?: number; daily_tasks?: number; daily_tokens?: number }
  specs_dir?: string
  project_layer?: { proposal_paths: string[] }
  gates?: { auto_approve: GateKind[] }
  retro?: { remind_after?: number }
  // D123: `prompt_signals` turns on the keyword source of correction candidates (off by default).
  candidates?: { prompt_signals?: boolean }
  monitor?: { sources: MonitorSource[] }
  // D68: regexes over repo-relative paths (slash separated) of the project skill's spec file and task files.
  artifacts?: { spec?: string; tasks?: string }
  // Where spec, task and research files live (spec 2026-11-12 D9). Overrides specs_dir and artifacts.
  layout?: SpecLayout
}

// Path templates relative to the repo root. Placeholders {id}, {n}, {slug}, {topic} each fill one segment.
export interface SpecLayout {
  spec: string
  tasks?: string
  research?: string
  // Alias -> file for documents without a spec id.
  named?: Record<string, string>
}

export type GateKind = 'interview' | 'triage' | 'spec-review' | 'slice' | 'plan'

// Gates that may never become automatic (D29).
export const GATE_FLOOR = ['pr-merge', 'push-gate', 'spec-review:boundary', 'project-proposal'] as const

export type MonitorSource =
  | { kind: 'ci'; branch?: string; workflow?: string }
  | { kind: 'command'; name: string; command: string }

// Normalized tool event, shared by hooks and the mod.
export type BakeEvent =
  | { kind: 'prompt'; text: string }
  | {
      kind: 'tool'
      phase: 'pre' | 'post'
      tool: string
      input: Record<string, unknown>
      agentId?: string
    }
  | { kind: 'subagent_stop'; agentType: string }

export interface StageState {
  v: 1
  session_id: string
  project: string
  stage: StageId | null
  route: string | null
  done: StageId[]
  waiting: boolean
  uncertain: boolean
  actor: string | null
  // When the workflow was last entered, to merge a typed slash command with a Skill call.
  entered_at: number | null
  updated_at: number
  // D52: the move back this stage is part of, until the stage it came back from is reached again.
  rework?: Rework | null
  // D52: moves back so far, by "<from>><to>".
  rounds?: Record<string, number>
  // D52: why the current stage stopped and waits on the person.
  blocked?: string | null
}

// "rework": back from `from` to fix what it found. "route": back after the route changed from `route`.
export interface Rework {
  kind: 'rework' | 'route'
  from: StageId
  round: number
  max?: number
  route?: string
}

export function emptyState(sessionId: string, project: string, now: number): StageState {
  return {
    v: 1,
    session_id: sessionId,
    project,
    stage: null,
    route: null,
    done: [],
    waiting: false,
    uncertain: false,
    actor: null,
    entered_at: null,
    updated_at: now,
    rework: null,
    rounds: {},
    blocked: null,
  }
}

export type Severity = 'blocker' | 'major' | 'minor'
export type CorrectionSource = 'human' | 'ci' | 'revert' | 'regression-fix' | 'monitor'
export type CorrectionStatus = 'open' | 'promoted' | 'dismissed'

export interface Correction {
  id: string
  created_at: string
  project: string
  session_id?: string
  run_id?: string
  stage: StageId | 'conversation'
  target: string
  basis?: string
  source: CorrectionSource
  severity: Severity
  status: CorrectionStatus
  promoted_to?: string
  refs: string[]
  produced: string
  corrected_to: string
  reason: string
}
