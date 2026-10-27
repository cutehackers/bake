// state/<session-id>.json (D18): the hook-side writer. Only stage.detect and stage.prompt call this.

import path from 'node:path'
import fs from 'node:fs'
import { detect, taskBinding } from '../stage.ts'
import { emptyState } from '../types.ts'
import type { BakeEvent, StageState } from '../types.ts'
import type { TaskEvent } from '../status.ts'
import { foldRecord, seedState } from '../taskrecord.ts'
import type { TaskView } from '../taskrecord.ts'
import { gateRecords } from '../gates.ts'
import { appendJsonl, readJson, writeJsonAtomic } from './fsx.ts'
import type { Project } from './project.ts'
import { rememberProject } from './project.ts'
import { appendEvent, readRecord } from './tasks.ts'

export interface StateFile extends StageState {
  task_id?: string | null
  skill?: string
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
  const letGo = (reason: 'unbind' | 'reset') => {
    if (!taskId || envTask) return
    const events = readRecord(p.key, taskId)
    if (events && foldRecord(taskId, events).holder === sessionId) appendEvent(p.key, taskId, { type: 'unbound', at: now, session_id: sessionId, reason })
    taskId = null
  }
  if (r.rule?.reset) letGo('reset')
  if (binding === null) letGo('unbind')
  if (bindTo && taskId && taskId !== bindTo.id) letGo('unbind')
  if (bindTo) taskId = bindTo.id

  const stageChanged = r.changed || base !== cur
  if (!stageChanged && taskId === before && !bindTo) return cur
  const next: StateFile = { ...cur, ...r.state, task_id: taskId, skill: p.adapter.skill ?? 'bake' }
  if (bindTo) {
    appendEvent(p.key, bindTo.id, { type: 'bound', at: now, session_id: sessionId })
    appendEvent(p.key, bindTo.id, stageLine(sessionId, next, now))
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
