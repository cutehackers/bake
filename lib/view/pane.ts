// The pane's model (D16, D21; spec 2026-11-24-arch-restructure D10): what the workflow pane shows and every fixed
// text in it. Pure. lib/draw turns the model into terminal lines and SVG; this file knows nothing of drawing.

import type { Graph, GraphNode, StageState } from '../types.ts'
import type { TaskView } from '../record/fold.ts'
import { stageFact } from '../record/progress.ts'

export type NodeStatus = 'done' | 'current' | 'waiting' | 'skipped' | 'pending' | 'off-route'

export function onRoute(node: GraphNode, route: string | null): boolean {
  if (!node.routes || route === null) return true
  return node.routes.includes(route)
}

export function nodeStatus(graph: Graph, state: StageState, node: GraphNode): NodeStatus {
  const cur = graph.nodes.findIndex((n) => n.id === state.stage)
  const idx = graph.nodes.indexOf(node)
  // What runs now or ran wins over the route: a stage the session is in is drawn even off the route.
  if (node.id === state.stage) return state.waiting ? 'waiting' : 'current'
  // Going back to an earlier stage (rework) makes the later stages work to do again.
  const later = cur >= 0 && idx > cur
  if (state.done.includes(node.id) && !later) return 'done'
  if (state.route !== null && !onRoute(node, state.route)) return 'off-route'
  if (cur >= 0 && idx < cur) return 'skipped'
  return 'pending'
}

// What each stage is for, in the person's terms (SPEC §4.6). Stage ids are core vocabulary, so this table
// belongs to core; labels still come from the adapter graph.
type PhaseId = 'understand' | 'design' | 'build' | 'check' | 'deliver'

const PHASE_LABEL: Record<PhaseId, string> = { understand: 'UNDERSTAND', design: 'DESIGN', build: 'BUILD', check: 'CHECK', deliver: 'DELIVER' }

// `you`: what the person does when the stage waits on them. `maybe`: the stage asks only when it has to
// (interview when purpose or limits are open, plan when the change touches a contract, a boundary,
// security or dependencies).
const STAGE_INFO: Record<string, { phase: PhaseId; doing: string; you?: string; maybe?: boolean }> = {
  intake: { phase: 'understand', doing: 'Reading the request and the project rules' },
  triage: { phase: 'understand', doing: 'Choosing a route for this change' },
  research: { phase: 'design', doing: 'Researching the open questions' },
  interview: { phase: 'design', doing: 'Settling purpose, limits and success', you: 'Answer the questions in the chat.', maybe: true },
  spec: { phase: 'design', doing: 'Writing the spec' },
  'spec-review': { phase: 'design', doing: 'Going through the spec and its open decisions', you: 'Read the spec, then answer the question in the chat.' },
  slice: { phase: 'design', doing: 'Splitting the work into tasks', you: 'Approve, merge or split the tasks in the chat.' },
  plan: { phase: 'build', doing: 'Planning the files and connection points', you: 'Check the files and connection points, then answer in the chat.', maybe: true },
  implement: { phase: 'build', doing: 'Writing code, tests first' },
  accept: { phase: 'build', doing: 'Checking each result against the request' },
  verify: { phase: 'check', doing: "Running the project's checks" },
  review: { phase: 'check', doing: 'Reviewing the change' },
  handoff: { phase: 'deliver', doing: 'Opening the pull request', you: 'Review and merge the pull request.' },
}

const ASK_IN_CHAT = 'Answer the question in the chat.'
const SEE_INBOX = 'See the inbox (/bake-floor).'

// The tag beside a step or phase that will ask the person.
export const YOU_TAG = 'you'

export interface PaneStep {
  id: string
  label: string
  status: NodeStatus
  you: boolean
  note: string
}

export interface PanePhase {
  id: string
  label: string
  status: NodeStatus
  // Only the phase that holds the current stage lists its steps; the others fold into `summary`.
  open: boolean
  steps: PaneStep[]
  summary: string
  you: boolean
}

export interface PaneModel {
  // D121: `Bake · <project> · <skill>`, and the branch on the line under it (null: no line).
  title: string
  branch: string | null
  // The current stage label (with ` ?` when uncertain, without the route arrow), or null before a stage.
  stage: string | null
  progress: string
  card: { kind: 'now' | 'you' | 'idle'; heading: string; body: string; next: string | null }
  phases: PanePhase[]
  choices: string | null
  offRoute: string[]
  // D45: the task this session points at (a line under the title), and the line saying another session holds it.
  task: string | null
  elsewhere: string | null
  // D54: `Spec: <spec title>` above the task line, or null when the task has no spec.
  spec: string | null
}

// The line naming the stages the route leaves out, or null when it leaves none out.
export function offRouteText(m: PaneModel): string | null {
  return m.offRoute.length ? `Not on this route: ${m.offRoute.join(', ')}` : null
}

// What the own-session pane knows about the task its session points at (D45 §3.9).
export interface PaneTaskContext {
  id: string
  title: string | null
  holder: string | null
  // True when this session holds the task, or nobody does.
  mine: boolean
  ended: 'pr' | 'abandoned' | null
  archived: boolean
  // D54: the spec title, or the spec id when the title is not known; null (or absent) when the task has no spec.
  spec?: string | null
  // D73: drawn from the /bake-pane pick list, view only. This session neither holds nor binds it.
  picked?: boolean
}

// The pane's task facts from the task record's view (spec 2026-11-24-arch-restructure I4). `specTitle` is the spec
// file's title when it was read; the spec id stands in for it. A picked task (D73) is never this session's.
export function paneTaskContext(
  id: string,
  view: TaskView | null,
  o: { sessionId: string | null; archived: boolean; specTitle: string | null; picked?: boolean },
): PaneTaskContext {
  const holder = view?.holder ?? null
  return {
    id,
    title: view?.title ?? null,
    holder,
    mine: o.picked ? false : holder === null || holder === o.sessionId,
    ended: view?.ended?.reason ?? null,
    archived: o.archived,
    spec: view?.specId ? (o.specTitle ?? view.specId) : null,
    ...(o.picked ? { picked: true } : {}),
  }
}

const OTHER_SESSION = 'Answer in the other session.'

function taskLine(ctx: PaneTaskContext): string {
  const name = `Task: ${ctx.title ?? ctx.id}`
  if (ctx.archived) return `${name} · archived`
  if (ctx.ended === 'pr') return `${name} · ended (PR opened)`
  if (ctx.ended === 'abandoned') return `${name} · abandoned`
  return name
}

function phaseOf(id: string): PhaseId {
  return STAGE_INFO[id]?.phase ?? 'build'
}

function phaseStatus(steps: PaneStep[]): NodeStatus {
  if (steps.some((st) => st.status === 'current' || st.status === 'waiting')) return 'current'
  if (steps.every((st) => st.status === 'skipped')) return 'skipped'
  if (steps.every((st) => st.status === 'done' || st.status === 'skipped')) return 'done'
  return 'pending'
}

function joinOr(xs: string[]): string {
  return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`
}

export function paneModel(graph: Graph, state: StageState, skill: string, ctx?: PaneTaskContext, branch: string | null = null): PaneModel {
  const routeLabel = graph.routes.find((r) => r.id === state.route)?.label ?? state.route
  const guess = stageFact(state)
  const statusOf = (n: GraphNode) => nodeStatus(graph, state, n)
  // Before a route is chosen only the shared stages are drawn; a stage that ran or runs now always is.
  const drawn = graph.nodes.filter((n) => {
    const st = statusOf(n)
    if (st === 'off-route') return false
    return state.route !== null || !n.routes || st === 'current' || st === 'waiting' || st === 'done'
  })
  const offRoute: string[] = []
  if (state.route !== null) {
    // A phase the route skips entirely is named once ("Design"), otherwise the skipped stages are listed.
    for (const pid of Object.keys(PHASE_LABEL) as PhaseId[]) {
      const own = graph.nodes.filter((n) => phaseOf(n.id) === pid)
      const off = own.filter((n) => !drawn.includes(n))
      if (!off.length) continue
      if (off.length === own.length) offRoute.push(PHASE_LABEL[pid][0] + PHASE_LABEL[pid].slice(1).toLowerCase())
      else offRoute.push(...off.map((n) => n.label))
    }
  }
  const steps: PaneStep[] = drawn.map((n) => {
    const status = statusOf(n)
    const label = n.label + (n.id === guess.stage && guess.uncertain ? ' ?' : '') + (n.id === graph.branch_after && routeLabel ? ` → ${routeLabel}` : '')
    // "you" is a warning ahead of time, so a finished step no longer carries it.
    const you = Boolean(STAGE_INFO[n.id]?.you) && status !== 'done' && status !== 'skipped'
    // D52: a stage that sent work back before runs again as its next round (a second review).
    const back = Object.entries(state.rounds ?? {}).reduce((sum, [k, v]) => (k.startsWith(n.id + '>') ? sum + v : sum), 0)
    const round = back > 0 && (status === 'current' || status === 'waiting') ? `round ${back + 1}` : ''
    return { id: n.id, label, status, you, note: status === 'skipped' ? 'skipped' : round }
  })
  // Phases are runs of neighbouring stages in graph order, so an unusual graph still reads top to bottom.
  const phases: PanePhase[] = []
  for (const st of steps) {
    const pid = phaseOf(st.id)
    const last = phases[phases.length - 1]
    if (last && last.id === pid) last.steps.push(st)
    else phases.push({ id: pid, label: PHASE_LABEL[pid], status: 'pending', open: false, steps: [st], summary: '', you: false })
  }
  for (const p of phases) {
    p.status = phaseStatus(p.steps)
    p.open = p.status === 'current' || (state.stage === null && p === phases[0])
    p.summary = p.steps.map((st) => st.label).join(', ')
    p.you = !p.open && p.steps.some((st) => st.you && st.status === 'pending')
  }

  const cur = steps.find((st) => st.id === state.stage)
  const index = cur ? steps.indexOf(cur) + 1 : 0
  const triagePassed = state.done.includes('triage') || (state.stage !== null && state.stage !== 'intake' && state.stage !== 'triage')
  const where = index ? ` · step ${index}` : ''
  const progress =
    state.stage === null ? '' : routeLabel ? `${routeLabel}${index ? ` · step ${index} of ${steps.length}` : ''}` : `${triagePassed ? 'Route not announced' : 'Route not chosen yet'}${where}`
  const info = state.stage ? STAGE_INFO[state.stage] : undefined
  const label = cur?.label.replace(/ → .*$/, '') ?? state.stage ?? ''
  // Before a route is chosen the next stage is not known yet; the choices under triage say what can come.
  const after = cur && state.route !== null ? steps.slice(steps.indexOf(cur) + 1).find((st) => st.status === 'pending') : undefined
  const asks = after?.you ? (STAGE_INFO[after.id]?.maybe ? ' · you may be asked' : ' · you will be asked') : ''
  const next = after ? `Next: ${after.label}${asks}` : null
  // D52: why this stage runs again.
  const rw = state.rework ?? null
  const fromLabel = rw ? (graph.nodes.find((n) => n.id === rw.from)?.label ?? rw.from) : ''
  const again = !rw
    ? ''
    : rw.kind === 'route'
      ? ` · route changed from ${graph.routes.find((r) => r.id === rw.route)?.label ?? rw.route ?? 'another route'}`
      : ` · rework after ${fromLabel}, round ${rw.round}${rw.max ? ` of ${rw.max}` : ''}`
  let card: PaneModel['card']
  if (state.stage === null) card = { kind: 'idle', heading: 'Not started', body: `Run /${skill} <task> to start.`, next: null }
  else if (state.waiting && state.blocked) card = { kind: 'you', heading: `YOUR TURN · ${label} stopped`, body: ctx ? `${state.blocked}. ${SEE_INBOX}` : `${state.blocked}.`, next: null }
  else if (state.waiting) card = { kind: 'you', heading: `YOUR TURN · ${label}`, body: ctx && !ctx.mine ? OTHER_SESSION : (info?.you ?? ASK_IN_CHAT), next }
  else {
    const doing = state.stage === 'triage' && routeLabel ? `Route chosen: ${routeLabel}` : (info?.doing ?? 'Working')
    card = { kind: 'now', heading: `Now · ${label}`, body: `${doing}${state.actor ? ` (${state.actor})` : ''}${again}`, next }
  }
  const choices = state.route === null && !triagePassed && graph.routes.length ? `Next: ${joinOr(graph.routes.map((r) => r.label))}` : null
  const task = ctx ? taskLine(ctx) : null
  const elsewhere = ctx?.picked
    ? (ctx.holder ? `Held by session ${ctx.holder.slice(0, 8)} · view only` : 'No session holds it · view only')
    : ctx && !ctx.mine && ctx.holder ? `Continued in session ${ctx.holder.slice(0, 8)} · /bake-floor` : null
  const spec = ctx?.spec ? `Spec: ${ctx.spec}` : null
  return { title: `Bake · ${state.project} · ${skill}`, branch: branch || null, stage: state.stage === null ? null : label, progress, card, phases, choices, offRoute, task, elsewhere, spec }
}
