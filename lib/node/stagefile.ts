// state/<session-id>.json (D18): the hook-side writer. Only stage.detect and stage.prompt call this.

import path from 'node:path'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { autoTaskStage, detect, isSubagentCall, taskBinding } from '../stage.ts'
import { emptyState } from '../types.ts'
import type { BakeEvent, StageState } from '../types.ts'
import type { TaskEvent } from '../status.ts'
import { foldRecord, seedState } from '../taskrecord.ts'
import type { TaskView } from '../taskrecord.ts'
import { gateRecords } from '../gates.ts'
import { maskSecrets } from '../mask.ts'
import { currentBranch } from './git.ts'
import { appendJsonl, readJson, writeJsonAtomic } from './fsx.ts'
import type { Project } from './project.ts'
import { rememberProject } from './project.ts'
import { appendEvent, eventsFile, newTaskId, readRecord } from './tasks.ts'

export interface StateFile extends StageState {
  task_id?: string | null
  skill?: string
  // D57: the title of a project skill run that has no task yet; the task is made on its first work stage.
  pending_task?: string | null
}

export function stateFile(p: Project, sessionId: string): string {
  return path.join(p.dirs.state, `${sessionId}.json`)
}

export function readState(p: Project, sessionId: string): StateFile {
  return readJson<StateFile>(stateFile(p, sessionId)) ?? { ...emptyState(sessionId, p.key, Date.now()), task_id: process.env.BAKE_TASK_ID ?? null }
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
export function applyEvent(p: Project, sessionId: string, ev: BakeEvent, now = Date.now(), toolUseId?: string): StateFile {
  const cur = readState(p, sessionId)
  const envTask = process.env.BAKE_TASK_ID || null
  const binding = envTask ? undefined : taskBinding(ev)
  let bindTo: { id: string; view: TaskView } | null = null
  let base: StateFile = cur
  if (typeof binding === 'string') {
    const events = readRecord(p.key, binding)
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
  const letGo = (reason: 'unbind' | 'reset', close: boolean) => {
    if (!taskId || envTask) return
    const events = readRecord(p.key, taskId)
    if (events && foldRecord(taskId, events).holder === sessionId) {
      appendEvent(p.key, taskId, { type: 'unbound', at: now, session_id: sessionId, reason })
      const touched = events.some((e) => e.type === 'pushed' || e.type === 'pr' || e.type === 'ended')
      if (close && isAuto(events) && !touched) appendEvent(p.key, taskId, { type: 'ended', at: now, reason: 'abandoned' })
    }
    taskId = null
  }
  if (r.rule?.reset) letGo('reset', true)
  if (binding === null) letGo('unbind', false)
  if (bindTo && taskId && taskId !== bindTo.id) letGo('unbind', true)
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
    const events = readRecord(p.key, taskId)
    const view = events ? foldRecord(taskId, events) : null
    if (events && view && isAuto(events) && !view.ended && view.holder === sessionId && view.pr !== prUrl) {
      const branch = currentBranch(p.cwd)
      if (branch) appendEvent(p.key, taskId, { type: 'pushed', at: now, branch })
      appendEvent(p.key, taskId, { type: 'pr', at: now, url: prUrl })
    }
  }

  const stageChanged = r.changed || base !== cur
  if (!stageChanged && taskId === before && !bindTo && !made && pending === (cur.pending_task ?? null)) return cur
  const next: StateFile = { ...cur, ...r.state, task_id: taskId, skill: p.adapter.skill ?? 'bake', pending_task: pending }
  if (bindTo || made) {
    const id = (bindTo?.id ?? made)!
    appendEvent(p.key, id, { type: 'bound', at: now, session_id: sessionId })
    appendEvent(p.key, id, stageLine(sessionId, next, now))
  } else if (stageChanged && taskId) {
    const events = readRecord(p.key, taskId)
    if (events) {
      const view = foldRecord(taskId, events)
      if (!view.ended && (view.holder === sessionId || !events.some((e) => e.type === 'bound'))) appendEvent(p.key, taskId, stageLine(sessionId, next, now))
    }
  }
  writeJsonAtomic(stateFile(p, sessionId), next)
  if (stageChanged) {
    appendJsonl(p.dirs.stageLog, { at: now, session_id: sessionId, from: cur.stage, stage: next.stage, route: next.route, waiting: next.waiting, uncertain: next.uncertain, task_id: next.task_id ?? null })
  }
  rememberProject(p)
  return next
}
