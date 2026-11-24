// Factory floor (D27): every task's place and the inbox, as rows of text in drawing order. Pure; lib/draw adds the
// marks, indents and styling, and the mod puts a button on the task and item rows (spec 2026-11-24-arch-restructure D10).

import { sortSummaries, summaryText } from './summary.ts'
import type { ProgressSummary } from './summary.ts'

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

// One floor row. `task` is a task's first line (its summary head) and `task-sub` its second; `item` is an inbox item.
export type FloorRow =
  | { kind: 'title' | 'none' | 'inbox'; text: string }
  | { kind: 'task' | 'task-sub'; text: string; task: FloorTask; summary: ProgressSummary }
  | { kind: 'item'; text: string; item: FloorItem }

// The inbox item's name on its row: `project/id`.
export function floorItemKey(i: FloorItem): string {
  return `${i.project}/${i.id}`
}

export function floorRows(f: FloorModel): FloorRow[] {
  const rows: FloorRow[] = [{ kind: 'title', text: 'factory floor' }]
  if (!f.tasks.length) rows.push({ kind: 'none', text: 'no tasks' })
  // Two lines each, stopped and waiting first across every project, then the status.
  for (const s of sortSummaries(f.tasks.map((t) => t.summary))) {
    const task = f.tasks.find((x) => x.summary === s)!
    const { head, sub } = summaryText(s, { project: true })
    rows.push({ kind: 'task', text: head, task, summary: s })
    rows.push({ kind: 'task-sub', text: `${sub} · ${task.status}${task.mode === 'unattended' ? ' · unattended' : ''}`, task, summary: s })
  }
  const blocking = f.items.filter((i) => i.blocking)
  const other = f.items.filter((i) => !i.blocking)
  rows.push({ kind: 'inbox', text: `inbox: ${blocking.length} blocking, ${other.length} other` })
  for (const item of [...blocking, ...other]) rows.push({ kind: 'item', text: `${floorItemKey(item)}  ${item.kind}: ${item.title}`, item })
  return rows
}
