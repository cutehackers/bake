// Drawing the workflow graph and the factory floor (D16, D21, D27). Pure: returns an SVG string
// for Desktop and a list of styled lines for the terminal, from the same model.

import { emptyState } from './types.ts'
import type { Graph, GraphNode, StageState } from './types.ts'
import type { TaskView } from './record/fold.ts'
import { titleOf } from './record/fold.ts'
import { stageFact } from './record/progress.ts'
import { workflowDocs } from './record/docs.ts'
import type { DocGroup, DocRoots } from './record/docs.ts'
import type { ResolvedLayout } from './speclayout.ts'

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
  title: string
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

// D54: the spec title is the first `# ` line of spec.md, before the first `## ` line and outside code fences.
export function specTitle(text: string): string | null {
  let fenced = false
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) {
      fenced = !fenced
      continue
    }
    if (fenced) continue
    if (line.startsWith('## ')) return null
    if (line.startsWith('# ')) return line.slice(2).trim().replace(/\s+/g, ' ') || null
  }
  return null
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

export function paneModel(graph: Graph, state: StageState, skill: string, ctx?: PaneTaskContext): PaneModel {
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
  return { title: `bake · ${state.project} · ${skill}`, stage: state.stage === null ? null : label, progress, card, phases, choices, offRoute, task, elsewhere, spec }
}

// Progress summary (spec 2026-11-11-multi-spec-progress §4.3): one open task as a floor row or a pick-list row.
export interface ProgressSummary {
  id: string
  project: string
  title: string
  // Stage label and `step n of m` come from paneModel, so the pane and the floor never disagree.
  stage: string | null
  progress: string
  // stopped: waiting with a handoff stop (blocked). waiting: a gate question or a merge wait.
  turn: 'waiting' | 'stopped' | null
  files: { done: number; total: number } | null
  holder: string | null
  mode: TaskView['mode']
  updatedAt: number
}

export function progressSummary(
  graph: Graph,
  view: TaskView,
  opts: { project: string; skill: string; specTitle: string | null; fallbackTitle: string | null },
): ProgressSummary {
  const state = view.state ?? emptyState(view.holder ?? '', opts.project, 0)
  const m = paneModel(graph, state, opts.skill)
  const turn = state.stage !== null && state.waiting ? (state.blocked ? 'stopped' : 'waiting') : null
  const tf = view.taskFiles
  return {
    id: view.id,
    project: opts.project,
    title: titleOf({ id: view.id, specTitle: opts.specTitle, specId: view.specId, recordTitle: view.title, requestTitle: opts.fallbackTitle }),
    stage: m.stage,
    progress: m.progress,
    turn,
    files: tf ? { done: Math.min(tf.done.length, tf.total), total: tf.total } : null,
    holder: view.holder,
    mode: view.mode,
    updatedAt: view.updatedAt,
  }
}

const TURN_RANK = { stopped: 0, waiting: 1 } as const

// Stopped, then waiting, then the rest; the most recent first inside each group. Returns a new array.
export function sortSummaries(list: ProgressSummary[]): ProgressSummary[] {
  const rank = (s: ProgressSummary) => (s.turn ? TURN_RANK[s.turn] : 2)
  return [...list].sort((a, b) => rank(a) - rank(b) || b.updatedAt - a.updatedAt)
}

// Two lines: what stage and whose turn (bold), then where on the route and which task (dim). `project`
// adds the project name to the id (the floor spans projects; the pick list does not).
export function summaryLines(s: ProgressSummary, opts: { project: boolean }): TermLine[] {
  const stage = s.stage ?? 'Not started'
  const head =
    s.turn === 'stopped'
      ? { text: `⏸ YOUR TURN · ${stage} stopped · ${s.title}`, bold: true, color: 'yellow' }
      : s.turn === 'waiting'
        ? { text: `⏸ YOUR TURN · ${stage} · ${s.title}`, bold: true, color: 'yellow' }
        : { text: s.stage === null ? `○ Not started · ${s.title}` : `● ${s.stage} · ${s.title}`, bold: true }
  const parts = [
    s.progress,
    s.files ? `tasks ${s.files.done} of ${s.files.total}` : '',
    opts.project ? `${s.project}/${s.id}` : s.id,
    s.holder ? `session ${s.holder.slice(0, 8)}` : '',
  ].filter(Boolean)
  return [head, { text: parts.join(' · '), dim: true }]
}

// D53: what the task made, for the pane to link. Only what the record names; nothing is read here.
export interface PaneResource {
  label: string
  // path: a local file or folder; copy: text to copy (a branch); url: a web page.
  kind: 'path' | 'copy' | 'url'
  target: string
  // spec 2026-11-24-pane-workflow-docs D4: the group and role of the workflowDocs entry.
  group: DocGroup
  role: string
  // A path only: a file opens and reveals, a folder shows in Finder (D6).
  pathKind?: 'file' | 'dir'
  // A task file the record finished (D5).
  done?: boolean
}

// spec 2026-11-24-pane-workflow-docs D1: the pane draws workflowDocs and nothing else; this only renames fields.
export function paneResources(view: TaskView, layout: ResolvedLayout, roots: DocRoots): PaneResource[] {
  return workflowDocs(view, layout, roots).map((e) => ({
    label: e.label,
    kind: e.kind === 'file' || e.kind === 'dir' ? 'path' : e.kind,
    target: e.path,
    group: e.group,
    role: e.role,
    ...(e.kind === 'file' || e.kind === 'dir' ? { pathKind: e.kind } : {}),
    ...(e.done === undefined ? {} : { done: e.done }),
  }))
}

// D54: HOME at the start of a path becomes `~`, so a notice does not show the person's home path.
export function shortPath(path: string, home: string): string {
  if (!home) return path
  if (path === home) return '~'
  return path.startsWith(home + '/') ? '~' + path.slice(home.length) : path
}

// D54: the one-line notice after a resource button copies (or fails to copy) its text.
export function copyNotice(r: Pick<PaneResource, 'label' | 'kind' | 'target'>, result: { isCopied: boolean; reason?: string }, home: string): string {
  if (!result.isCopied) return `Could not copy (${result.reason || 'error'}). ${r.label}: ${shortPath(r.target, home)}`
  if (r.kind === 'copy') return `Copied ${r.label}`
  if (r.kind === 'url') return `Copied ${r.label} link: ${r.target}`
  return `Copied ${r.label} path: ${shortPath(r.target, home)}`
}

export interface ResourceChip {
  badge: string
  // A theme colour name for the badge and the border on hover.
  tone: string
  title: string
  meta: string
}

function pathParts(p: string): string[] {
  return p.split('/').filter(Boolean)
}

// D54, spec 2026-11-24-pane-workflow-docs D14 (2): what a chip or a terminal row shows for a resource. The kind picks
// the badge; the meta is a file or folder name, never a path. Nothing is read.
export function resourceChip(r: Pick<PaneResource, 'label' | 'kind' | 'target' | 'pathKind' | 'role'>): ResourceChip {
  if (r.kind === 'copy') return { badge: 'GIT', tone: 'green', title: 'Branch', meta: r.target }
  if (r.kind === 'url') {
    const num = /\/(\d+)\/?$/.exec(r.target)?.[1]
    return { badge: 'PR', tone: 'blue', title: r.label, meta: num ? `#${num}` : 'link' }
  }
  const parts = pathParts(r.target)
  const name = parts[parts.length - 1] ?? r.target
  // D14: the meta tells what the title does not; a task file's name is its title, and a meta that only repeats the
  // title (`Tasks` · tasks) is left out.
  const meta = r.role === 'task-file' || name.toLowerCase() === r.label.toLowerCase() ? '' : name
  if (r.pathKind === 'dir') return { badge: 'DIR', tone: 'yellow', title: r.label, meta }
  if (/\.md$/i.test(name)) return { badge: 'MD', tone: 'magenta', title: r.label, meta }
  return { badge: 'FILE', tone: 'cyan', title: r.label, meta }
}

// spec 2026-11-24-pane-workflow-docs D6, D14: what a press does. open: the default application; reveal: the file in
// Finder; finder: a folder in Finder; copy: the path or branch to the clipboard; link: a web page.
export type FileAction = 'open' | 'reveal' | 'finder' | 'copy' | 'link'

const ACTION_LABEL: Record<FileAction, string> = { open: 'Open', reveal: 'Reveal', finder: 'Show in Finder', copy: 'Copy', link: 'Link' }

// D14 (3): every action has a word; the terminal draws it as a text button (`[Open]`).
export function actionLabel(a: FileAction, terminal = false): string {
  return terminal ? `[${ACTION_LABEL[a]}]` : ACTION_LABEL[a]
}

// D14 (4): the documents a stage works on, by workflowDocs role. One table for the pane and the terminal.
export function stageDocRoles(stage: string | null | undefined): string[] {
  if (stage === 'spec' || stage === 'spec-review') return ['spec']
  if (stage === 'slice' || stage === 'implement') return ['tasks', 'task-file']
  return []
}

export interface FileItem {
  resource: PaneResource
  chip: ResourceChip
  // ✓: a task file the record finished.
  done: boolean
  // `not yet`: the last stat found nothing there (D7).
  missing: boolean
  // ● and a bold name: the current stage works on it.
  current: boolean
  // What a press on the name does; `actions` starts with it.
  primary: FileAction
  actions: FileAction[]
}

export interface FileGroup {
  id: DocGroup
  title: string
  count: number
  items: FileItem[]
}

export interface FilesOptions {
  // `terminal`, `desktop`, `vscode` or `mobile` (the press surface); every other than terminal is remote.
  surface: string
  stage?: string | null
  // Path → whether the last stat found it (D7). A path not in the map counts as there.
  exists?: Record<string, boolean>
  // The record's task-files count, for the remote `Task files · n of total` chip (D11).
  taskFiles?: { total: number; done: string[] } | null
}

const GROUP_TITLE: Record<DocGroup, string> = { task: 'Task', spec: 'Spec', project: 'Project', delivery: 'Delivery' }
const GROUP_ORDER: DocGroup[] = ['task', 'spec', 'project', 'delivery']

function actionsOf(r: PaneResource, mobile: boolean, missing: boolean): FileAction[] {
  if (r.kind === 'copy') return ['copy']
  if (r.kind === 'url') return ['link', 'copy']
  // I6: nothing opens from a phone. D7: nothing opens where nothing is; copying still works.
  if (mobile || missing) return ['copy']
  return r.pathKind === 'dir' ? ['finder', 'copy'] : ['open', 'reveal', 'copy']
}

// D11: on a remote surface the task files fold into one chip that behaves as the tasks folder.
function foldTaskFiles(list: PaneResource[], taskFiles: FilesOptions['taskFiles']): PaneResource[] {
  const files = list.filter((r) => r.role === 'task-file')
  const total = Math.max(taskFiles?.total ?? 0, files.length)
  const first = files[0]
  const folder = first ? first.target.split('/').slice(0, -1).join('/') : list.find((r) => r.role === 'tasks')?.target
  const rest = list.filter((r) => r.role !== 'task-file')
  if (!total || !folder) return rest
  const done = Math.min(files.filter((r) => r.done).length, total)
  const chip: PaneResource = { label: `Task files · ${done} of ${total}`, kind: 'path', target: folder, group: 'task', role: 'task-files', pathKind: 'dir' }
  const at = rest.findIndex((r) => r.group !== 'task')
  return at < 0 ? [...rest, chip] : [...rest.slice(0, at), chip, ...rest.slice(at)]
}

// spec 2026-11-24-pane-workflow-docs D4, D11, D14: the Files list in groups, with what each item is and what a press
// does. Pure: the mod passes the stat results in `exists`. An empty group is left out, so it has no header.
export function filesModel(list: PaneResource[], opts: FilesOptions): FileGroup[] {
  const terminal = opts.surface === 'terminal'
  const mobile = opts.surface === 'mobile'
  const roles = stageDocRoles(opts.stage)
  const shown = terminal ? list : foldTaskFiles(list, opts.taskFiles)
  const items = shown.map((r): FileItem => {
    const missing = r.kind === 'path' && opts.exists?.[r.target] === false
    const actions = actionsOf(r, mobile, missing)
    const current = roles.includes(r.role) || (r.role === 'task-files' && roles.includes('task-file'))
    return { resource: r, chip: resourceChip(r), done: r.done === true, missing, current, primary: actions[0], actions }
  })
  return GROUP_ORDER.map((id) => {
    const own = items.filter((i) => i.resource.group === id)
    return { id, title: GROUP_TITLE[id], count: own.length, items: own }
  }).filter((g) => g.items.length)
}

// D14: the terminal Files rows. A header with its count, then `● ✓ BADGE name · meta · not yet  [Open] [Reveal]`.
// Copy is the name press there, so only the open actions become text buttons.
export function renderFilesLines(groups: FileGroup[]): TermLine[] {
  const lines: TermLine[] = []
  for (const g of groups) {
    lines.push({ text: `${g.title} · ${g.count}`, bold: true })
    for (const i of g.items) {
      const mark = (i.current ? '● ' : '') + (i.done ? '✓ ' : '')
      const buttons = i.actions.filter((a) => a === 'open' || a === 'reveal' || a === 'finder').map((a) => actionLabel(a, true))
      const text = `  ${mark}${i.chip.badge} ${i.chip.title}${i.chip.meta ? ' · ' + i.chip.meta : ''}${i.missing ? ' · not yet' : ''}${buttons.length ? '  ' + buttons.join(' ') : ''}`
      lines.push({ text, ...(i.current ? { bold: true } : {}), ...(i.missing ? { dim: true } : {}), ...(i.done ? { color: 'green' } : {}) })
    }
  }
  return lines
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const MARK: Record<NodeStatus, string> = { done: '✓', current: '●', waiting: '⏸', skipped: '–', pending: '○', 'off-route': ' ' }

export interface TermLine {
  text: string
  color?: string
  bold?: boolean
  dim?: boolean
}

const TERM_COLOR: Partial<Record<NodeStatus, string>> = { done: 'green', current: 'blue', waiting: 'yellow' }

function wrap(text: string, chars: number): string[] {
  const out: string[] = []
  let cur = ''
  for (const w of text.split(' ')) {
    if (cur && [...(cur + ' ' + w)].length > chars) {
      out.push(cur)
      cur = w
    } else cur = cur ? cur + ' ' + w : w
  }
  if (cur) out.push(cur)
  return out
}

function clip(text: string, chars: number): string {
  const cs = [...text]
  return cs.length <= chars ? text : cs.slice(0, Math.max(1, chars - 1)).join('') + '…'
}

// One logical line, wrapped to the pane width; continuation lines keep the first line's indent.
function push(lines: TermLine[], cols: number, line: TermLine): void {
  const indent = /^ */.exec(line.text)![0]
  const parts = wrap(line.text.slice(indent.length), Math.max(12, cols - indent.length))
  for (const part of parts) lines.push({ ...line, text: indent + part })
}

// Left part, then the right column ("you", "skipped") after at least two spaces, or on its own line.
function row(left: string, right: string, cols: number): string[] {
  if (!right) return [left]
  const width = Math.max(30, [...left].length + 2)
  if (width + right.length <= cols) return [left.padEnd(width) + right]
  return [clip(left, cols - right.length - 2).padEnd(cols - right.length) + right]
}

export function renderLines(m: PaneModel, cols = 48): TermLine[] {
  const lines: TermLine[] = []
  push(lines, cols, { text: m.title, bold: true })
  // D54: the spec line is never wrapped; a long title is cut to the pane width.
  if (m.spec) lines.push({ text: clip(m.spec, cols) })
  if (m.task) push(lines, cols, { text: m.task })
  if (m.elsewhere) push(lines, cols, { text: m.elsewhere, color: 'yellow' })
  if (m.progress) push(lines, cols, { text: m.progress, dim: true })
  lines.push({ text: '' })
  const mark = m.card.kind === 'you' ? '⏸' : m.card.kind === 'now' ? '●' : '○'
  const color = m.card.kind === 'you' ? 'yellow' : m.card.kind === 'now' ? 'blue' : undefined
  push(lines, cols, { text: `${mark} ${m.card.heading}`, color, bold: true })
  push(lines, cols, { text: `  ${m.card.body}` })
  if (m.card.next) push(lines, cols, { text: `  ${m.card.next}`, dim: true })
  lines.push({ text: '' })
  for (const p of m.phases) {
    const active = p.status === 'current'
    for (const t of row(`  ${MARK[p.status]} ${p.label}`, p.you ? 'you' : '', cols)) lines.push({ text: t, color: TERM_COLOR[p.status], bold: active, dim: !active && p.status !== 'done' })
    if (!p.open) {
      push(lines, cols, { text: `      ${p.summary}`, dim: true })
      continue
    }
    for (const st of p.steps) {
      const on = st.status === 'current' || st.status === 'waiting'
      for (const t of row(`    ${MARK[st.status]} ${st.label}`, st.note || (st.you ? 'you' : ''), cols)) {
        lines.push({ text: t, color: TERM_COLOR[st.status], bold: on, dim: st.status === 'skipped' || st.status === 'pending' })
      }
      if (st.id === 'triage' && m.choices) push(lines, cols, { text: `      ${m.choices}`, dim: true })
    }
  }
  if (m.offRoute.length) push(lines, cols, { text: `  Not on this route: ${m.offRoute.join(', ')}`, dim: true })
  return lines
}

// Desktop: a vertical stepper. Every text uses currentColor, so it keeps the theme's contrast in light and
// dark; secondary text is the same colour at lower opacity. Colour marks only the shapes, and each state
// also has its own shape (check, ring, pause sign, dashed circle) and word.
const C = { done: '#2f9e6b', current: '#3b82f6', waiting: '#c27803', muted: '#8a919c', line: 'rgba(138,145,156,0.45)' }
// The remote surfaces draw an Svg as an image, where currentColor is black whatever the theme, so the text vanished
// on a dark pane. The SVG sets its own color for each color scheme; every currentColor below follows it.
const THEME = '<style>svg{color:#1f2328}@media (prefers-color-scheme: dark){svg{color:#e6e6e6}}</style>'
const SOFT = 'fill="currentColor" fill-opacity="0.66"'
const CHAR = 0.56 // average glyph width as a share of the font size, for wrapping and shortening

function fit(text: string, width: number, size: number): string {
  return clip(text, Math.floor(width / (size * CHAR)))
}

function marker(status: NodeStatus, cx: number, cy: number): string {
  const r = 7
  switch (status) {
    case 'done':
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.done}"/><path d="M${cx - 3.2} ${cy + 0.2} l2.2 2.3 l4.2 -4.6" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    case 'current':
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.current}" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="3.2" fill="${C.current}"/>`
    case 'waiting':
      return `<circle cx="${cx}" cy="${cy}" r="${r + 1}" fill="${C.waiting}"/><rect x="${cx - 3}" y="${cy - 3.5}" width="2.2" height="7" rx="0.6" fill="#fff"/><rect x="${cx + 0.8}" y="${cy - 3.5}" width="2.2" height="7" rx="0.6" fill="#fff"/>`
    case 'skipped':
      return `<circle cx="${cx}" cy="${cy}" r="${r - 1}" fill="none" stroke="${C.muted}" stroke-dasharray="2 2"/><line x1="${cx - 3}" y1="${cy}" x2="${cx + 3}" y2="${cy}" stroke="${C.muted}" stroke-width="1.4"/>`
    default:
      return `<circle cx="${cx}" cy="${cy}" r="${r - 1}" fill="none" stroke="${C.muted}" stroke-width="1.4"/>`
  }
}

export function renderSvg(m: PaneModel, width = 360): string {
  const x = 14
  const inner = width - x * 2
  const parts: string[] = []
  const text = (tx: number, ty: number, size: number, body: string, extra = '') =>
    `<text x="${tx}" y="${ty}" font-size="${size}" ${extra.includes('fill-opacity') ? '' : 'fill="currentColor" '}${extra}>${esc(body)}</text>`
  let y = 20
  parts.push(text(x, y, 13, fit(m.title, inner, 13), 'font-weight="600"'))
  y += 17
  if (m.spec) {
    parts.push(text(x, y, 12, fit(m.spec, inner, 12)))
    y += 16
  }
  if (m.task) {
    parts.push(text(x, y, 12, fit(m.task, inner, 12)))
    y += 16
  }
  if (m.elsewhere) {
    parts.push(text(x, y, 11.5, fit(m.elsewhere, inner, 11.5), `fill="${C.waiting}" font-weight="600"`))
    y += 15
  }
  if (m.progress) {
    parts.push(text(x, y, 11.5, fit(m.progress, inner, 11.5), SOFT))
    y += 14
  } else y -= 4

  // The card: what is happening now, or what the person must do.
  const accent = m.card.kind === 'you' ? C.waiting : m.card.kind === 'now' ? C.current : C.muted
  const textW = inner - 24
  const heading = wrap((m.card.kind === 'you' ? '⏸ ' : '') + m.card.heading, Math.floor(textW / (12.5 * CHAR)))
  const body = wrap(m.card.body, Math.floor(textW / (11.5 * CHAR)))
  const nextLines = m.card.next ? wrap(m.card.next, Math.floor(textW / (11 * CHAR))) : []
  const cardH = 14 + heading.length * 16 + body.length * 15 + (nextLines.length ? 6 + nextLines.length * 14 : 0) + 6
  const tint = m.card.kind === 'you' ? 'rgba(194,120,3,0.14)' : m.card.kind === 'now' ? 'rgba(59,130,246,0.10)' : 'rgba(138,145,156,0.10)'
  parts.push(`<rect x="${x}" y="${y}" width="${inner}" height="${cardH}" rx="8" fill="${tint}" stroke="${accent}" stroke-opacity="0.6"/>`)
  parts.push(`<rect x="${x}" y="${y}" width="${m.card.kind === 'you' ? 6 : 4}" height="${cardH}" rx="2" fill="${accent}"/>`)
  let cy = y + 19
  for (const l of heading) {
    parts.push(text(x + 16, cy, 12.5, l, 'font-weight="700"'))
    cy += 16
  }
  for (const l of body) {
    parts.push(text(x + 16, cy + 1, 11.5, l))
    cy += 15
  }
  cy += 5
  for (const l of nextLines) {
    parts.push(text(x + 16, cy + 1, 11, l, SOFT))
    cy += 14
  }
  y += cardH + 18

  // The stepper: one row per phase, the current phase opened into its steps, one line through every marker.
  const mx = x + 10
  const pill = 34
  const tops: number[] = []
  const rows: string[] = []
  const youPill = (py: number, on: boolean): string => {
    const c = on ? C.waiting : C.muted
    return `<rect x="${width - x - pill}" y="${py - 8}" width="${pill}" height="16" rx="8" fill="${on ? 'rgba(194,120,3,0.16)' : 'none'}" stroke="${c}" stroke-width="1"/>${text(width - x - pill / 2, py + 3.5, 10, 'you', `text-anchor="middle"${on ? ' font-weight="700"' : ''}`)}`
  }
  for (const p of m.phases) {
    const py = y + 8
    tops.push(py)
    const head = p.status === 'current' ? 'font-weight="700" letter-spacing="0.8"' : `font-weight="700" letter-spacing="0.8" ${SOFT}`
    rows.push(`<g data-phase="${esc(p.id)}">${marker(p.status, mx, py)}${text(mx + 16, py + 4, 11, p.label, head)}`)
    if (p.you) rows.push(youPill(py, false))
    rows.push('</g>')
    y += 24
    if (!p.open) {
      for (const l of wrap(p.summary, Math.floor((width - mx - 16 - x) / (11.5 * CHAR)))) {
        rows.push(text(mx + 16, y, 11.5, l, SOFT))
        y += 15
      }
      y += 8
      continue
    }
    for (const st of p.steps) {
      const sy = y + 6
      const on = st.status === 'current' || st.status === 'waiting'
      const right = st.note ? st.note.length * 11 * CHAR + 8 : st.you ? pill + 8 : 0
      const lx = mx + 38
      const label = fit(st.label, width - x - lx - right, 12.5)
      rows.push(`<g data-step="${esc(st.id)}">${marker(st.status, mx + 22, sy)}`)
      rows.push(text(lx, sy + 4, 12.5, label, on ? 'font-weight="700"' : st.status === 'skipped' || st.status === 'pending' ? SOFT : ''))
      if (st.note) rows.push(text(width - x, sy + 4, 11, st.note, `text-anchor="end" ${SOFT}`))
      else if (st.you) rows.push(youPill(sy, st.status === 'waiting'))
      rows.push('</g>')
      y += 24
      if (st.id === 'triage' && m.choices) {
        for (const l of wrap(m.choices, Math.floor((width - lx - x) / (11 * CHAR)))) {
          rows.push(text(lx, y, 11, l, SOFT))
          y += 15
        }
        y += 1
      }
    }
    y += 6
  }
  if (tops.length > 1) parts.push(`<line x1="${mx}" y1="${tops[0]}" x2="${mx}" y2="${tops[tops.length - 1]}" stroke="${C.line}" stroke-width="1.5"/>`)
  parts.push(...rows)
  if (m.offRoute.length) {
    for (const l of wrap(`Not on this route: ${m.offRoute.join(', ')}`, Math.floor(inner / (11 * CHAR)))) {
      parts.push(text(x, y + 4, 11, l, SOFT))
      y += 15
    }
  }
  const h = y + 10
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}" font-family="-apple-system, system-ui, sans-serif">${THEME}${parts.join('')}</svg>`
}

// Factory floor (D27): every task's place and the inbox.
export interface FloorTask {
  id: string
  project: string
  title: string
  status: string
  stage: string | null
  // D45: the holding session's first 8 characters, the task's kind, and whether it waits on the person.
  holder: string | null
  mode: 'interactive' | 'unattended'
  waiting: boolean
  // spec 2026-11-11-multi-spec-progress §4.4: the task's progress summary, which the row draws.
  summary: ProgressSummary
}

export interface FloorItem {
  id: string
  project: string
  kind: string
  blocking: boolean
  title: string
  // D109: what the floor needs to answer the item in place.
  body?: string
  task_id?: string | null
  questions?: { question: string; options: string[] }[]
  details?: Record<string, unknown>
}

export interface FloorModel {
  tasks: FloorTask[]
  items: FloorItem[]
}

export function renderFloorLines(f: FloorModel): TermLine[] {
  const lines: TermLine[] = [{ text: 'factory floor', bold: true }]
  if (!f.tasks.length) lines.push({ text: '  no tasks', dim: true })
  // Two lines each, stopped and waiting first across every project, then the status.
  for (const s of sortSummaries(f.tasks.map((t) => t.summary))) {
    const t = f.tasks.find((x) => x.summary === s)!
    const [head, sub] = summaryLines(s, { project: true })
    lines.push({ ...head, text: '  ' + head.text })
    lines.push({ ...sub, text: `    ${sub.text} · ${t.status}${t.mode === 'unattended' ? ' · unattended' : ''}` })
  }
  const blocking = f.items.filter((i) => i.blocking)
  const other = f.items.filter((i) => !i.blocking)
  lines.push({ text: `inbox: ${blocking.length} blocking, ${other.length} other`, bold: true })
  for (const i of blocking) lines.push({ text: `  ! ${i.project}/${i.id}  ${i.kind}: ${i.title}`, color: 'yellow', bold: true })
  for (const i of other) lines.push({ text: `  · ${i.project}/${i.id}  ${i.kind}: ${i.title}` })
  return lines
}

export function renderFloorSvg(f: FloorModel, width = 420): string {
  const lines = renderFloorLines(f)
  const colorOf = (c?: string): string =>
    c === 'blue' ? '#3b6fe0' : c === 'yellow' ? '#d98a1c' : c === 'green' ? '#2f9e6b' : 'currentColor'
  const rows = lines.map(
    (l, i) =>
      `<text x="12" y="${22 + i * 18}" font-size="12" fill="${l.dim ? '#8a919c' : colorOf(l.color)}"${l.bold ? ' font-weight="600"' : ''}>${esc(l.text)}</text>`,
  )
  const h = 30 + lines.length * 18
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}" font-family="-apple-system, system-ui, sans-serif">${THEME}${rows.join('')}</svg>`
}
