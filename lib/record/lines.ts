// spec 2026-11-24-arch-restructure D9: every task record line (tasks/<task-id>/events.jsonl) is built here, so the
// writers and the projections in lib/record/ read one shape. The fields and their order are the ones bake wrote
// before this module (main:D20: each writer still only appends). lib/node/tasks.ts appendEvent writes them.
// Pure: no node built-ins, so the mod can import it.

import type { StageState } from '../types.ts'
import type { TaskEvent } from './fold.ts'

type Line<T extends TaskEvent['type']> = Extract<TaskEvent, { type: T }>

// D45, D57: a task made by `bake task new`, or by the stage hooks for a project skill run (`auto`).
export function createdLine(at: number, title: string, project: string, auto = false): Line<'created'> {
  return { type: 'created', at, mode: 'interactive', title, project, ...(auto ? { auto: true as const } : {}) }
}

export function boundLine(at: number, sessionId: string): Line<'bound'> {
  return { type: 'bound', at, session_id: sessionId }
}

export function unboundLine(at: number, sessionId: string, reason: 'unbind' | 'reset'): Line<'unbound'> {
  return { type: 'unbound', at, session_id: sessionId, reason }
}

// The session's stage state as the task record keeps it (D45, D52).
export function stageLine(at: number, sessionId: string, s: StageState): Line<'stage'> {
  return { type: 'stage', at, session_id: sessionId, stage: s.stage, route: s.route, done: [...s.done], waiting: s.waiting, uncertain: s.uncertain, actor: s.actor, rework: s.rework ?? null, rounds: { ...(s.rounds ?? {}) }, blocked: s.blocked ?? null }
}

// spec 2026-11-24-pane-workflow-docs D3: `repo` is the toplevel of the worktree the command ran in; old bake ignores it.
export function specLine(at: number, specId: string, repo: string | null): Line<'spec'> {
  return { type: 'spec', at, spec_id: specId, ...(repo ? { repo } : {}) }
}

// D68: a project skill's spec file or tasks folder (repo-relative).
export function artifactLine(at: number, kind: 'spec' | 'tasks', path: string): Line<'artifact'> {
  return { type: 'artifact', at, kind, path }
}

// D75: the task file count and, with `--done`, one finished file name.
export function taskFilesLine(at: number, total: number, done?: string): Line<'task-files'> {
  return { type: 'task-files', at, total, ...(done !== undefined ? { done } : {}) }
}

export function endedLine(at: number, reason: 'pr' | 'abandoned', branch?: string, pr?: string): Line<'ended'> {
  return { type: 'ended', at, reason, ...(branch ? { branch } : {}), ...(pr ? { pr } : {}) }
}

export function pushedLine(at: number, branch: string): Line<'pushed'> {
  return { type: 'pushed', at, branch }
}

export function prLine(at: number, url: string): Line<'pr'> {
  return { type: 'pr', at, url }
}

// D25: a `bake verify` result.
export function verifyLine(at: number, code: number, tests: number): Line<'verify'> {
  return { type: 'verify', at, code, tests }
}

// The runner started (§8.1). `answerId` is absent on a new run.
export function startedLine(at: number, sessionId: string, reason: 'new' | 'answer' | 'dead', answerId?: string): Line<'started'> {
  return { type: 'started', at, session_id: sessionId, answer_id: answerId, reason }
}

export function exitedLine(at: number, code: number, tokens?: number): Line<'exited'> {
  return tokens === undefined ? { type: 'exited', at, code } : { type: 'exited', at, code, tokens }
}

export function noteLine(at: number, text: string): Line<'note'> {
  return { type: 'note', at, text }
}

// `bake retry` (the person).
export function retryLine(at: number): Line<'retry'> {
  return { type: 'retry', at }
}

// D26: a gate question an unattended /bake run sent to the inbox.
export function askedLine(at: number, itemId: string): Line<'asked'> {
  return { type: 'asked', at, item_id: itemId }
}

// D31: an unattended run handed over to a person.
export function needsInteractiveLine(at: number, itemId: string, tool: string): Line<'needs_interactive'> {
  return { type: 'needs_interactive', at, item_id: itemId, tool }
}

export function openedLine(at: number): Line<'opened'> {
  return { type: 'opened', at }
}

// D98: a stopped handoff's inbox item.
export function blockedLine(at: number, itemId: string, reason: string): Line<'blocked'> {
  return { type: 'blocked', at, item_id: itemId, reason }
}
