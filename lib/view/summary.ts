// Progress summary (spec 2026-11-11-multi-spec-progress §4.3): one open task as a floor row or a pick-list row, and
// the text of its two lines. Pure; lib/draw adds the marks and the styling (spec 2026-11-24-arch-restructure D10).

import { emptyState } from '../types.ts'
import type { Graph } from '../types.ts'
import type { TaskView } from '../record/fold.ts'
import { titleOf } from '../record/fold.ts'
import { paneModel } from './pane.ts'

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

// The two lines' text: what stage and whose turn, then where on the route and which task. `project` adds the
// project name to the id (the floor spans projects; the pick list does not).
export function summaryText(s: ProgressSummary, opts: { project: boolean }): { head: string; sub: string } {
  const stage = s.stage ?? 'Not started'
  const head =
    s.turn === 'stopped'
      ? `YOUR TURN · ${stage} stopped · ${s.title}`
      : s.turn === 'waiting'
        ? `YOUR TURN · ${stage} · ${s.title}`
        : `${stage} · ${s.title}`
  const parts = [
    s.progress,
    s.files ? `tasks ${s.files.done} of ${s.files.total}` : '',
    opts.project ? `${s.project}/${s.id}` : s.id,
    s.holder ? `session ${s.holder.slice(0, 8)}` : '',
  ].filter(Boolean)
  return { head, sub: parts.join(' · ') }
}
