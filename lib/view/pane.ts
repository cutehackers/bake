// The pane's model (D16, D21, D128; spec 2026-11-24-arch-restructure D10, spec 2026-12-07-pane-one-thing): what the
// workflow pane shows, in which order, and every fixed text in it. Pure. lib/draw turns the model into terminal lines
// and SVG; this file knows nothing of drawing.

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

// What each stage is for, in the person's terms (SPEC §4.6, D128). Stage ids are core vocabulary, so this table
// belongs to core; labels still come from the adapter graph.
type PhaseId = 'understand' | 'design' | 'build' | 'check' | 'deliver'

const PHASE_LABEL: Record<PhaseId, string> = { understand: 'Understand', design: 'Design', build: 'Build', check: 'Check', deliver: 'Deliver' }

// `doing`: what the stage does, after "<who> is". `you`: the one thing the person does when the stage waits on them,
// `why` the reason in one line, `then` what they do when the stage comes next. `maybe`: the stage asks only when it
// has to (interview when purpose or limits are open, plan when the change touches a contract, a boundary, security or
// dependencies).
interface StageInfo {
  phase: PhaseId
  doing: string
  you?: string
  why?: string
  then?: string
  maybe?: boolean
}
const STAGE_INFO: Record<string, StageInfo> = {
  intake: { phase: 'understand', doing: 'reading the request and the project rules' },
  triage: { phase: 'understand', doing: 'choosing how to make this change' },
  research: { phase: 'design', doing: 'researching the open questions' },
  interview: { phase: 'design', doing: 'settling purpose, limits and success', you: 'Answer the questions in the chat', why: 'Your answers set the purpose, the limits and what success means.', then: 'you answer questions', maybe: true },
  spec: { phase: 'design', doing: 'writing the spec' },
  'spec-review': { phase: 'design', doing: 'going through the spec and its open decisions', you: 'Approve the spec in the chat', why: 'The tasks are written from the approved spec.', then: 'you approve it' },
  slice: { phase: 'design', doing: 'splitting the work into tasks', you: 'Approve the task breakdown in the chat', why: 'Each task becomes one piece of work with its own checks.', then: 'you approve it' },
  plan: { phase: 'build', doing: 'planning the files and connection points', you: 'Check the plan in the chat', why: 'The change touches a contract, a boundary or a dependency.', then: 'you check it', maybe: true },
  implement: { phase: 'build', doing: 'writing code, tests first' },
  accept: { phase: 'build', doing: 'checking each result against the request' },
  verify: { phase: 'check', doing: "running the project's checks" },
  review: { phase: 'check', doing: 'reviewing the change' },
  handoff: { phase: 'deliver', doing: 'opening the pull request', you: 'Review and merge the pull request', why: 'The checks and the review passed.', then: 'you merge it' },
}

const ASK_IN_CHAT = 'Answer the question in the chat'
const SEE_INBOX = 'The inbox item has the details.'
const OTHER_SESSION = 'Answer in the session that holds this task'
const PICKING = 'picking how to make this change'

// The tag beside a step or phase that will ask the person.
export const YOU_TAG = 'you'

// D128 I1: the lines from the title to the context line, blank lines included, at most.
export const HEAD_LINES = 8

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
  // Only the phase that holds the current stage lists its steps; the others are one line each (D128 D6).
  open: boolean
  steps: PaneStep[]
  you: boolean
}

// D128 D7: the spec button under the card: its words, the file and the block it opens at (null: the file's top).
export interface PaneSpecLink {
  label: string
  path: string
  block: string | null
  html: boolean
}

// D128 D7: the address the spec button opens: the file, at the block when there is one.
export function specHref(l: PaneSpecLink): string {
  return 'file://' + encodeURI(l.path) + (l.block ? '#' + encodeURIComponent(l.block) : '')
}

// D128 D1: the one thing now, and at most two lines under it, then what comes after.
export interface PaneCard {
  kind: 'now' | 'you' | 'idle'
  // The one thing, without the mark: "Your turn: …", "<Who> is …", "Start with /bake <task>".
  heading: string
  // The reason or the first decision, then the recommendation (D128 D1, D2, D7).
  lines: string[]
  spec: PaneSpecLink | null
  // D128 D7: `Spec check: N problems · run bake spec check`, or null.
  check: string | null
  // `Then: <stage> · you approve it`, or null.
  next: string | null
}

// D128 D8: this project's inbox items that wait on the person, as the pane draws them: how many, and the first.
export interface PaneInboxFacts {
  count: number
  // The first item's `project/id` (what a press opens) and its title.
  key: string
  title: string
}

// The inbox under the card. Folded while the card is the person's turn (D2: one thing first), so it takes one line.
export interface PaneInbox extends PaneInboxFacts {
  folded: boolean
}

export interface PaneModel {
  // D121: `Bake · <project> · <skill>`, and the branch on the line under it (null: no line).
  title: string
  branch: string | null
  // The current stage label (with ` ?` when uncertain, without the route arrow), or null before a stage.
  stage: string | null
  // `<route> · step n of m`: the progress summary's second line (D74).
  progress: string
  card: PaneCard
  // D128 D4: `<task title> · step n of m · <route>` with its endings, or null when there is nothing to say.
  context: string | null
  phases: PanePhase[]
  choices: string | null
  offRoute: string[]
  inbox: PaneInbox | null
}

// The line naming the stages the route leaves out, or null when it leaves none out.
export function offRouteText(m: PaneModel): string | null {
  return m.offRoute.length ? `Skipped for this change: ${m.offRoute.join(', ')}` : null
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

// D128 D7: what the pane reads from the task's spec file (lib/view/specfacts.ts makes it).
export interface PaneSpecFacts {
  path: string
  html: boolean
  // Open decisions in spec order: their block id, title and the recommended option's first sentence ('' when none).
  open: { id: string; title: string; recommended: string }[]
  criteria: { proven: number; total: number }
  problems: number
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

function ordinal(n: number): string {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${tail}`
}

function capital(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s
}

// Who does the stage's work: the agent's own name without the plugin prefix, else bake itself.
function who(actor: string | null | undefined): string {
  const name = (actor ?? '').replace(/^[\w-]+:/, '').replace(/^bake-/, '')
  return capital(name || 'bake')
}

// D128 I1: the card's lines, heading included, so the title, the branch, a blank line, the card and the context line
// stay within HEAD_LINES. What goes first: the `Then` line, the check line, the second line, the first line.
export const CARD_LINES = HEAD_LINES - 4

export function cardLines(c: PaneCard): number {
  return 1 + c.lines.length + (c.spec ? 1 : 0) + (c.check ? 1 : 0) + (c.next ? 1 : 0)
}

function fitCard(c: PaneCard): PaneCard {
  let out = c
  while (cardLines(out) > CARD_LINES) {
    if (out.next) out = { ...out, next: null }
    else if (out.check) out = { ...out, check: null }
    else out = { ...out, lines: out.lines.slice(0, -1) }
  }
  return out
}

const DECISION_STAGES =new Set(['spec', 'spec-review'])
const PROOF_STAGES = new Set(['accept', 'verify', 'review', 'handoff'])

export function paneModel(
  graph: Graph,
  state: StageState,
  skill: string,
  ctx?: PaneTaskContext,
  branch: string | null = null,
  spec: PaneSpecFacts | null = null,
  inbox: PaneInboxFacts | null = null,
): PaneModel {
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
      if (off.length === own.length) offRoute.push(PHASE_LABEL[pid])
      else offRoute.push(...off.map((n) => n.label))
    }
  }
  const steps: PaneStep[] = drawn.map((n) => {
    const status = statusOf(n)
    const label = n.label + (n.id === guess.stage && guess.uncertain ? ' ?' : '') + (n.id === graph.branch_after && routeLabel ? ` → ${routeLabel}` : '')
    // "you" is a warning ahead of time, so a finished step no longer carries it.
    const you = Boolean(STAGE_INFO[n.id]?.you) && status !== 'done' && status !== 'skipped'
    // D52: a stage that sent work back before runs again as its next pass (a second review).
    const back = Object.entries(state.rounds ?? {}).reduce((sum, [k, v]) => (k.startsWith(n.id + '>') ? sum + v : sum), 0)
    const pass = back > 0 && (status === 'current' || status === 'waiting') ? `${ordinal(back + 1)} pass` : ''
    return { id: n.id, label, status, you, note: status === 'skipped' ? 'skipped' : pass }
  })
  // Phases are runs of neighbouring stages in graph order, so an unusual graph still reads top to bottom.
  const phases: PanePhase[] = []
  for (const st of steps) {
    const pid = phaseOf(st.id)
    const last = phases[phases.length - 1]
    if (last && last.id === pid) last.steps.push(st)
    else phases.push({ id: pid, label: PHASE_LABEL[pid], status: 'pending', open: false, steps: [st], you: false })
  }
  for (const p of phases) {
    p.status = phaseStatus(p.steps)
    p.open = p.status === 'current' || (state.stage === null && p === phases[0])
    p.you = !p.open && p.steps.some((st) => st.you && st.status === 'pending')
  }

  const cur = steps.find((st) => st.id === state.stage)
  const index = cur ? steps.indexOf(cur) + 1 : 0
  const triagePassed = state.done.includes('triage') || (state.stage !== null && state.stage !== 'intake' && state.stage !== 'triage')
  const step = index ? (routeLabel ? `step ${index} of ${steps.length}` : `step ${index}`) : ''
  const progress = state.stage === null ? '' : routeLabel ? [routeLabel, step].filter(Boolean).join(' · ') : [step, PICKING].filter(Boolean).join(' · ')
  const info = state.stage ? STAGE_INFO[state.stage] : undefined
  const label = cur?.label.replace(/ → .*$/, '') ?? state.stage ?? ''
  // Before a route is chosen the next stage is not known yet; the choices under triage say what can come.
  const after = cur && state.route !== null ? steps.slice(steps.indexOf(cur) + 1).find((st) => st.status === 'pending') : undefined
  const afterInfo = after ? STAGE_INFO[after.id] : undefined
  const asks = after?.you ? (afterInfo?.maybe ? ' · you may be asked' : ` · ${afterInfo?.then ?? 'you will be asked'}`) : ''
  const next = after ? `Then: ${after.label}${asks}` : null
  // D52: why this stage runs again.
  const rw = state.rework ?? null
  const fromLabel = rw ? (graph.nodes.find((n) => n.id === rw.from)?.label ?? rw.from) : ''
  const again = !rw
    ? ''
    : rw.kind === 'route'
      ? `The route changed from ${graph.routes.find((r) => r.id === rw.route)?.label ?? rw.route ?? 'another route'}.`
      : `Again after ${fromLabel}${rw.max ? ` (${rw.round} of ${rw.max})` : rw.round > 1 ? ` (${ordinal(rw.round)} time)` : ''}.`
  // D128 D7: the spec's facts, where the stage uses them.
  const openDecisions = spec && state.stage && DECISION_STAGES.has(state.stage) ? spec.open : []
  const specLink = (block: string | null, words: string): PaneSpecLink | null => (spec ? { label: words, path: spec.path, block, html: spec.html } : null)
  const check = spec && spec.problems > 0 && state.stage && DECISION_STAGES.has(state.stage) ? `Spec check: ${spec.problems} problem${spec.problems === 1 ? '' : 's'} · run bake spec check` : null
  let card: PaneCard
  const mine = !ctx || ctx.mine
  if (state.stage === null) card = { kind: 'idle', heading: `Start with /${skill} <task>`, lines: [], spec: null, check: null, next: null }
  else if (state.waiting && state.blocked) {
    card = { kind: 'you', heading: `Your turn: ${label} stopped`, lines: [`${state.blocked}.`, ...(ctx && !inbox ? [SEE_INBOX] : [])], spec: null, check: null, next: null }
  } else if (state.waiting) {
    const first = openDecisions[0]
    if (!mine) card = { kind: 'you', heading: `Your turn: ${OTHER_SESSION}`, lines: [], spec: null, check, next }
    else if (first) {
      const n = openDecisions.length
      const lines = [`First: ${first.title}`, ...(first.recommended ? [`Recommended: ${first.recommended}`] : [])]
      card = { kind: 'you', heading: `Your turn: Answer ${n} open decision${n === 1 ? '' : 's'} in the spec`, lines, spec: specLink(first.id, 'Open the spec at this decision'), check, next }
    } else {
      const lines = info?.why ? [info.why] : []
      card = { kind: 'you', heading: `Your turn: ${info?.you ?? ASK_IN_CHAT}`, lines, spec: state.stage === 'spec-review' ? specLink(null, 'Open the spec') : null, check, next }
    }
  } else {
    // D131: research on the try-first route is a spike in throwaway code.
    const doing = state.stage === 'triage' && routeLabel ? `going the ${routeLabel} way` : state.stage === 'research' && state.route === 'spike-first' ? 'trying it out in throwaway code' : (info?.doing ?? 'working')
    const lines = again ? [again] : openDecisions.length ? [`${openDecisions.length} open decision${openDecisions.length === 1 ? '' : 's'} so far`] : []
    card = { kind: 'now', heading: `${who(state.actor)} is ${doing}`, lines, spec: state.stage === 'spec' ? specLink(null, 'Open the spec') : null, check, next }
  }
  card = fitCard(card)
  const choices = state.route === null && !triagePassed && graph.routes.length ? `Can go: ${joinOr(graph.routes.map((r) => r.label))}` : null
  // D128 D4: the task, where on the route, and whose it is, in one line.
  const proof = spec && state.stage && PROOF_STAGES.has(state.stage) && spec.criteria.total ? `${spec.criteria.proven}/${spec.criteria.total} proven` : ''
  const ending = !ctx
    ? ''
    : ctx.archived
      ? 'archived'
      : ctx.ended === 'pr'
        ? 'PR opened'
        : ctx.ended === 'abandoned'
          ? 'abandoned'
          : ctx.picked
            ? 'view only'
            : !ctx.mine && ctx.holder
              ? 'held by another session'
              : ''
  // One tail after the step, so the line fits a narrow pane: whose task it is or how it ended, else how much is
  // proven late in the work, else the route.
  const parts = [ctx ? (ctx.title ?? ctx.spec ?? ctx.id) : '', state.stage === null ? '' : step, ending || proof || (state.stage === null ? '' : (routeLabel ?? ''))].filter(Boolean)
  const context = parts.length ? parts.join(' · ') : null
  // D128 D2, D8: a chat question or a spec decision comes first; the inbox then folds to one line under the card.
  const inboxLine: PaneInbox | null = inbox && inbox.count > 0 ? { ...inbox, folded: card.kind === 'you' } : null
  return { title: `Bake · ${state.project} · ${skill}`, branch, stage: state.stage === null ? null : label, progress, card, context, phases, choices, offRoute, inbox: inboxLine }
}
