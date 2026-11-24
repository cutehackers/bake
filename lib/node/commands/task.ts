// `bake task new|bind|unbind|end|list|files|docs` (D45). The first output line `task: <id>` (or `task: none`) is the
// contract lib/stage.ts postInput reads. Commands do not know the session id, so they never write `bound` or
// `unbound`: the hook reads this output and writes those lines (D20).

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { bakeHome, homeWritable, taskDir } from '../home.ts'
import { resolveProject, rememberProject } from '../project.ts'
import type { Project } from '../project.ts'
import { appendEvent, newTaskId, readRequest, taskIds, taskRecord } from '../tasks.ts'
import { ensureDir } from '../fsx.ts'
import { isOpen, needsCleanup, titleOf } from '../../record/fold.ts'
import type { TaskView } from '../../record/fold.ts'
import { stageFact } from '../../record/progress.ts'
import { createdLine, endedLine, prLine, pushedLine, specLine, taskFilesLine } from '../../record/lines.ts'
import { specLocation } from '../../speclayout.ts'
import { loadSpecTitle } from '../../io.ts'
import { nodeReader } from '../reader.ts'
import { maskSecrets } from '../../mask.ts'
import { workflowDocs } from '../../record/docs.ts'
import type { DocEntry, DocGroup } from '../../record/docs.ts'
import { isSpecId } from '../../spec.ts'
import { layoutOf, specFiles, specPaths, specRepo } from '../specs.ts'
import { CliError, flag, has, out } from '../cli.ts'
import type { Args } from '../cli.ts'

const USAGE = 'bake task new <title> | bind <task-id> | unbind | end <task-id> pr|abandoned [--branch b] [--pr url] | list | files <task-id> [--spec <spec-id>] [--done <file>] | docs <task-id> [--json]'
const FILES_USAGE = 'bake task files <task-id> [--spec <spec-id>] [--done <file>]'

// The same characters lib/stage.ts accepts in `task: <id>`; no path separators.
const TASK_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

// The task's folder must exist in this project. Returns its folded record.
export async function existingTask(project: string, id: string, cmd: string): Promise<TaskView> {
  if (!TASK_ID.test(id) || id.includes('..')) throw new CliError(`${cmd}: not a task id "${id}"`)
  if (!fs.existsSync(taskDir(project, id))) throw new CliError(`${cmd}: no task ${id} in project ${project}`)
  return (await taskRecord(project, id)).view
}

// An open task to write to: exists and has no `ended` line.
export async function openTask(project: string, id: string, cmd: string): Promise<TaskView> {
  const v = await existingTask(project, id, cmd)
  if (!isOpen(v)) throw new CliError(`${cmd}: task ${id} already ended (${v.ended?.reason})`)
  return v
}

function newTask(a: Args): number {
  const raw = a._.slice(1).join(' ').trim()
  if (!raw) throw new CliError('bake task new <title>')
  if (!homeWritable()) throw new CliError(`bake task new: ${bakeHome()} is not writable; no task was made`)
  const p = resolveProject(process.cwd())
  const title = maskSecrets(raw).text
  const parent = p.dirs.tasks
  ensureDir(parent)
  for (let n = 0; n < 5; n++) {
    const id = newTaskId(title)
    try {
      fs.mkdirSync(path.join(parent, id))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') continue
      throw e
    }
    appendEvent(p.key, id, createdLine(Date.now(), title, p.key))
    rememberProject(p)
    out(`task: ${id}`)
    return 0
  }
  throw new CliError('bake task new: could not make a new task folder')
}

async function bind(a: Args): Promise<number> {
  const p = resolveProject(process.cwd())
  const v = await openTask(p.key, a._[1] ?? '', 'bake task bind')
  out(`task: ${v.id}`)
  // Second line only: the first line stays the binding lib/stage.ts reads (D46).
  if (v.specId) out(`spec: ${v.specId}`)
  return 0
}

async function end(a: Args): Promise<number> {
  const [id, reason] = [a._[1] ?? '', a._[2] ?? '']
  if (reason !== 'pr' && reason !== 'abandoned') throw new CliError('bake task end <task-id> pr|abandoned [--branch b] [--pr url]')
  const p = resolveProject(process.cwd())
  await openTask(p.key, id, 'bake task end')
  const branch = flag(a, 'branch')
  const pr = flag(a, 'pr')
  // `pushed` and `pr` are the lines tick's merge check reads for unattended tasks too.
  if (branch) appendEvent(p.key, id, pushedLine(Date.now(), branch))
  if (pr) appendEvent(p.key, id, prLine(Date.now(), pr))
  appendEvent(p.key, id, endedLine(Date.now(), reason, branch, pr))
  out(`task: ${id} ended ${reason}`)
  return 0
}

// spec 2026-11-24-arch-restructure D8 (O4): the title of the task's spec file, where the adapter layout puts it under
// the repo root repoFor picks from the recorded repo (as the pane reads it); null when there is no spec or no title.
export async function specTitleOf(p: Project, v: TaskView): Promise<string | null> {
  if (!v.specId) return null
  const file = specLocation(p.adapter, v.specId, { repo: specRepo(p, v.repo), homeSpecs: p.dirs.specs })?.spec
  return file ? loadSpecTitle(nodeReader, file) : null
}

const time = (ms: number) => (ms > 0 ? new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z') : '-')

// Open tasks of this project: id, stage, holding session (first 8 chars), last line time, title. Indented
// lines follow: the linked project artifact paths (D68), then the cleanup hint for a left-behind task (D71).
async function list(): Promise<number> {
  const p = resolveProject(process.cwd())
  const now = Date.now()
  const rows: string[] = []
  for (const id of taskIds(p.key)) {
    if (!fs.existsSync(path.join(p.dirs.tasks, id))) continue
    const v = (await taskRecord(p.key, id)).view
    if (!isOpen(v)) continue
    const s = stageFact(v.state)
    const stage = s.stage ? s.stage + (s.uncertain ? '?' : '') : '-'
    const title = titleOf({ id, specTitle: await specTitleOf(p, v), specId: v.specId, recordTitle: v.title, requestTitle: readRequest(p.key, id)?.title })
    rows.push(`${id}  ${stage}  ${v.holder ? v.holder.slice(0, 8) : '-'}  ${time(v.updatedAt)}  ${title}`)
    const paths = [v.specPath ? `spec: ${v.specPath}` : '', v.tasksDir ? `tasks: ${v.tasksDir}` : ''].filter(Boolean)
    if (paths.length) rows.push(`  ${paths.join('  ')}`)
    if (needsCleanup(v, now)) rows.push(`  정리 필요: bake task end ${id} abandoned`)
  }
  out(rows.length ? rows.join('\n') : 'no open tasks')
  return 0
}

// `bake task files <task-id> [--spec <spec-id>] [--done <file>]` (D75): counts the task files the layout's
// `layout.tasks` finds for the spec in the calling worktree (default `tasks/<n>-<slug>.md` in the spec folder,
// spec 2026-11-12 D9) and appends one `task-files` line. Every check runs before the first write.
async function files(a: Args): Promise<number> {
  const p = resolveProject(process.cwd())
  const v = await openTask(p.key, a._[1] ?? '', 'bake task files')
  if (has(a, 'spec') && !flag(a, 'spec')) throw new CliError(FILES_USAGE)
  if (has(a, 'done') && !flag(a, 'done')) throw new CliError(FILES_USAGE)
  const given = flag(a, 'spec')
  if (v.specId && given && given !== v.specId) throw new CliError(`bake task files: task ${v.id} has spec ${v.specId}, not ${given}`)
  const specId = v.specId ?? given
  if (!specId) throw new CliError(`bake task files: no spec for task ${v.id}`)
  if (!isSpecId(specId)) throw new CliError(`bake task files: not a spec id "${specId}"`)
  // spec 2026-11-24-arch-restructure D5, F9 (repoFor): the recorded worktree when it can be stat'ed, else the
  // calling toplevel, else the main checkout. The record is not rewritten (pane-workflow-docs F1).
  const repo = specRepo(p, v.repo)
  const sp = { ...p, repoRoot: repo }
  const [entry] = specFiles(sp, specId)
  if (!entry) throw new CliError(`bake task files: no spec ${specId} at ${specPaths(sp, specId).spec}`)
  const dir = specPaths(sp, specId).tasksDir
  if (!dir) throw new CliError('bake task files: the adapter layout has no tasks template')
  if (!fs.existsSync(dir)) throw new CliError(`bake task files: no tasks folder ${dir}`)
  const names = entry.tasks.map((t) => path.basename(t.path))
  const total = names.length
  const done = flag(a, 'done')
  if (done !== undefined && (/[/\\]/.test(done) || !names.includes(done))) throw new CliError(`bake task files: no task file ${done} in ${dir}`)
  const known = v.taskFiles?.done ?? []
  const count = (n: number) => out(`task-files: ${Math.min(n, total)} of ${total}`)
  if (done !== undefined && known.includes(done) && v.taskFiles?.total === total) {
    count(known.length)
    return 0
  }
  if (!homeWritable()) throw new CliError(`bake task files: ${bakeHome()} is not writable; nothing was written`)
  if (!v.specId) appendEvent(p.key, v.id, specLine(Date.now(), specId, repo))
  appendEvent(p.key, v.id, taskFilesLine(Date.now(), total, done))
  count(known.length + (done !== undefined && !known.includes(done) ? 1 : 0))
  return 0
}

const GROUP_LABEL: Record<DocGroup, string> = { task: 'Task', spec: 'Spec', project: 'Project', delivery: 'Delivery' }

// A path under HOME printed with `~` (spec 2026-11-24-pane-workflow-docs D10).
function tildePath(p: string): string {
  const home = os.homedir()
  if (!home) return p
  if (p === home) return '~'
  return p.startsWith(home + path.sep) ? '~' + p.slice(home.length) : p
}

// File names in the tasks folder; the CLI may list it, the pane may not (D5).
function listTaskFiles(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isFile())
      .map((d) => d.name)
      .sort()
  } catch {
    return []
  }
}

// `bake task docs <task-id> [--json]` (spec 2026-11-24-pane-workflow-docs D10, F10, A11): the task's documents
// from workflowDocs, the same list the pane draws, plus every file in the tasks folder. Reads only.
async function docs(a: Args): Promise<number> {
  const id = a._[1] ?? ''
  if (!id) throw new CliError('bake task docs <task-id> [--json]')
  const p = resolveProject(process.cwd())
  if (!TASK_ID.test(id) || id.includes('..') || !fs.existsSync(taskDir(p.key, id))) throw new CliError(`bake task docs: no task ${id}`)
  const v = (await taskRecord(p.key, id)).view
  // D5: the same root rule as `bake task files` (repoFor).
  const roots = { taskDir: taskDir(p.key, id), specStatus: p.dirs.specs, repo: specRepo(p, v.repo) }
  const layout = layoutOf(p)
  // The tasks folder is the first `tasks` entry workflowDocs gives (I1: no second path rule here).
  const tasksDir = workflowDocs(v, layout, roots).find((e) => e.role === 'tasks')?.path
  const list: DocEntry[] = workflowDocs(v, layout, { ...roots, taskFileNames: tasksDir ? listTaskFiles(tasksDir) : [] })
  if (has(a, 'json')) {
    out(JSON.stringify(list, null, 2))
    return 0
  }
  const rows: string[] = []
  let group: DocGroup | null = null
  for (const e of list) {
    if (e.group !== group) {
      group = e.group
      rows.push(GROUP_LABEL[group])
    }
    const local = e.kind === 'file' || e.kind === 'dir'
    const shown = local ? tildePath(e.path) : e.path
    rows.push(`  ${e.label}  ${shown}${local && !fs.existsSync(e.path) ? '  (missing)' : ''}`)
  }
  out(rows.join('\n'))
  return 0
}

export async function task(a: Args): Promise<number> {
  switch (a._[0]) {
    case 'new':
      return newTask(a)
    case 'bind':
      return bind(a)
    case 'unbind':
      out('task: none')
      return 0
    case 'end':
      return end(a)
    case 'list':
      return list()
    case 'files':
      return files(a)
    case 'docs':
      return docs(a)
  }
  throw new CliError(USAGE)
}
