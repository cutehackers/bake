// Adapter selection, the project key (D30), schema checks, and the built-in /bake adapter (§4.7).
// Pure.

import { STAGE_IDS, isStageId } from './types.ts'
import type { Adapter, Graph, StageRule } from './types.ts'
import { hasFixedFolder, validateLayout } from './speclayout.ts'

// Glob-like pattern for match.remote: "*" matches any run of characters.
export function remoteMatches(pattern: string, remote: string): boolean {
  const re = new RegExp('^' + pattern.split('*').map(escapeRegex).join('.*') + '$', 'i')
  return re.test(normalizeRemote(remote)) || re.test(remote)
}

function escapeRegex(s: string): string {
  return s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
}

// git@github.com:org/repo.git and https://github.com/org/repo -> github.com/org/repo
export function normalizeRemote(remote: string): string {
  let r = remote.trim()
  r = r.replace(/^[a-z+]+:\/\//i, '')
  r = r.replace(/^[^@/]+@/, '')
  r = r.replace(/^([^/:]+):(?!\d)/, '$1/')
  r = r.replace(/\.git$/, '')
  r = r.replace(/\/+$/, '')
  return r
}

export function repoNameFromRemote(remote: string): string {
  const parts = normalizeRemote(remote).split('/')
  return parts[parts.length - 1] || ''
}

export interface ProjectContext {
  // `origin` URL, or null when there is none.
  remote: string | null
  // Absolute path of the main worktree (parent of `git rev-parse --git-common-dir`).
  mainWorktree: string
}

// D92: a remote pattern first, then `match.path` against the main worktree (a repository without origin).
export function selectAdapter(adapters: Adapter[], ctx: ProjectContext): Adapter | null {
  const remote = ctx.remote
  if (remote) {
    for (const a of adapters) {
      if (a.match?.remote && remoteMatches(a.match.remote, remote)) return a
    }
  }
  const main = trimSlash(ctx.mainWorktree)
  return adapters.find((a) => a.match?.path && trimSlash(a.match.path) === main) ?? null
}

function trimSlash(p: string): string {
  return p.length > 1 ? p.replace(/\/+$/, '') : p
}

// D30: adapter project, else origin repo name, else the main worktree folder name.
export function projectKey(adapter: Adapter | null, ctx: ProjectContext): string {
  if (adapter) return adapter.project
  if (ctx.remote) {
    const name = repoNameFromRemote(ctx.remote)
    if (name) return sanitizeKey(name)
  }
  const segs = ctx.mainWorktree.replace(/\/+$/, '').split('/')
  return sanitizeKey(segs[segs.length - 1] || 'unknown')
}

export function sanitizeKey(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]/g, '-').replace(/^-+|-+$/g, '') || 'unknown'
}

export interface ValidationError {
  path: string
  message: string
}

export function validateAdapter(value: unknown): ValidationError[] {
  const errs: ValidationError[] = []
  const a = value as Partial<Adapter> | null
  if (!a || typeof a !== 'object') return [{ path: '', message: 'adapter must be an object' }]
  if (typeof a.project !== 'string' || !/^[A-Za-z0-9._-]+$/.test(a.project)) {
    errs.push({ path: 'project', message: 'project must be a non-empty key of [A-Za-z0-9._-]' })
  }
  if (a.status !== 'approved' && a.status !== 'inferred') {
    errs.push({ path: 'status', message: 'status must be "approved" or "inferred"' })
  }
  if (a.match !== undefined) {
    const m = a.match as { remote?: unknown; path?: unknown } | null
    if (!m || typeof m !== 'object' || Array.isArray(m) || (m.remote === undefined && m.path === undefined)) {
      errs.push({ path: 'match', message: 'match must have remote or path' })
    } else {
      if (m.remote !== undefined && typeof m.remote !== 'string') errs.push({ path: 'match.remote', message: 'match.remote must be a string' })
      if (m.path !== undefined && (typeof m.path !== 'string' || !m.path.startsWith('/'))) errs.push({ path: 'match.path', message: 'match.path must be an absolute path' })
    }
  }
  // D93: a specs_dir with no fixed folder would make the whole repository the edit scope of unattended runs.
  if (a.specs_dir !== undefined) {
    if (typeof a.specs_dir !== 'string') errs.push({ path: 'specs_dir', message: 'must be a non-empty string' })
    else if (!hasFixedFolder(a.specs_dir.replace(/^\/+/, ''))) errs.push({ path: 'specs_dir', message: 'must start with a fixed folder' })
  }
  if (a.skill !== undefined && typeof a.skill !== 'string') {
    errs.push({ path: 'skill', message: 'skill must be a string' })
  }
  if (!Array.isArray(a.stage_map)) {
    errs.push({ path: 'stage_map', message: 'stage_map must be an array' })
  } else {
    a.stage_map.forEach((r, i) => errs.push(...validateRule(r, `stage_map[${i}]`)))
  }
  // Without a skill, /bake's built-in graph is used, so the graph may be empty.
  const needsGraph = typeof a.skill === 'string'
  if (!a.graph || !Array.isArray(a.graph.nodes) || (needsGraph && a.graph.nodes.length === 0)) {
    errs.push({ path: 'graph.nodes', message: needsGraph ? 'graph.nodes must be a non-empty array when skill is set' : 'graph.nodes must be an array' })
  } else {
    a.graph.nodes.forEach((n, i) => {
      if (!isStageId(n.id)) errs.push({ path: `graph.nodes[${i}].id`, message: `unknown stage id "${n.id}"` })
      if (typeof n.label !== 'string') errs.push({ path: `graph.nodes[${i}].label`, message: 'label must be a string' })
    })
    if (!Array.isArray(a.graph.routes)) errs.push({ path: 'graph.routes', message: 'graph.routes must be an array' })
    if (a.graph.cycles !== undefined) {
      if (!Array.isArray(a.graph.cycles)) errs.push({ path: 'graph.cycles', message: 'graph.cycles must be an array' })
      else
        a.graph.cycles.forEach((e, i) => {
          if (!isStageId(e?.from) || !isStageId(e?.to)) errs.push({ path: `graph.cycles[${i}]`, message: 'from and to must be stage ids' })
        })
    }
    if (a.graph.rework !== undefined) {
      if (!Array.isArray(a.graph.rework)) errs.push({ path: 'graph.rework', message: 'graph.rework must be an array' })
      else
        a.graph.rework.forEach((e, i) => {
          if (!isStageId(e?.from) || !isStageId(e?.to)) errs.push({ path: `graph.rework[${i}]`, message: 'from and to must be stage ids' })
          if (e?.max !== undefined && !(Number.isInteger(e.max) && e.max > 0)) errs.push({ path: `graph.rework[${i}].max`, message: 'max must be a positive integer' })
        })
    }
  }
  if (a.verify !== undefined) {
    if (typeof a.verify.command !== 'string') errs.push({ path: 'verify.command', message: 'must be a string' })
    if (typeof a.verify.approved !== 'boolean') errs.push({ path: 'verify.approved', message: 'must be a boolean' })
    if (a.verify.test_count !== undefined && !isRegex(a.verify.test_count)) {
      errs.push({ path: 'verify.test_count', message: 'must be a valid regex' })
    }
  }
  if (a.git !== undefined) {
    if (!Array.isArray(a.git.allowed_remotes)) errs.push({ path: 'git.allowed_remotes', message: 'must be an array' })
    if (!Array.isArray(a.git.sensitive_paths)) errs.push({ path: 'git.sensitive_paths', message: 'must be an array' })
  }
  if (a.worktree !== undefined) {
    if (typeof a.worktree.create !== 'string') errs.push({ path: 'worktree.create', message: 'must be a string' })
    if (typeof a.worktree.dispose !== 'string') errs.push({ path: 'worktree.dispose', message: 'must be a string' })
    if (a.worktree.branch !== undefined && !/\{(slug|task)\}/.test(a.worktree.branch)) errs.push({ path: 'worktree.branch', message: 'must contain {slug} or {task}' })
  }
  if (a.headless !== undefined && !Array.isArray(a.headless.allowed_tools)) {
    errs.push({ path: 'headless.allowed_tools', message: 'must be an array' })
  } else if (a.headless) {
    // Edit and Write are scoped by bake (worktree and specs, D41); a prefixed rule would escape that.
    a.headless.allowed_tools.forEach((t, i) => {
      if (/^(Edit|Write|MultiEdit|NotebookEdit)\(/.test(t)) errs.push({ path: `headless.allowed_tools[${i}]`, message: 'Edit and Write take no path here; bake scopes them to the worktree' })
    })
  }
  if (a.limits !== undefined) {
    for (const k of ['concurrent', 'task_minutes', 'daily_tasks', 'daily_tokens'] as const) {
      const v = a.limits[k]
      if (v !== undefined && (!Number.isInteger(v) || v < 1)) {
        errs.push({ path: `limits.${k}`, message: 'must be a positive integer' })
      }
    }
  }
  if (a.project_layer !== undefined && !Array.isArray(a.project_layer.proposal_paths)) {
    errs.push({ path: 'project_layer.proposal_paths', message: 'must be an array' })
  }
  if (a.candidates !== undefined) {
    const c = a.candidates as { prompt_signals?: unknown } | null
    if (!c || typeof c !== 'object' || Array.isArray(c)) errs.push({ path: 'candidates', message: 'must be an object' })
    else if (c.prompt_signals !== undefined && typeof c.prompt_signals !== 'boolean') errs.push({ path: 'candidates.prompt_signals', message: 'must be a boolean' })
  }
  // D68: an invalid pattern is not an error here (it would drop the whole adapter); it matches nothing.
  if (a.artifacts !== undefined) {
    if (!a.artifacts || typeof a.artifacts !== 'object' || Array.isArray(a.artifacts)) {
      errs.push({ path: 'artifacts', message: 'must be an object' })
    } else {
      for (const k of ['spec', 'tasks'] as const) {
        if (a.artifacts[k] !== undefined && typeof a.artifacts[k] !== 'string') errs.push({ path: `artifacts.${k}`, message: 'must be a string' })
      }
    }
  }
  // spec 2026-11-12 F7: a bad template drops the adapter, like any other error. Old fields beside it are not errors.
  if (a.layout !== undefined) errs.push(...validateLayout(a.layout))
  return errs
}

// D68: does a repo-relative path match an `artifacts` pattern? A missing or invalid pattern matches nothing.
export function artifactMatches(pattern: string | undefined, relPath: string): boolean {
  if (typeof pattern !== 'string') return false
  try {
    return new RegExp(pattern).test(relPath)
  } catch {
    return false
  }
}

function isRegex(s: unknown): boolean {
  if (typeof s !== 'string') return false
  try {
    new RegExp(s)
    return true
  } catch {
    return false
  }
}

function validateRule(r: StageRule, path: string): ValidationError[] {
  const errs: ValidationError[] = []
  if (!['prompt', 'pre', 'post', 'subagent_stop'].includes(r?.on)) {
    errs.push({ path: `${path}.on`, message: 'on must be prompt | pre | post | subagent_stop' })
  }
  if (r.stage !== undefined && !isStageId(r.stage)) errs.push({ path: `${path}.stage`, message: `unknown stage id "${r.stage}"` })
  if (r.match !== undefined && !isRegex(r.match)) errs.push({ path: `${path}.match`, message: 'invalid regex' })
  if (r.tool !== undefined && !isRegex(r.tool)) errs.push({ path: `${path}.tool`, message: 'invalid regex' })
  if (r.force_route !== undefined && typeof r.force_route !== 'boolean' && !(Array.isArray(r.force_route) && r.force_route.every((x) => typeof x === 'string'))) {
    errs.push({ path: `${path}.force_route`, message: 'force_route must be true, false or a list of route ids' })
  }
  if (r.when !== undefined) {
    for (const w of r.when) if (w !== 'none' && !isStageId(w)) errs.push({ path: `${path}.when`, message: `unknown stage id "${w}"` })
  }
  return errs
}

// The built-in graph and stage map used by /bake (no adapter, or an adapter without `skill`).
export const BAKE_GRAPH: Graph = {
  routes: [
    { id: 'direct', label: 'Direct' },
    // D131, D136: try the design in throwaway code first, then write a short spec; its gate only when decisions remain.
    { id: 'spike-first', label: 'Try first' },
    { id: 'design-first', label: 'Design first' },
    { id: 'research-first', label: 'Research first' },
  ],
  branch_after: 'triage',
  nodes: [
    { id: 'intake', label: 'Intake' },
    { id: 'triage', label: 'Triage' },
    { id: 'research', label: 'Research', routes: ['research-first', 'spike-first'] },
    { id: 'interview', label: 'Interview', routes: ['design-first', 'research-first'] },
    { id: 'spec', label: 'Spec', routes: ['design-first', 'research-first', 'spike-first'] },
    { id: 'spec-review', label: 'Spec review', routes: ['design-first', 'research-first', 'spike-first'] },
    { id: 'slice', label: 'Task breakdown', routes: ['design-first', 'research-first'] },
    { id: 'plan', label: 'Plan' },
    { id: 'implement', label: 'Implementation' },
    { id: 'accept', label: 'Acceptance' },
    { id: 'verify', label: 'Verification' },
    { id: 'review', label: 'Code review' },
    { id: 'handoff', label: 'Handoff' },
  ],
  // D52: the moves back /bake expects. Review rework stops after three rounds (§8).
  rework: [
    { from: 'spec-review', to: 'spec' },
    { from: 'slice', to: 'spec' },
    { from: 'accept', to: 'implement' },
    { from: 'verify', to: 'implement' },
    { from: 'review', to: 'implement', max: 3 },
    { from: 'handoff', to: 'implement' },
    // A stopped handoff is fixed by verifying or reviewing the commit again.
    { from: 'handoff', to: 'verify' },
    { from: 'handoff', to: 'review' },
  ],
}

const AGENT = (name: string): string => `^(?:[\\w-]+:)?${name}$`

// A bake command at the start of the command line (optionally `node <path>/bake.ts`), so text inside a
// quoted argument such as a question never matches.
const BAKE_CMD = '^\\s*(?:node\\s+\\S*/)?(?:\\S*/)?bake(?:\\.ts)?\\s+'

// Waits that are the same for every skill: unattended questions (D26), and the merge once a pull request
// opened (stage.ts postInput sets _pr_opened).
export const ASK_RULES: StageRule[] = [
  { on: 'pre', tool: 'Bash', field: 'command', match: `${BAKE_CMD}ask(?:\\s|$)`, wait: 'start' },
  { on: 'prompt', match: '^Answer to your question', wait: 'end' },
  { on: 'post', tool: 'Bash', field: '_pr_opened', match: '.', stage: 'handoff', wait: 'start' },
  { on: 'post', tool: 'Bash', field: '_handoff_stopped', match: '^(.+)$', stage: 'handoff', wait: 'start', blocked: '$1' },
]

// bake's own agents (D69: also appended to a skill adapter's map).
export const BAKE_AGENT_RULES: StageRule[] = [
  { on: 'pre', tool: 'Agent', field: 'subagent_type', match: AGENT('bake-specifier'), stage: 'spec', actor: 'bake-specifier' },
  { on: 'pre', tool: 'Agent', field: 'subagent_type', match: AGENT('bake-tasker'), stage: 'slice', actor: 'bake-tasker' },
  { on: 'pre', tool: 'Agent', field: 'subagent_type', match: AGENT('bake-implementer'), stage: 'implement', actor: 'bake-implementer' },
  { on: 'pre', tool: 'Agent', field: 'subagent_type', match: AGENT('bake-reviewer'), stage: 'review', actor: 'bake-reviewer' },
]

// A typed /bake or a Skill(bake) call starts a run. D114: a skill adapter gets these too, because /bake may
// hand over by reading the project skill file, which makes no Skill event for the adapter's own entry rule.
export const BAKE_ENTRY_RULES: StageRule[] = [
  { on: 'prompt', match: '^/(?:bake:)?bake(?:\\s|$)', stage: 'intake', reset: true },
  { on: 'pre', tool: 'Skill', field: 'skill', match: '^(?:bake:)?bake$', stage: 'intake', reset: true },
]

// The /bake skill announces each stage with `bake stage <id>`, so the map is exact.
export const BAKE_STAGE_MAP: StageRule[] = [
  ...BAKE_ENTRY_RULES,
  ...STAGE_IDS.map(
    (id): StageRule => ({
      on: 'pre',
      tool: 'Bash',
      field: 'command',
      match: `${BAKE_CMD}stage ${id.replace('-', '\\-')}(?:\\s|$)`,
      stage: id,
    }),
  ),
  { on: 'pre', tool: 'Bash', field: 'command', match: `${BAKE_CMD}route (direct|spike-first|design-first|research-first)(?:\\s|$)`, route: '$1', force_route: true },
  ...BAKE_AGENT_RULES,
  // Actions that prove a stage even when its announcement was skipped.
  { on: 'pre', tool: 'Edit|Write|MultiEdit|NotebookEdit', when: ['intake', 'triage', 'plan'], stage: 'implement', passes: ['triage'] },
  // D52: changing files after implementation is fixing what a later stage found. Spec folders and $BAKE_HOME
  // (task files, notes) are not the change.
  { on: 'pre', tool: 'Edit|Write|MultiEdit|NotebookEdit', when: ['accept', 'verify', 'review', 'handoff'], field: 'file_path', match: '^(?!.*(?:/specs/|/\\.bake/))', stage: 'implement' },
  { on: 'pre', tool: 'Bash', field: 'command', match: `${BAKE_CMD}verify(?:\\s|$)`, stage: 'verify' },
  { on: 'pre', tool: 'Bash', field: 'command', match: `${BAKE_CMD}handoff(?:\\s|$)`, stage: 'handoff' },
  ...ASK_RULES,
  { on: 'pre', tool: 'AskUserQuestion', wait: 'start' },
  { on: 'post', tool: 'AskUserQuestion', wait: 'end' },
]

export function builtinAdapter(project: string): Adapter {
  return {
    project,
    status: 'approved',
    stage_map: BAKE_STAGE_MAP,
    graph: BAKE_GRAPH,
  }
}

// D115: register or rename the project skill. Entry rules (a reset on a prompt or a Skill call) are replaced by
// the two for `name`; a verify rule comes from verify.command when no rule maps to verify; an empty graph
// becomes the /bake graph. Everything else stays. Pure: `bake adapter approve --skill` writes the result.
const SKILL_NAME = /^(?:[\w-]+:)?[\w-]+$/
const reLiteral = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
const isEntryRule = (r: StageRule) => r.reset === true && (r.on === 'prompt' || r.tool === 'Skill')

export function withSkill(a: Adapter, name: string): Adapter {
  if (!SKILL_NAME.test(name) || /^(?:bake:)?bake$/.test(name)) {
    throw new Error(`skill must be a skill name ([\\w-]+ or <plugin>:[\\w-]+) other than bake: ${JSON.stringify(name)}`)
  }
  const bare = reLiteral(name.split(':').at(-1)!)
  const entry: StageRule[] = [
    { on: 'prompt', match: `^/(?:[\\w-]+:)?${bare}(?:\\s|$)`, stage: 'intake', reset: true },
    { on: 'pre', tool: 'Skill', field: 'skill', match: `^(?:[\\w-]+:)?${bare}$`, stage: 'intake', reset: true },
  ]
  const rest = a.stage_map.filter((r) => !isEntryRule(r))
  const command = a.verify?.command?.trim()
  const verify: StageRule[] = command && !rest.some((r) => r.stage === 'verify') ? [{ on: 'pre', tool: 'Bash', field: 'command', match: reLiteral(command), stage: 'verify' }] : []
  return { ...a, skill: name, stage_map: [...entry, ...rest, ...verify], graph: a.graph?.nodes?.length ? a.graph : BAKE_GRAPH }
}

// The adapter used for stage detection: the selected adapter when it names a skill,
// otherwise the built-in /bake adapter merged with whatever F1 fields the selected adapter carries.
export function effectiveAdapter(selected: Adapter | null, project: string): Adapter {
  // D69: a skill adapter also reads bake's own agents, after its own rules. `bake stage` rules are not
  // appended. D114: the /bake entry rules are, after the adapter's own rules.
  if (selected?.skill) return { ...selected, stage_map: [...ASK_RULES, ...selected.stage_map, ...BAKE_ENTRY_RULES, ...BAKE_AGENT_RULES] }
  const base = builtinAdapter(project)
  if (!selected) return base
  return { ...selected, stage_map: [...selected.stage_map, ...BAKE_STAGE_MAP], graph: selected.graph?.nodes?.length ? selected.graph : BAKE_GRAPH }
}
