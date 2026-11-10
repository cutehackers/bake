// `bake task new|bind|unbind|end|list` (D45). The first output line `task: <id>` (or `task: none`) is the
// contract lib/stage.ts postInput reads. Commands do not know the session id, so they never write `bound` or
// `unbound`: the hook reads this output and writes those lines (D20).

import fs from 'node:fs'
import path from 'node:path'
import { bakeHome, homeWritable, taskDir } from '../home.ts'
import { resolveProject, rememberProject } from '../project.ts'
import { appendEvent, newTaskId, readEvents, readRequest, taskIds } from '../tasks.ts'
import { ensureDir } from '../fsx.ts'
import { foldRecord, isOpen, needsCleanup } from '../../taskrecord.ts'
import type { TaskView } from '../../taskrecord.ts'
import { maskSecrets } from '../../mask.ts'
import { CliError, flag, out } from '../cli.ts'
import type { Args } from '../cli.ts'

const USAGE = 'bake task new <title> | bind <task-id> | unbind | end <task-id> pr|abandoned [--branch b] [--pr url] | list'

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
  }
  throw new CliError(USAGE)
}
