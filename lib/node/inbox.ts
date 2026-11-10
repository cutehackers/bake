// Inbox items and answers (D20, D27). One file per item, written once by its creator; one file per
// answer, written once by `bake answer`.

import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { listFiles, readJson, writeOnce } from './fsx.ts'
import { projectDirs } from './home.ts'
import { notify } from './notify.ts'
import { sanitize } from '../mask.ts'

export type ItemKind =
  // blocking
  | 'gate'
  | 'push-gate'
  | 'failed'
  | 'interactive'
  | 'verify-weak'
  | 'over-time'
  | 'broken-log'
  // non-blocking
  | 'pr-ready'
  | 'promotion'
  | 'project-proposal'
  | 'improvement'
  | 'gate-reduction'
  | 'rollback'
  | 'mixed-flow'

export const BLOCKING: ItemKind[] = ['gate', 'push-gate', 'failed', 'interactive', 'verify-weak', 'over-time', 'broken-log']

export interface InboxItem {
  id: string
  project: string
  task_id: string | null
  kind: ItemKind
  blocking: boolean
  title: string
  body: string
  created_at: string
  created_by: string
  // For gate items: the questions and options to answer.
  questions?: { question: string; header?: string; options: string[]; multiSelect?: boolean }[]
  // For pr-ready items (D20): verification, review verdict, diff size, push gate result.
  details?: Record<string, unknown>
  // For gate items: where the run was, for gate records (D29).
  gate?: { stage: string | null; session_id: string | null }
}

export interface Answer {
  item_id: string
  answered_at: string
  text: string
  // question -> chosen label(s)
  choices?: Record<string, string>
}

export function newItemId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`
}

export function createItem(
  project: string,
  item: Omit<InboxItem, 'id' | 'project' | 'blocking' | 'created_at'> & { id?: string },
  opts: { notify?: boolean } = {},
): InboxItem | null {
  const dirs = projectDirs(project)
  const full: InboxItem = {
    ...item,
    id: item.id ?? newItemId(item.kind),
    project,
    blocking: BLOCKING.includes(item.kind),
    title: sanitize(item.title).text,
    body: sanitize(item.body).text,
    created_at: new Date().toISOString(),
  }
  const ok = writeOnce(path.join(dirs.inbox, `${full.id}.json`), JSON.stringify(full, null, 2) + '\n')
  if (!ok) return null
  // D27: the creator notifies at once for blocking items.
  if (full.blocking && opts.notify !== false) notify(`bake: ${project}`, `${full.kind}: ${full.title}`)
  return full
}

export function listItems(project: string): InboxItem[] {
  return listFiles(projectDirs(project).inbox)
    .map((f) => readJson<InboxItem>(f))
    .filter((x): x is InboxItem => x !== null)
}

export function readItem(project: string, id: string): InboxItem | null {
  return readJson<InboxItem>(path.join(projectDirs(project).inbox, `${id}.json`))
}

export function answeredIds(project: string): Set<string> {
  return new Set(listFiles(projectDirs(project).answers).map((f) => path.basename(f, '.json')))
}

export function readAnswer(project: string, id: string): Answer | null {
  return readJson<Answer>(path.join(projectDirs(project).answers, `${id}.json`))
}

export function writeAnswer(project: string, answer: Answer): boolean {
  return writeOnce(path.join(projectDirs(project).answers, `${answer.item_id}.json`), JSON.stringify(answer, null, 2) + '\n')
}

// Open items: no answer yet, and not archived.
export function openItems(project: string): InboxItem[] {
  const answered = answeredIds(project)
  return listItems(project).filter((i) => !answered.has(i.id))
}

export function itemsForTask(project: string, taskId: string): string[] {
  const dirs = projectDirs(project)
  const out: string[] = []
  for (const f of listFiles(dirs.inbox)) {
    const it = readJson<InboxItem>(f)
    if (it?.task_id === taskId) {
      out.push(f)
      const a = path.join(dirs.answers, path.basename(f))
      if (fs.existsSync(a)) out.push(a)
    }
  }
  return out
}
