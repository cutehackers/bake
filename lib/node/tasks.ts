// Task files (D7, D20): queue request (bake add), status (tick only), events (append only).

import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { appendJsonl, listDirs, listFiles, readJson, writeJsonAtomic, writeOnce, exists } from './fsx.ts'
import { projectDirs, taskDir } from './home.ts'
import type { StatusFile } from '../record/status.ts'
import type { TaskEvent } from '../record/fold.ts'
import { parseEvents } from '../record/fold.ts'
import { RECORD_FILE } from '../record/files.ts'
import { emptyRecord, projectRecord } from '../record/record.ts'
import type { TaskRecord } from '../record/record.ts'
import { loadTaskRecord, readOnce } from '../io.ts'
import { nodeReader } from './reader.ts'

export interface TaskRequest {
  id: string
  project: string
  title: string
  prompt: string
  source: 'chat' | 'jira' | 'note' | 'monitor' | 'cli'
  ref?: string
  created_at: string
  // Branch the runner creates for the task.
  branch: string
}

export function newTaskId(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
    .replace(/-+$/, '')
  return `${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${slug || 'task'}-${randomBytes(2).toString('hex')}`
}

export function addTask(project: string, req: Omit<TaskRequest, 'id' | 'project' | 'created_at' | 'branch'> & { id?: string; branch?: string }): TaskRequest {
  const id = req.id ?? newTaskId(req.title)
  const full: TaskRequest = { ...req, id, project, created_at: new Date().toISOString(), branch: req.branch ?? `bake/${id}` }
  const ok = writeOnce(path.join(projectDirs(project).queue, `${id}.json`), JSON.stringify(full, null, 2) + '\n')
  if (!ok) throw new Error(`task ${id} already exists`)
  return full
}

export function readRequest(project: string, id: string): TaskRequest | null {
  return readJson<TaskRequest>(path.join(projectDirs(project).queue, `${id}.json`))
}

// spec 2026-11-24-arch-restructure D9: the one place on the node side that knows where a task record is. Every line
// comes from lib/record/lines.ts and goes through appendEvent.
export function eventsFile(project: string, id: string): string {
  return path.join(taskDir(project, id), RECORD_FILE)
}

export function appendEvent(project: string, id: string, ev: TaskEvent): void {
  appendJsonl(eventsFile(project, id), ev)
}

// spec 2026-11-24-arch-restructure I4, I8: the task's record as its projections, read with the shared loader and the
// node Reader. A record that cannot be read has no lines.
export async function taskRecord(project: string, id: string): Promise<TaskRecord> {
  return (await loadTaskRecord(nodeReader, eventsFile(project, id), id)) ?? emptyRecord(id)
}

// The task record for the stage hooks (D45): null when the file is missing or cannot be read, so a caller
// can tell "no record" from "a record with no lines" and never recreates an archived folder.
export async function existingRecord(project: string, id: string): Promise<TaskRecord | null> {
  return loadTaskRecord(nodeReader, eventsFile(project, id), id)
}

function archivedFile(project: string, month: string, id: string): string {
  return path.join(projectDirs(project).archive, month, id, 'task', RECORD_FILE)
}

// Archived task ids (archive/<month>/<task-id>/), month by month: the given months, or every month there is.
function archivedIds(project: string, months?: string[]): { month: string; id: string }[] {
  const archive = projectDirs(project).archive
  return (months ?? listDirs(archive)).flatMap((month) => listDirs(path.join(archive, month)).map((id) => ({ month, id })))
}

// Archived task records (archive/<month>/<task-id>/task/events.jsonl) as projections. An unreadable record has no lines.
export async function archivedRecords(project: string, months?: string[]): Promise<TaskRecord[]> {
  const out: TaskRecord[] = []
  for (const { month, id } of archivedIds(project, months)) out.push((await loadTaskRecord(nodeReader, archivedFile(project, month, id), id)) ?? emptyRecord(id))
  return out
}

// F3 metrics input (lib/metrics.ts MetricsInput.tasks): every live task, then every archived one (counted as merged),
// each with its lines before `until`. An unreadable record has no lines.
export async function metricTasks(project: string, until: number): Promise<{ record: TaskRecord; merged: boolean }[]> {
  const record = async (file: string, id: string) => projectRecord(id, ((await readOnce(nodeReader, file, parseEvents))?.events ?? []).filter((e) => e.at < until))
  const out: { record: TaskRecord; merged: boolean }[] = []
  for (const id of taskIds(project)) out.push({ record: await record(eventsFile(project, id), id), merged: false })
  for (const { month, id } of archivedIds(project)) out.push({ record: await record(archivedFile(project, month, id), id), merged: true })
  return out
}

export function statusFile(project: string, id: string): string {
  return path.join(taskDir(project, id), 'status.json')
}

export function readStatus(project: string, id: string): StatusFile | null {
  return readJson<StatusFile>(statusFile(project, id))
}

// Only tick calls this (D7). Writes only when the value changed.
export function writeStatus(project: string, id: string, sf: StatusFile): boolean {
  const cur = readStatus(project, id)
  const same = (a: StatusFile, b: StatusFile) =>
    a.status === b.status && a.launched_at === b.launched_at && a.launch_attempts === b.launch_attempts && a.reason === b.reason && a.answer_id === b.answer_id && a.launch_failed === b.launch_failed
  if (cur && same(cur, sf)) return false
  writeJsonAtomic(statusFile(project, id), { ...sf, updated_at: Date.now() })
  return true
}

export function runLockFile(project: string, id: string): string {
  return path.join(taskDir(project, id), 'run.lock')
}

// Task ids known to the project: queue requests plus task dirs.
export function taskIds(project: string): string[] {
  const dirs = projectDirs(project)
  const ids = new Set<string>(listFiles(dirs.queue).map((f) => path.basename(f, '.json')))
  // D105: an empty folder is not a task.
  for (const d of listDirs(dirs.tasks)) if (listFiles(path.join(dirs.tasks, d), '').length > 0) ids.add(d)
  return [...ids].sort()
}

export function isQueued(project: string, id: string): boolean {
  return exists(path.join(projectDirs(project).queue, `${id}.json`))
}
