// `bake task new|bind|unbind|end|list|files` (D45). The first output line `task: <id>` (or `task: none`) is the
// contract lib/stage.ts postInput reads. Commands do not know the session id, so they never write `bound` or
// `unbound`: the hook reads this output and writes those lines (D20).

import fs from 'node:fs'
import path from 'node:path'
import { bakeHome, homeWritable, taskDir } from '../home.ts'
import { resolveProject, rememberProject } from '../project.ts'
import type { Project } from '../project.ts'
import { appendEvent, newTaskId, readEvents, readRequest, taskIds } from '../tasks.ts'
import { ensureDir } from '../fsx.ts'
import { foldRecord, isOpen, needsCleanup } from '../../taskrecord.ts'
import type { TaskView } from '../../taskrecord.ts'
import { maskSecrets } from '../../mask.ts'
import { isSpecId } from '../../spec.ts'
import { CliError, flag, has, out } from '../cli.ts'
import type { Args } from '../cli.ts'

const USAGE = 'bake task new <title> | bind <task-id> | unbind | end <task-id> pr|abandoned [--branch b] [--pr url] | list | files <task-id> [--spec <spec-id>] [--done <file>]'
const FILES_USAGE = 'bake task files <task-id> [--spec <spec-id>] [--done <file>]'

// The same characters lib/stage.ts accepts in `task: <id>`; no path separators.
const TASK_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

// The task's folder must exist in this project. Returns its folded record.
export function existingTask(project: string, id: string, cmd: string): TaskView {
  if (!TASK_ID.test(id) || id.includes('..')) throw new CliError(`${cmd}: not a task id "${id}"`)
  if (!fs.existsSync(taskDir(project, id))) throw new CliError(`${cmd}: no task ${id} in project ${project}`)
  return foldRecord(id, readEvents(project, id).events)
}

// An open task to write to: exists and has no `ended` line.
export function openTask(project: string, id: string, cmd: string): TaskView {
  const v = existingTask(project, id, cmd)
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
    appendEvent(p.key, id, { type: 'created', at: Date.now(), mode: 'interactive', title, project: p.key })
    rememberProject(p)
    out(`task: ${id}`)
    return 0
  }
  throw new CliError('bake task new: could not make a new task folder')
}

function bind(a: Args): number {
  const p = resolveProject(process.cwd())
  const v = openTask(p.key, a._[1] ?? '', 'bake task bind')
  out(`task: ${v.id}`)
  // Second line only: the first line stays the binding lib/stage.ts reads (D46).
  if (v.specId) out(`spec: ${v.specId}`)
  return 0
}

function end(a: Args): number {
  const [id, reason] = [a._[1] ?? '', a._[2] ?? '']
  if (reason !== 'pr' && reason !== 'abandoned') throw new CliError('bake task end <task-id> pr|abandoned [--branch b] [--pr url]')
  const p = resolveProject(process.cwd())
  openTask(p.key, id, 'bake task end')
  const branch = flag(a, 'branch')
  const pr = flag(a, 'pr')
  // `pushed` and `pr` are the lines tick's merge check reads for unattended tasks too.
  if (branch) appendEvent(p.key, id, { type: 'pushed', at: Date.now(), branch })
  if (pr) appendEvent(p.key, id, { type: 'pr', at: Date.now(), url: pr })
  appendEvent(p.key, id, { type: 'ended', at: Date.now(), reason, ...(branch ? { branch } : {}), ...(pr ? { pr } : {}) })
  out(`task: ${id} ended ${reason}`)
  return 0
}

const time = (ms: number) => (ms > 0 ? new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z') : '-')

// Open tasks of this project: id, stage, holding session (first 8 chars), last line time, title. Indented
// lines follow: the linked project artifact paths (D68), then the cleanup hint for a left-behind task (D71).
function list(): number {
  const p = resolveProject(process.cwd())
  const now = Date.now()
  const rows: string[] = []
  for (const id of taskIds(p.key)) {
    if (!fs.existsSync(path.join(p.dirs.tasks, id))) continue
    const v = foldRecord(id, readEvents(p.key, id).events)
    if (!isOpen(v)) continue
    const stage = v.state?.stage ? v.state.stage + (v.state.uncertain ? '?' : '') : '-'
    const title = v.title ?? readRequest(p.key, id)?.title ?? ''
    rows.push(`${id}  ${stage}  ${v.holder ? v.holder.slice(0, 8) : '-'}  ${time(v.updatedAt)}  ${title}`)
    const paths = [v.specPath ? `spec: ${v.specPath}` : '', v.tasksDir ? `tasks: ${v.tasksDir}` : ''].filter(Boolean)
    if (paths.length) rows.push(`  ${paths.join('  ')}`)
    if (needsCleanup(v, now)) rows.push(`  정리 필요: bake task end ${id} abandoned`)
  }
  out(rows.length ? rows.join('\n') : 'no open tasks')
  return 0
}

// The same rule as `bake paths` `specs` (f0.ts specsRoot): the calling worktree with specs_dir, else $BAKE_HOME.
function specsRoot(p: Project): string {
  return p.adapter.specs_dir ? path.resolve(p.repoRoot ?? p.cwd, p.adapter.specs_dir) : p.dirs.specs
}

// Task files are `tasks/<n>-<slug>.md` in a spec folder (§4.4.2); nothing else counts.
const TASK_FILE = /^\d+-.+\.md$/

// `bake task files <task-id> [--spec <spec-id>] [--done <file>]` (D75): counts the task files in the calling
// worktree's spec folder and appends one `task-files` line. Every check runs before the first write.
function files(a: Args): number {
  const p = resolveProject(process.cwd())
  const v = openTask(p.key, a._[1] ?? '', 'bake task files')
  if (has(a, 'spec') && !flag(a, 'spec')) throw new CliError(FILES_USAGE)
  if (has(a, 'done') && !flag(a, 'done')) throw new CliError(FILES_USAGE)
  const given = flag(a, 'spec')
  if (v.specId && given && given !== v.specId) throw new CliError(`bake task files: task ${v.id} has spec ${v.specId}, not ${given}`)
  const specId = v.specId ?? given
  if (!specId) throw new CliError(`bake task files: no spec for task ${v.id}`)
  if (!isSpecId(specId)) throw new CliError(`bake task files: not a spec id "${specId}"`)
  const specDir = path.join(specsRoot(p), specId)
  if (!fs.existsSync(specDir)) throw new CliError(`bake task files: no spec folder ${specDir}`)
  const dir = path.join(specDir, 'tasks')
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    throw new CliError(`bake task files: no tasks folder ${dir}`)
  }
  const names = entries.filter((e) => e.isFile() && TASK_FILE.test(e.name)).map((e) => e.name)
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
  if (!v.specId) appendEvent(p.key, v.id, { type: 'spec', at: Date.now(), spec_id: specId })
  appendEvent(p.key, v.id, { type: 'task-files', at: Date.now(), total, ...(done !== undefined ? { done } : {}) })
  count(known.length + (done !== undefined && !known.includes(done) ? 1 : 0))
  return 0
}

export function task(a: Args): number {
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
  }
  throw new CliError(USAGE)
}
