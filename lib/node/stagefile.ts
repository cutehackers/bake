// state/<session-id>.json (D18): the hook-side writer. Only stage.detect and stage.prompt call this.

import path from 'node:path'
import fs from 'node:fs'
import { detect } from '../stage.ts'
import { emptyState } from '../types.ts'
import type { BakeEvent, StageState } from '../types.ts'
import { gateRecords } from '../gates.ts'
import { appendJsonl, readJson, writeJsonAtomic } from './fsx.ts'
import type { Project } from './project.ts'
import { rememberProject } from './project.ts'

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

export function applyEvent(p: Project, sessionId: string, ev: BakeEvent, now = Date.now(), toolUseId?: string): StateFile {
  const cur = readState(p, sessionId)
  const r = detect(p.adapter, cur, ev, now)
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
  if (!r.changed) return cur
  const next: StateFile = { ...cur, ...r.state, task_id: cur.task_id ?? process.env.BAKE_TASK_ID ?? null, skill: p.adapter.skill ?? 'bake' }
  writeJsonAtomic(stateFile(p, sessionId), next)
  appendJsonl(p.dirs.stageLog, { at: now, session_id: sessionId, stage: next.stage, route: next.route, waiting: next.waiting, uncertain: next.uncertain, task_id: next.task_id ?? null })
  rememberProject(p)
  return next
}
