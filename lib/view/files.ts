// The pane's Files list (spec 2026-11-24-pane-workflow-docs D4, D11, D14) and the texts around it: group titles,
// action words, the copy notice, HOME shortened to `~`. Pure. lib/draw/chip.ts makes the chip from an item's
// resource; this file holds only what the chip is made from (spec 2026-11-24-arch-restructure D10).

import { workflowDocs } from '../record/docs.ts'
import type { DocGroup, DocRoots } from '../record/docs.ts'
import type { TaskView } from '../record/fold.ts'
import type { ResolvedLayout } from '../speclayout.ts'

// D53: what the task made, for the pane to link. Only what the record names; nothing is read here.
export interface PaneResource {
  label: string
  // path: a local file or folder; copy: text to copy (a branch); url: a web page.
  kind: 'path' | 'copy' | 'url'
  target: string
  // spec 2026-11-24-pane-workflow-docs D4: the group and role of the workflowDocs entry.
  group: DocGroup
  role: string
  // A path only: a file opens and reveals, a folder shows in Finder (D6).
  pathKind?: 'file' | 'dir'
  // A task file the record finished (D5).
  done?: boolean
}

// spec 2026-11-24-pane-workflow-docs D1: the pane draws workflowDocs and nothing else; this only renames fields.
export function paneResources(view: TaskView, layout: ResolvedLayout, roots: DocRoots): PaneResource[] {
  return workflowDocs(view, layout, roots).map((e) => ({
    label: e.label,
    kind: e.kind === 'file' || e.kind === 'dir' ? 'path' : e.kind,
    target: e.path,
    group: e.group,
    role: e.role,
    ...(e.kind === 'file' || e.kind === 'dir' ? { pathKind: e.kind } : {}),
    ...(e.done === undefined ? {} : { done: e.done }),
  }))
}

// D54, spec 2026-11-24-pane-workflow-docs D10: HOME at the start of a path becomes `~`, so a notice or `bake task
// docs` does not show the person's home path.
export function shortPath(path: string, home: string): string {
  if (!home) return path
  if (path === home) return '~'
  return path.startsWith(home + '/') ? '~' + path.slice(home.length) : path
}

// D54: the one-line notice after a resource button copies (or fails to copy) its text.
export function copyNotice(r: Pick<PaneResource, 'label' | 'kind' | 'target'>, result: { isCopied: boolean; reason?: string }, home: string): string {
  if (!result.isCopied) return `Could not copy (${result.reason || 'error'}). ${r.label}: ${shortPath(r.target, home)}`
  if (r.kind === 'copy') return `Copied ${r.label}`
  if (r.kind === 'url') return `Copied ${r.label} link: ${r.target}`
  return `Copied ${r.label} path: ${shortPath(r.target, home)}`
}

// spec 2026-11-24-pane-workflow-docs D6, D14: what a press does. open: the default application; reveal: the file in
// Finder; finder: a folder in Finder; copy: the path or branch to the clipboard; link: a web page.
export type FileAction = 'open' | 'reveal' | 'finder' | 'copy' | 'link'

// D128 D9: the word says what a press does. An HTML file and a web page open in the browser; a file shown in Finder
// and a folder alike say Show in Finder; a copy says what it copies.
const ACTION_LABEL: Record<FileAction, string> = { open: 'Open', reveal: 'Show in Finder', finder: 'Show in Finder', copy: 'Copy path', link: 'Open in browser' }

// D14 (3): every action has a word; the terminal draws it as a text button (`[Open]`). `r` is the item the action
// is on, when the word depends on it.
export function actionLabel(a: FileAction, terminal = false, r?: Pick<PaneResource, 'kind' | 'target'>): string {
  let word = ACTION_LABEL[a]
  if (a === 'open' && r && /\.html?$/i.test(r.target)) word = 'Open in browser'
  if (a === 'copy' && r?.kind === 'copy') word = 'Copy branch'
  if (a === 'copy' && r?.kind === 'url') word = 'Copy link'
  return terminal ? `[${word}]` : word
}

// D7: the note on a path the last stat did not find.
export const MISSING_NOTE = 'not yet'

// D14 (4): the documents a stage works on, by workflowDocs role. One table for the pane and the terminal.
export function stageDocRoles(stage: string | null | undefined): string[] {
  if (stage === 'spec' || stage === 'spec-review') return ['spec']
  if (stage === 'slice' || stage === 'implement') return ['tasks', 'task-file']
  return []
}

export interface FileItem {
  // What the item is; lib/draw/chip.ts draws the chip from it.
  resource: PaneResource
  // ✓: a task file the record finished.
  done: boolean
  // `not yet`: the last stat found nothing there (D7).
  missing: boolean
  // ● and a bold name: the current stage works on it.
  current: boolean
  // What a press on the name does; `actions` starts with it.
  primary: FileAction
  actions: FileAction[]
}

export interface FileGroup {
  id: DocGroup
  title: string
  count: number
  items: FileItem[]
}

export interface FilesOptions {
  // `terminal`, `desktop`, `vscode` or `mobile` (the press surface); every other than terminal is remote.
  surface: string
  stage?: string | null
  // Path → whether the last stat found it (D7). A path not in the map counts as there.
  exists?: Record<string, boolean>
  // The record's task-files count, for the remote `Task files · n of total` chip (D11).
  taskFiles?: { total: number; done: string[] } | null
}

// The group headers, for the pane and `bake task docs`.
export const GROUP_TITLE: Record<DocGroup, string> = { task: 'Task', spec: 'Spec', project: 'Project', delivery: 'Delivery' }
const GROUP_ORDER: DocGroup[] = ['task', 'spec', 'project', 'delivery']

function actionsOf(r: PaneResource, mobile: boolean, missing: boolean): FileAction[] {
  if (r.kind === 'copy') return ['copy']
  if (r.kind === 'url') return ['link', 'copy']
  // I6: nothing opens from a phone. D7: nothing opens where nothing is; copying still works.
  if (mobile || missing) return ['copy']
  return r.pathKind === 'dir' ? ['finder', 'copy'] : ['open', 'reveal', 'copy']
}

// D11: on a remote surface the task files fold into one chip that behaves as the tasks folder.
function foldTaskFiles(list: PaneResource[], taskFiles: FilesOptions['taskFiles']): PaneResource[] {
  const files = list.filter((r) => r.role === 'task-file')
  const total = Math.max(taskFiles?.total ?? 0, files.length)
  const first = files[0]
  const folder = first ? first.target.split('/').slice(0, -1).join('/') : list.find((r) => r.role === 'tasks')?.target
  const rest = list.filter((r) => r.role !== 'task-file')
  if (!total || !folder) return rest
  const done = Math.min(files.filter((r) => r.done).length, total)
  const chip: PaneResource = { label: `Task files · ${done} of ${total}`, kind: 'path', target: folder, group: 'task', role: 'task-files', pathKind: 'dir' }
  const at = rest.findIndex((r) => r.group !== 'task')
  return at < 0 ? [...rest, chip] : [...rest.slice(0, at), chip, ...rest.slice(at)]
}

// spec 2026-11-24-pane-workflow-docs D4, D11, D14: the Files list in groups, with what each item is and what a press
// does. Pure: the mod passes the stat results in `exists`. An empty group is left out, so it has no header.
export function filesModel(list: PaneResource[], opts: FilesOptions): FileGroup[] {
  const terminal = opts.surface === 'terminal'
  const mobile = opts.surface === 'mobile'
  const roles = stageDocRoles(opts.stage)
  const shown = terminal ? list : foldTaskFiles(list, opts.taskFiles)
  const items = shown.map((r): FileItem => {
    const missing = r.kind === 'path' && opts.exists?.[r.target] === false
    const actions = actionsOf(r, mobile, missing)
    const current = roles.includes(r.role) || (r.role === 'task-files' && roles.includes('task-file'))
    return { resource: r, done: r.done === true, missing, current, primary: actions[0], actions }
  })
  return GROUP_ORDER.map((id) => {
    const own = items.filter((i) => i.resource.group === id)
    return { id, title: GROUP_TITLE[id], count: own.length, items: own }
  }).filter((g) => g.items.length)
}
