// Inbox items and answers (D20, D27). One file per item, written once by its creator; one file per
// answer, written once by `bake answer`.

import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { listFiles, readJson, writeOnce } from './fsx.ts'
import { projectDirs } from './home.ts'
import { notify } from './notify.ts'
import { sanitize } from '../mask.ts'
import { branchesToCheck, closeDecisions, isStatusKind, itemCause, itemsDecidedBy, refsToCheck, supersededBy } from '../inboxclose.ts'
import type { CloseDecision, CloseReason, PersonCommand, PrStateName } from '../inboxclose.ts'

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
  // D106: is an open interactive task finished?
  | 'idle-task'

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
  // D99: the branch a status item is about.
  branch?: string | null
  // D103: what failed, so only the same failure on the same branch replaces it.
  cause?: string
}

export interface Answer {
  item_id: string
  answered_at: string
  text: string
  // question -> chosen label(s)
  choices?: Record<string, string>
  // D99: who closed the item. Absent means person (answers written before D99).
  closed_by?: 'person' | 'tick'
  reason?: CloseReason | 'accepted' | 'rejected' | 'opened'
}

export function closedByPerson(a: Answer): boolean {
  return (a.closed_by ?? 'person') === 'person'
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
  if (isStatusKind(full.kind)) full.cause = itemCause(full)
  const ok = writeOnce(path.join(dirs.inbox, `${full.id}.json`), JSON.stringify(full, null, 2) + '\n')
  if (!ok) return null
  // D103: the same failure on the same branch is open once. Closing the older ones never fails the creator.
  try {
    for (const id of supersededBy(openItems(project), full)) closeItem(project, id, 'tick', 'superseded')
  } catch {
    // the next tick closes them
  }
  // D27: the creator notifies at once for blocking items.
  if (full.blocking && opts.notify !== false) notify(`bake: ${project}`, `${full.kind}: ${full.title}`, { project, item_id: full.id, task_id: full.task_id })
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

// D99–D101: close an item by writing its answer once. False when it already has one.
export function closeItem(project: string, id: string, by: 'person' | 'tick', reason: NonNullable<Answer['reason']>, text = ''): boolean {
  return writeAnswer(project, { item_id: id, answered_at: new Date().toISOString(), text: text || `closed: ${reason}`, closed_by: by, reason })
}

// D99, D101, D104: the open status items to close in one project. `pr.state` asks gh about one ref and
// `pr.gone` whether a branch is gone everywhere; each is called once per ref or branch. Without `pr` only
// superseded and handed-off items close. With `apply` the answers are written (closed_by tick).
export interface PrLookup {
  state: (ref: string) => PrStateName
  gone: (branch: string) => boolean
}

export function closeStatusItems(project: string, opts: { apply: boolean; pr: PrLookup | null }): { item: InboxItem; decision: CloseDecision }[] {
  const all = listItems(project)
  const answered = answeredIds(project)
  const open = all.filter((i) => !answered.has(i.id))
  const states: Record<string, PrStateName> = {}
  const gone = new Set<string>()
  if (opts.pr) {
    for (const ref of refsToCheck(open)) states[ref] = opts.pr.state(ref)
    for (const b of branchesToCheck(open, states)) if (opts.pr.gone(b)) gone.add(b)
  }
  const byId = new Map(open.map((i) => [i.id, i]))
  const out: { item: InboxItem; decision: CloseDecision }[] = []
  for (const d of closeDecisions(open, states, { gone, all })) {
    const item = byId.get(d.id)!
    if (opts.apply && !closeItem(project, d.id, 'tick', d.reason)) continue
    out.push({ item, decision: d })
  }
  return out
}

// D100: a person's command answers the open proposal items that name it. Never throws.
export function closeDecidedItems(project: string, c: PersonCommand, reason: 'accepted' | 'rejected'): string[] {
  try {
    return itemsDecidedBy(openItems(project), c).filter((id) => closeItem(project, id, 'person', reason))
  } catch {
    return []
  }
}
