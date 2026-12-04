// One task's workflow documents (spec 2026-11-24-pane-workflow-docs D1, D2, D4, D5, I1, I4, I5). Pure: no node
// built-ins and no file reads, so the pane, its remote chips and `bake task docs` draw the same list.

import { specFileCandidates, specLocation } from '../speclayout.ts'
import { htmlTitle, isHtmlSpec } from '../spechtml.ts'
import type { ResolvedLayout } from '../speclayout.ts'
import type { TaskView } from './fold.ts'

export type DocGroup = 'task' | 'spec' | 'project' | 'delivery'
export type DocSource = 'record' | 'layout' | 'artifact' | 'named'

export interface DocEntry {
  group: DocGroup
  // record, task-file, spec, brief, breakdown, tasks, research, named, branch, pr.
  role: string
  label: string
  // A local path for file and dir, the branch name for copy, the address for url.
  path: string
  kind: 'file' | 'dir' | 'copy' | 'url'
  source: DocSource
  // Task files only: the record has a `task-files` line that finished this name.
  done?: boolean
}

export interface DocRoots {
  // tasks/<task-id>/ in $BAKE_HOME.
  taskDir: string
  // $BAKE_HOME/<project>/specs, where the brief and breakdown always are (main:D46, main:D63).
  specStatus: string
  // The repository root the layout resolves against (repoFor, lib/context.ts), or null when there is none.
  repo: string | null
  // Task file names listed from the tasks folder; only the CLI passes them (D5).
  taskFileNames?: string[]
  // main:D119 (1): the spec file a caller found on disk among specFileCandidates; without it the layout path.
  specFile?: string
}

// The only names core knows (I4).
const BRIEF = 'brief.md'
const BREAKDOWN = 'breakdown.md'

const GROUPS: DocGroup[] = ['task', 'spec', 'project', 'delivery']
// I5: the kept entry of a merge takes the earliest source in this order.
const RANK: Record<DocSource, number> = { record: 0, artifact: 1, layout: 2, named: 3 }

// I5: `.` and repeated or trailing `/` removed, so two spellings of one path compare equal.
function normalize(p: string): string {
  const out = p.split('/').filter((x, i) => x !== '.' && (x !== '' || i === 0)).join('/')
  return out || (p.startsWith('/') ? '/' : out)
}

function baseName(p: string): string {
  return p.split('/').filter(Boolean).pop() ?? p
}

// F9: a name from the record or a listing must stay inside the tasks folder.
function plainName(n: unknown): n is string {
  return typeof n === 'string' && n !== '' && n !== '.' && n !== '..' && !n.includes('/') && !n.includes('\\')
}

// The `{n}` of a `{n}-{slug}.md` name; a name without one sorts last.
function leadingNumber(n: string): number {
  const m = /^(\d+)/.exec(n)
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER
}

export function workflowDocs(view: TaskView, layout: ResolvedLayout, roots: DocRoots): DocEntry[] {
  const list: DocEntry[] = []
  const path = (group: DocGroup, role: string, label: string, p: string, kind: 'file' | 'dir', source: DocSource, done?: boolean) =>
    list.push({ group, role, label, path: normalize(p), kind, source, ...(done === undefined ? {} : { done }) })

  // (1) The record and the layout. The layout already holds its defaults, so it is passed as `layout` again.
  const loc = view.specId
    ? specLocation(
        { layout: { spec: layout.spec, ...(layout.tasks ? { tasks: layout.tasks } : {}), ...(layout.research ? { research: layout.research } : {}) } },
        view.specId,
        { repo: roots.repo, homeSpecs: roots.specStatus },
      )
    : null
  // `artifact` lines hold repo-relative paths (main:D68); without a repository root they are left out (F5).
  const inRepo = (p: string | null): string | null => (!p ? null : p.startsWith('/') ? normalize(p) : roots.repo ? normalize(`${roots.repo}/${p}`) : null)
  const specPath = inRepo(view.specPath)
  const tasksDir = inRepo(view.tasksDir)
  const candidates = loc ? specFileCandidates(loc.spec) : []
  const layoutSpec = loc ? normalize(roots.specFile && candidates.includes(roots.specFile) ? roots.specFile : loc.spec) : null
  const layoutTasks = loc?.tasks ? normalize(loc.tasks) : null

  path('task', 'record', 'Task record', roots.taskDir, 'dir', 'record')

  // (3) Task files: finished names from the record, and the CLI's listing (D5), under the tasks folder.
  const filesDir = layoutTasks ?? tasksDir
  if (filesDir) {
    const done = (view.taskFiles?.done ?? []).filter(plainName)
    const names = [...(roots.taskFileNames ?? []).filter(plainName)]
    for (const n of done) if (!names.includes(n)) names.push(n)
    // Task files are numbered `{n}-…`: 10 comes after 9, not after 1.
    names.sort((a, b) => leadingNumber(a) - leadingNumber(b) || (a < b ? -1 : a > b ? 1 : 0))
    for (const n of names) path('task', 'task-file', n, `${filesDir}/${n}`, 'file', 'record', done.includes(n))
  }

  // (2) Artifact lines sit next to the layout entry of the same role; a different path gets its file name (F4).
  const artifactLabel = (role: string, p: string, other: string | null) => (other && other !== p ? `${role} · ${baseName(p)}` : role)
  if (layoutSpec) path('spec', 'spec', 'Spec', layoutSpec, 'file', 'layout')
  if (specPath) path('spec', 'spec', artifactLabel('Spec', specPath, layoutSpec), specPath, 'file', 'artifact')
  if (view.specId) {
    path('spec', 'brief', 'Brief', `${roots.specStatus}/${view.specId}/${BRIEF}`, 'file', 'record')
    path('spec', 'breakdown', 'Breakdown', `${roots.specStatus}/${view.specId}/${BREAKDOWN}`, 'file', 'record')
  }
  if (layoutTasks) path('spec', 'tasks', 'Tasks', layoutTasks, 'dir', 'layout')
  if (tasksDir) path('spec', 'tasks', artifactLabel('Tasks', tasksDir, layoutTasks), tasksDir, 'dir', 'artifact')
  if (loc?.research) path('spec', 'research', 'Research', loc.research, 'dir', 'layout')

  // (4) layout.named, with or without a spec; it is relative to the repository (F12). The kind comes from the role,
  // so a named entry is a file.
  if (roots.repo && layout.named) {
    const repo = normalize(roots.repo)
    for (const [alias, rel] of Object.entries(layout.named)) {
      if (typeof rel !== 'string' || !rel) continue
      path('project', 'named', alias, `${repo}/${rel}`, 'file', 'named')
    }
  }

  if (view.branch) list.push({ group: 'delivery', role: 'branch', label: `Branch ${view.branch}`, path: view.branch, kind: 'copy', source: 'record' })
  if (view.pr) list.push({ group: 'delivery', role: 'pr', label: 'Pull request', path: view.pr, kind: 'url', source: 'record' })

  // I5: one entry per local path, at its first place, with the earliest source.
  const out: DocEntry[] = []
  const at = new Map<string, number>()
  for (const e of list) {
    if (e.kind !== 'file' && e.kind !== 'dir') {
      out.push(e)
      continue
    }
    const i = at.get(e.path)
    if (i === undefined) {
      at.set(e.path, out.length)
      out.push(e)
    } else if (RANK[e.source] < RANK[out[i].source]) out[i] = { ...out[i], source: e.source }
  }
  return GROUPS.flatMap((g) => out.filter((e) => e.group === g))
}

// D54: the spec title is the first `# ` line of spec.md, before the first `## ` line and outside code fences.
export function specTitle(text: string): string | null {
  // main:D119: an HTML spec's title is its <h1>.
  if (isHtmlSpec(text)) return htmlTitle(text)
  let fenced = false
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) {
      fenced = !fenced
      continue
    }
    if (fenced) continue
    if (line.startsWith('## ')) return null
    if (line.startsWith('# ')) return line.slice(2).trim().replace(/\s+/g, ' ') || null
  }
  return null
}
