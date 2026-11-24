// state/<session-id>.json (D18): the hook-side writer. Only stage.detect and stage.prompt call this.

import path from 'node:path'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { autoTaskStage, detect, isSubagentCall, taskBinding } from '../stage.ts'
import type { HandoffItem } from '../stage.ts'
import { emptyState } from '../types.ts'
import type { BakeEvent, StageState } from '../types.ts'
import type { TaskEvent } from '../status.ts'
import { foldRecord, seedState } from '../taskrecord.ts'
import type { TaskView } from '../taskrecord.ts'
import { gateRecords } from '../gates.ts'
import { maskSecrets } from '../mask.ts'
import { artifactMatches } from '../adapter.ts'
import { forkParent } from '../fork.ts'
import { artifactPatterns, specLocation } from '../speclayout.ts'
import { afterSlice, emptyFlow, stepFlow } from '../mixedflow.ts'
import type { Flow, FlowWarning } from '../mixedflow.ts'
import { currentBranch } from './git.ts'
import { appendJsonl, readJson, writeJsonAtomic } from './fsx.ts'
import { createItem } from './inbox.ts'
import type { InboxItem } from './inbox.ts'
import type { Project } from './project.ts'
import { rememberProject } from './project.ts'
import { loadState } from '../io.ts'
import { nodeReader } from './reader.ts'
import { specRepo } from './specs.ts'
import { appendEvent, eventsFile, newTaskId, readRecord } from './tasks.ts'

export interface StateFile extends StageState {
  task_id?: string | null
  skill?: string
  // D57: the title of a project skill run that has no task yet; the task is made on its first work stage.
  pending_task?: string | null
  // D69: mixed-flow counts of this run (project skill sessions only).
  flow?: Flow
  // D96: the session this one was forked from, when its first event took over that session's task.
  forked_from?: string
}

// D96: the parent's task, for a session with no state file yet whose transcript starts with another session.
async function forkedTask(p: Project, sessionId: string, transcriptPath: string | undefined): Promise<{ parent: string; task: string } | null> {
  if (!transcriptPath || fs.existsSync(stateFile(p, sessionId))) return null
  let head = ''
  try {
    const fd = fs.openSync(transcriptPath, 'r')
    const buf = Buffer.alloc(65536)
    const n = fs.readSync(fd, buf, 0, buf.length, 0)
    fs.closeSync(fd)
    head = buf.subarray(0, n).toString('utf8')
  } catch {
    return null
  }
  const parent = forkParent(head, sessionId)
  if (!parent) return null
  const task = (await loadState<StateFile>(nodeReader, stateFile(p, parent)))?.task_id
  return typeof task === 'string' && task ? { parent, task } : null
}

const EDIT_TOOL = /^(?:Edit|Write|MultiEdit|NotebookEdit)$/

// The file a pre-call edit names, or null.
function editedFile(ev: BakeEvent): string | null {
  if (ev.kind !== 'tool' || ev.phase !== 'pre' || !EDIT_TOOL.test(ev.tool)) return null
  const f = ev.input.file_path ?? ev.input.notebook_path
  return typeof f === 'string' && f ? f : null
}

// The real path of a file that may not exist yet: the nearest existing folder is resolved
// (macOS /var is /private/var, and git prints the resolved repo root).
function realPath(file: string): string {
  let dir = file
  const rest: string[] = []
  for (;;) {
    try {
      return path.join(fs.realpathSync(dir), ...rest)
    } catch {
      const up = path.dirname(dir)
      if (up === dir) return file
      rest.unshift(path.basename(dir))
      dir = up
    }
  }
}

// D68: the path relative to the repo root with slashes, or null outside the repo or with no root. The root is
// repoFor's (spec 2026-11-24-arch-restructure D5): the session's toplevel, else the main checkout.
function repoRelative(p: Project, abs: string): string | null {
  const root = specRepo(p)
  if (!root) return null
  const rel = path.relative(realPath(root), abs)
  if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return null
  return rel.split(path.sep).join('/')
}

// D68: an `artifact` line per kind the path matches, unless the last line of that kind has the same path.
// Only for an open task this session holds; a subagent's write counts for the session. The patterns come from
// adapter `layout` when it has one (spec 2026-11-12 D9), else from `artifacts`.
async function linkArtifacts(p: Project, taskId: string, sessionId: string, rel: string, now: number): Promise<void> {
  const a = artifactPatterns(p.adapter)
  if (!a.spec && !a.tasks) return
  const events = await readRecord(p.key, taskId)
  if (!events) return
  const view = foldRecord(taskId, events)
  if (view.ended || view.holder !== sessionId) return
  if (artifactMatches(a.spec, rel) && view.specPath !== rel) appendEvent(p.key, taskId, { type: 'artifact', at: now, kind: 'spec', path: rel })
  const dir = path.posix.dirname(rel)
  if (artifactMatches(a.tasks, rel) && view.tasksDir !== dir) appendEvent(p.key, taskId, { type: 'artifact', at: now, kind: 'tasks', path: dir })
}

const WARNING_TITLE: Record<FlowWarning, string> = {
  a: 'slice 호출 없이 implement 호출이 두 번 있었다',
  b: 'slice 이후 spec을 고친 뒤 slice 호출 없이 implement 호출이 있었다',
}

// D69: one non-blocking item per run and kind; writeOnce on the fixed id keeps it one. A failed write is dropped.
function warnMixedFlow(p: Project, sessionId: string, enteredAt: number | null, taskId: string | null, kind: FlowWarning): void {
  const tag = createHash('sha256').update(`${sessionId}:${enteredAt ?? 0}`).digest('hex').slice(0, 4)
  const sid = sessionId.replace(/[^A-Za-z0-9-]/g, '-').slice(0, 8)
  try {
    createItem(p.key, {
      id: `mixed-flow-${sid}-${tag}-${kind}`,
      kind: 'mixed-flow',
      task_id: taskId,
      title: WARNING_TITLE[kind],
      body: `이 저장소의 흐름은 ${p.adapter.skill}, 설계 변경은 tasker부터`,
      created_by: 'stage.detect',
    })
  } catch {
    // The warning is lost; the hook never blocks (§8).
  }
}

export function stateFile(p: Project, sessionId: string): string {
  return path.join(p.dirs.state, `${sessionId}.json`)
}

// spec 2026-11-24-arch-restructure I8: the shared state loader with the node Reader.
export async function readState(p: Project, sessionId: string): Promise<StateFile> {
  return (await loadState<StateFile>(nodeReader, stateFile(p, sessionId))) ?? { ...emptyState(sessionId, p.key, Date.now()), task_id: process.env.BAKE_TASK_ID ?? null }
}

function stageLine(sessionId: string, s: StageState, now: number): TaskEvent {
  return { type: 'stage', at: now, session_id: sessionId, stage: s.stage, route: s.route, done: [...s.done], waiting: s.waiting, uncertain: s.uncertain, actor: s.actor, rework: s.rework ?? null, rounds: { ...(s.rounds ?? {}) }, blocked: s.blocked ?? null }
}

// D57: the title a project skill reset leaves: the first line of the prompt without its first word (`/<name>`),
// or the first line of the Skill args; masked, at most 80 characters. Empty when there is none.
function runTitle(ev: BakeEvent): string {
  const raw = ev.kind === 'prompt' ? ev.text.trimStart().replace(/^\/\S*/, '') : ev.kind === 'tool' && typeof ev.input.args === 'string' ? ev.input.args : ''
  const line = raw.trim().split(/\r?\n/)[0] ?? ''
  return maskSecrets(line).text.trim().slice(0, 80).trim()
}

const GH_PR_CREATE = /(?:^|[\s;&|(])gh\s+pr\s+create(?:\s|$)/
const isAuto = (events: TaskEvent[]) => events.some((e) => e.type === 'created' && e.auto === true)

// D57: one task per run. The id comes from the session and the run's entry time, and making the folder is the
// claim: parallel hooks of one run (two Agent calls) and a retry after a crash bind to the same task.
function makeAutoTask(p: Project, sessionId: string, enteredAt: number | null, title: string, now: number): string {
  const tag = createHash('sha256').update(`${sessionId}:${enteredAt ?? 0}`).digest('hex').slice(0, 4)
  const id = newTaskId(title).replace(/-[0-9a-f]{4}$/, `-${tag}`)
  const dir = path.dirname(eventsFile(p.key, id))
  fs.mkdirSync(path.dirname(dir), { recursive: true })
  try {
    fs.mkdirSync(dir)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') return id
    throw e
  }
  appendEvent(p.key, id, { type: 'created', at: now, mode: 'interactive', title, project: p.key, auto: true })
  return id
}

// Order (D45): bind seeds the state from the task record, detect, a reset or unbind lets go of the task,
// a bind appends `bound` and one `stage` line, any other stage change appends a `stage` line only when this
// session holds the task (or the task has no `bound` line: an unattended run). A record that cannot be read
// gets no lines; the state file is still written. An unattended session (BAKE_TASK_ID) keeps its task.
export async function applyEvent(p: Project, sessionId: string, ev: BakeEvent, now = Date.now(), toolUseId?: string, transcriptPath?: string): Promise<StateFile> {
  const fork = process.env.BAKE_TASK_ID || isSubagentCall(ev) ? null : await forkedTask(p, sessionId, transcriptPath)
  const cur = await readState(p, sessionId)
  const envTask = process.env.BAKE_TASK_ID || null
  const own = envTask ? undefined : taskBinding(ev)
  const binding = own === undefined && fork ? fork.task : own
  let bindTo: { id: string; view: TaskView } | null = null
  let base: StateFile = cur
  if (typeof binding === 'string') {
    const events = await readRecord(p.key, binding)
    const view = events ? foldRecord(binding, events) : null
    // An ended task takes no more bound or stage lines (spec §3.3), so a bind to it does nothing.
    if (view && !view.ended) {
      bindTo = { id: binding, view }
      // A receiving session starts at the record's last stage; a task just made keeps this session's stage.
      if (bindTo.view.state) base = { ...cur, ...seedState(bindTo.view, sessionId, p.key, now) }
    }
  }
  const r = detect(p.adapter, base, ev, now)
  // Gate timing: remember when a question opened; on the answer record it (D29 input).
  if (ev.kind === 'tool' && ev.tool === 'AskUserQuestion' && !ev.agentId) {
    const askFile = path.join(p.dirs.state, `${sessionId}.asks`, `${toolUseId ?? 'last'}`)
    if (ev.phase === 'pre') {
      fs.mkdirSync(path.dirname(askFile), { recursive: true })
      fs.writeFileSync(askFile, JSON.stringify({ at: now, stage: r.state.stage }))
    } else {
      const opened = readJson<{ at: number; stage: StageState['stage'] }>(askFile)
      const recs = gateRecords(ev.input as Parameters<typeof gateRecords>[0], {
        at: now,
        project: p.key,
        session_id: sessionId,
        stage: opened?.stage ?? cur.stage,
        waited_ms: opened ? now - opened.at : 0,
      })
      for (const rec of recs) appendJsonl(p.dirs.gates, rec)
      try {
        fs.rmSync(askFile)
      } catch {
        // ignore
      }
    }
  }
  const before = cur.task_id ?? envTask
  let taskId = before
  // D57: a new run, or a bind to another task, closes an auto task that never pushed or opened a PR, so tick
  // archives it. `bake task unbind` alone leaves it open.
  const letGo = async (reason: 'unbind' | 'reset', close: boolean) => {
    if (!taskId || envTask) return
    const events = await readRecord(p.key, taskId)
    if (events && foldRecord(taskId, events).holder === sessionId) {
      appendEvent(p.key, taskId, { type: 'unbound', at: now, session_id: sessionId, reason })
      const touched = events.some((e) => e.type === 'pushed' || e.type === 'pr' || e.type === 'ended')
      if (close && isAuto(events) && !touched) appendEvent(p.key, taskId, { type: 'ended', at: now, reason: 'abandoned' })
    }
    taskId = null
  }
  if (r.rule?.reset) await letGo('reset', true)
  if (binding === null) await letGo('unbind', false)
  if (bindTo && taskId && taskId !== bindTo.id) await letGo('unbind', true)
  if (bindTo) taskId = bindTo.id

  // D57: a project skill reset leaves a title; a `bake task` result clears it; the first work stage makes the task.
  const projectSkill = Boolean(p.adapter.skill) && !envTask
  let pending = cur.pending_task ?? null
  if (projectSkill && r.rule?.reset && !isSubagentCall(ev)) pending = runTitle(ev) || pending || p.adapter.skill!
  if (binding !== undefined) pending = null
  let made: string | null = null
  if (projectSkill && pending && !taskId && autoTaskStage(r.state.stage)) {
    made = makeAutoTask(p, sessionId, r.state.entered_at, pending, now)
    taskId = made
    pending = null
  }

  // D57: a PR opened by `gh pr create` (a subagent's too) for an auto task the session holds goes to the task,
  // so tick can archive it after the merge. /bake tasks get these lines from `bake handoff`.
  const toolInput = ev.kind === 'tool' ? ev.input : {}
  const prUrl = typeof toolInput._pr_opened === 'string' ? toolInput._pr_opened : null
  if (prUrl && taskId && !envTask && GH_PR_CREATE.test(String(toolInput.command ?? ''))) {
    const events = await readRecord(p.key, taskId)
    const view = events ? foldRecord(taskId, events) : null
    if (events && view && isAuto(events) && !view.ended && view.holder === sessionId && view.pr !== prUrl) {
      const branch = currentBranch(p.cwd)
      if (branch) appendEvent(p.key, taskId, { type: 'pushed', at: now, branch })
      appendEvent(p.key, taskId, { type: 'pr', at: now, url: prUrl })
    }
  }

  // D98: a stopped handoff in a session that holds an open task becomes that task's inbox item, without a
  // notification (the person is in this session). With no task held, nothing is written.
  const stop = toolInput._handoff_item as HandoffItem | undefined
  if (stop && taskId && !envTask) {
    try {
      const events = await readRecord(p.key, taskId)
      const view = events ? foldRecord(taskId, events) : null
      if (view && !view.ended && view.holder === sessionId) {
        const item = createItem(p.key, { kind: stop.kind as InboxItem['kind'], task_id: taskId, title: stop.title, body: stop.body, branch: stop.branch, created_by: 'stage.detect' }, { notify: false })
        if (item) appendEvent(p.key, taskId, { type: 'blocked', at: now, item_id: item.id, reason: stop.title })
      }
    } catch {
      // The item is lost; the hook never blocks (§8).
    }
  }

  // D68: a write to a project artifact path, linked to the task once its record lines are written.
  const edited = envTask ? null : editedFile(ev)
  const abs = edited ? realPath(path.resolve(p.cwd, edited)) : null
  const rel = abs ? repoRelative(p, abs) : null
  const link = async () => {
    if (rel && taskId) await linkArtifacts(p, taskId, sessionId, rel, now)
  }

  // D69, D70: mixed-flow counts. Only where a project skill flow can mix with bake's, never unattended.
  const flowOn = projectSkill && p.adapter.skill !== 'bake'
  const prevFlow = cur.flow ?? emptyFlow()
  let flow = prevFlow
  let warning: FlowWarning | null = null
  if (flowOn) {
    if (r.rule?.reset) flow = emptyFlow()
    // A session that takes over a task past slice already had its slice call.
    if (bindTo) flow = { ...emptyFlow(), slice: afterSlice(bindTo.view.state?.stage ?? null) ? 1 : 0 }
    const moved = ev.kind === 'tool' && ev.tool === 'Agent' && ev.phase === 'pre' && r.rule?.stage ? r.rule.stage : null
    let view: TaskView | null = null
    if (taskId && (moved || abs)) {
      const events = await readRecord(p.key, taskId)
      view = events ? foldRecord(taskId, events) : null
    }
    // A task this event made gets its `bound` line below.
    const held = Boolean(made) || Boolean(view && !view.ended && view.holder === sessionId)
    // spec 2026-11-24-arch-restructure D5: the held task's spec file is where the adapter layout puts it, under the
    // repo root repoFor picks from the task's recorded repo.
    const specAt = view?.specId ? specLocation(p.adapter, view.specId, { repo: specRepo(p, view.repo), homeSpecs: p.dirs.specs })?.spec : null
    const heldSpec = specAt ? realPath(specAt) : null
    const specEdit = Boolean(abs && ((rel && artifactMatches(artifactPatterns(p.adapter).spec, rel)) || (held && abs === heldSpec)))
    const step = stepFlow(flow, { moved, spec_edited: specEdit, stage: base.stage, has_task: held, subagent: isSubagentCall(ev) })
    flow = step.flow
    warning = step.warning
  }
  const flowChanged = JSON.stringify(flow) !== JSON.stringify(prevFlow)

  const stageChanged = r.changed || base !== cur
  if (!stageChanged && taskId === before && !bindTo && !made && pending === (cur.pending_task ?? null) && !flowChanged) {
    await link()
    return cur
  }
  const next: StateFile = { ...cur, ...r.state, task_id: taskId, skill: p.adapter.skill ?? 'bake', pending_task: pending, ...(flowOn ? { flow } : {}), ...(fork && bindTo ? { forked_from: fork.parent } : {}) }
  if (bindTo || made) {
    const id = (bindTo?.id ?? made)!
    appendEvent(p.key, id, { type: 'bound', at: now, session_id: sessionId })
    appendEvent(p.key, id, stageLine(sessionId, next, now))
  } else if (stageChanged && taskId) {
    const events = await readRecord(p.key, taskId)
    if (events) {
      const view = foldRecord(taskId, events)
      if (!view.ended && (view.holder === sessionId || !events.some((e) => e.type === 'bound'))) appendEvent(p.key, taskId, stageLine(sessionId, next, now))
    }
  }
  await link()
  writeJsonAtomic(stateFile(p, sessionId), next)
  if (warning) warnMixedFlow(p, sessionId, next.entered_at, taskId, warning)
  if (stageChanged) {
    appendJsonl(p.dirs.stageLog, { at: now, session_id: sessionId, from: cur.stage, stage: next.stage, route: next.route, waiting: next.waiting, uncertain: next.uncertain, task_id: next.task_id ?? null })
  }
  rememberProject(p)
  return next
}
