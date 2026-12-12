// `bake task new|bind|unbind|end|list|files|docs` (D45). The first output line `task: <id>` (or `task: none`) is the
// contract lib/stage.ts postInput reads. Commands do not know the session id, so they never write `bound` or
// `unbound`: the hook reads this output and writes those lines (D20).

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { BAKE_ROOT, bakeHome, homeWritable, launchLock, projectDirs, taskDir, wakeFile } from '../home.ts'
import { resolveProject, resolveProjectByKey, rememberProject } from '../project.ts'
import type { Project } from '../project.ts'
import { addTask, appendEvent, archivedRecords, isQueued, newTaskId, readRequest, readStatus, runLockFile, taskIds, taskRecord, writeStatus } from '../tasks.ts'
import type { TaskRequest } from '../tasks.ts'
import { appendJsonl, ensureDir, listDirs, readJson, writeJsonAtomic } from '../fsx.ts'
import { acquire, isLocked, FLOCK, readFirstLine, withLock } from '../lock.ts'
import { answeredIds, closeStatusItems, createItem, listItems, readAnswer, readItem, itemsForTask } from '../inbox.ts'
import type { InboxItem } from '../inbox.ts'
import { IDLE_FINISHED, IDLE_KEEP, shouldAskPr } from '../../record/status.ts'
import type { TaskStatus } from '../../record/status.ts'
import { taskListRow } from '../../record/fold.ts'
import type { TaskRecord } from '../../record/record.ts'
import { exitedLine, noteLine, retryLine, startedLine } from '../../record/lines.ts'
import { git, prState } from '../git.ts'
import { envFacts } from '../probe.ts'
import { repoSlug } from '../../github.ts'
import { createWorktree, disposeWorktree, taskBranch } from '../worktree.ts'
import type { Worktree } from '../worktree.ts'
import { effectiveAllowed } from '../../headless.ts'
import { gitOps } from '../trusted.ts'
import { evidenceParent } from '../reviews.ts'
import { layoutRoots } from '../../speclayout.ts'
import { pruneDue, pruneFiles, trimTickLog, writePruneRecord } from '../prune.ts'
import { prLookup } from '../prlookup.ts'
import { projectFor } from '../projectfor.ts'
import { plistPath } from './launchd.ts'
import { specFileTest } from './delivery.ts'
import { usageError, type Command } from './types.ts'
import { isOpen, needsCleanup, titleOf } from '../../record/fold.ts'
import type { TaskView } from '../../record/fold.ts'
import { stageFact } from '../../record/progress.ts'
import { createdLine, endedLine, prLine, pushedLine, specLine, taskFilesLine } from '../../record/lines.ts'
import { specLocation } from '../../speclayout.ts'
import { loadSpecTitle } from '../../io.ts'
import { nodeReader } from '../reader.ts'
import { maskSecrets } from '../../mask.ts'
import { workflowDocs } from '../../record/docs.ts'
import { GROUP_TITLE, shortPath } from '../../view/files.ts'
import type { DocEntry, DocGroup } from '../../record/docs.ts'
import { isSpecId } from '../../spec.ts'
import { layoutOf, presentSpecFile, specFiles, specPaths, specRepo } from '../specs.ts'
import { importTaskSpecToVg } from '../intent.ts'
import { CliError, err, flag, has, out } from '../cli.ts'
import type { Args } from '../cli.ts'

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
export async function requireOpenTask(project: string, id: string, cmd: string): Promise<TaskView> {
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
  const v = await requireOpenTask(p.key, a._[1] ?? '', 'bake task bind')
  out(`task: ${v.id}`)
  // Second line only: the first line stays the binding lib/stage.ts reads (D46).
  if (v.specId) out(`spec: ${v.specId}`)
  return 0
}

async function end(a: Args): Promise<number> {
  const [id, reason] = [a._[1] ?? '', a._[2] ?? '']
  if (reason !== 'pr' && reason !== 'abandoned') throw new CliError('bake task end <task-id> pr|abandoned [--branch b] [--pr url]')
  const p = resolveProject(process.cwd())
  await requireOpenTask(p.key, id, 'bake task end')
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
  const v = await requireOpenTask(p.key, a._[1] ?? '', 'bake task files')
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
  await importTaskSpecToVg(sp, specId)
  return 0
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
  const repo = specRepo(p, v.repo)
  // main:D119 (1): the spec file on disk, `.html` first.
  const loc = v.specId ? specLocation(p.adapter, v.specId, { repo, homeSpecs: p.dirs.specs }) : null
  const specFile = loc ? presentSpecFile(loc.spec) : undefined
  const roots = { taskDir: taskDir(p.key, id), specStatus: p.dirs.specs, repo, ...(specFile ? { specFile } : {}) }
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
      rows.push(GROUP_TITLE[group])
    }
    const local = e.kind === 'file' || e.kind === 'dir'
    const shown = local ? shortPath(e.path, os.homedir()) : e.path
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
  throw usageError(taskCommand)
}

// ---------- the queue: add, tick, run-task, retry, tasks (D7, D20, D28, §8.1) ----------

export const GLOBAL_CONCURRENT = (): number => Number(process.env.BAKE_CONCURRENT ?? 2)
// Core limits; an adapter can only lower them (D28). BAKE_DAILY_TASKS raises the machine-wide default.
const DEFAULT_TASK_MINUTES = 90
const DEFAULT_DAILY = Number(process.env.BAKE_DAILY_TASKS ?? 10)

// ---------- add ----------

export function add(a: Args): number {
  const p = projectFor(a, { repo: true })
  const title = a._.join(' ').trim() || flag(a, 'title')
  if (!title) throw usageError(addCommand)
  const source = (flag(a, 'source') ?? 'cli') as TaskRequest['source']
  const req = addTask(p.key, { title, prompt: flag(a, 'prompt') ?? title, source, ref: flag(a, 'ref') })
  out(`queued ${p.key}/${req.id} (${req.branch})`)
  return 0
}

// ---------- tick ----------

async function startedToday(project: string, now: number): Promise<number> {
  const day = new Date(now).toISOString().slice(0, 10)
  let n = 0
  for (const r of await archivedRecords(project, [day.slice(0, 7)])) n += r.runsOn(day)
  for (const id of taskIds(project)) n += (await taskRecord(project, id)).runsOn(day)
  return n
}

// D28 token cap: tokens of today's runs (claude -p reports them in its JSON result).
async function tokensToday(project: string, now: number): Promise<number> {
  const day = new Date(now).toISOString().slice(0, 10)
  let n = 0
  for (const id of taskIds(project)) n += (await taskRecord(project, id)).tokensOn(day)
  return n
}

// D28: running tasks (run.lock held) plus fresh `launching` ones, across every project.
export async function countActive(now: number): Promise<number> {
  let n = 0
  const home = bakeHome()
  for (const project of listDirs(home)) {
    const tasksDir = projectDirs(project, home).tasks
    for (const id of listDirs(tasksDir)) {
      const lock = path.join(tasksDir, id, 'run.lock')
      const st = readJson<{ status: string; launched_at?: number }>(path.join(tasksDir, id, 'status.json'))
      if (fs.existsSync(lock) && isLocked(lock)) n++
      else if (st?.status === 'launching' && now - (st.launched_at ?? 0) < 2 * 60_000) {
        // A launch that already produced `started` is counted by its lock, not by the stale status.
        if (!(await taskRecord(project, id)).startedSince(st.launched_at ?? 0)) n++
      }
    }
  }
  return n
}

function spawnRunner(p: Project, id: string, opts: { answer?: string; reason: 'new' | 'answer' | 'dead' }, launchedAt: number): void {
  const dir = taskDir(p.key, id)
  ensureDir(dir)
  const log = fs.openSync(path.join(dir, 'runner.log'), 'a')
  const args = [path.join(BAKE_ROOT, 'bin', 'bake.ts'), 'run-task', '--project', p.key, id, '--reason', opts.reason, '--launched-at', String(launchedAt)]
  if (opts.answer) args.push('--answer', opts.answer)
  const child = spawn(process.execPath, args, { detached: true, stdio: ['ignore', log, log], env: process.env })
  child.unref()
  fs.closeSync(log)
}

let lastHold = ''

// Returns true when it launched. Holds the machine-wide launch.lock while it counts and launches (D28).
// When a limit holds the task back, `lastHold` says which.
async function launch(p: Project, id: string, opts: { answer?: string; reason: 'new' | 'answer' | 'dead'; attempts?: number }, now: number): Promise<boolean> {
  lastHold = ''
  const r = await withLock(launchLock(), 30, async () => {
    const limit = Math.min(GLOBAL_CONCURRENT(), p.adapter.limits?.concurrent ?? GLOBAL_CONCURRENT())
    if ((await countActive(now)) >= limit) {
      lastHold = `concurrent limit ${limit}`
      return false
    }
    const daily = Math.min(p.adapter.limits?.daily_tasks ?? DEFAULT_DAILY, DEFAULT_DAILY)
    if (opts.reason === 'new' && (await startedToday(p.key, now)) >= daily) {
      lastHold = `daily limit ${daily}`
      return false
    }
    const tokenCap = p.adapter.limits?.daily_tokens
    if (tokenCap && (await tokensToday(p.key, now)) >= tokenCap) {
      lastHold = `daily token limit ${tokenCap}`
      return false
    }
    writeStatus(p.key, id, { status: 'launching', launched_at: now, launch_attempts: opts.attempts ?? 1, reason: opts.reason, answer_id: opts.answer })
    spawnRunner(p, id, opts, now)
    return true
  })
  if (r === null) lastHold = 'launch.lock busy'
  return r === true
}

// The task's real branch: worktree.json (an adapter template may rename it), else the request's, else the
// record's (foldRecord: the last `pushed` line or the `ended` line's branch, O3; an interactive task has no
// request, D45).
export async function branchOf(p: Project, id: string, req: TaskRequest | null, rec?: TaskRecord): Promise<string | null> {
  const wt = readJson<{ branch: string }>(path.join(taskDir(p.key, id), 'worktree.json'))?.branch ?? req?.branch
  if (wt) return wt
  return (rec ?? (await taskRecord(p.key, id))).view.branch
}

export async function prOf(p: Project, id: string, req: TaskRequest | null, rec: TaskRecord, now = Date.now()): Promise<'open' | 'merged' | 'closed' | 'none' | 'error'> {
  // An auto task (D57) whose branch git could not read still has its PR address (foldRecord's, O3).
  const ref = (await branchOf(p, id, req, rec)) ?? rec.view.pr
  if (!ref || !p.mainWorktree) return 'none'
  if (!shouldAskPr(rec.view, rec.hasPrOrSuccess, now)) return 'none'
  return prState(p.mainWorktree, ref, repoSlug(p.remote)).state
}

async function blockOnce(p: Project, taskId: string, kind: InboxItem['kind'], suffix: string, title: string, body: string): Promise<void> {
  createItem(p.key, { id: `${kind}-${taskId}-${suffix}`, kind, task_id: taskId, title, body, branch: await branchOf(p, taskId, readRequest(p.key, taskId)), created_by: 'tick' })
}

// D106: the chosen label of this task's answered idle questions.
function idleChoices(project: string, id: string, answers: Set<string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const itemId of answers) {
    if (!itemId.startsWith(`idle-${id}-`)) continue
    const a = readAnswer(project, itemId)
    const chosen = a?.choices ? Object.values(a.choices)[0] : a?.text
    if (typeof chosen === 'string') out[itemId] = chosen
  }
  return out
}

function hasBlockingItem(p: Project, taskId: string): boolean {
  const answered = answeredIds(p.key)
  return listItems(p.key).some((i) => i.task_id === taskId && i.blocking && !answered.has(i.id))
}

function archiveTask(p: Project, id: string, req: TaskRequest | null): void {
  const wt = readJson<{ path: string; branch: string }>(path.join(taskDir(p.key, id), 'worktree.json'))
  if (wt?.path && p.mainWorktree) {
    if (!disposeWorktree(p.adapter, p.mainWorktree, wt.path, wt.branch ?? req?.branch ?? '')) {
      appendEvent(p.key, id, noteLine(Date.now(), `worktree ${wt.path} was not removed (dirty or locked)`))
    }
  }
  const month = new Date().toISOString().slice(0, 7)
  const dest = path.join(p.dirs.archive, month, id)
  ensureDir(dest)
  const src = taskDir(p.key, id)
  if (fs.existsSync(src)) fs.renameSync(src, path.join(dest, 'task'))
  const q = path.join(p.dirs.queue, `${id}.json`)
  if (fs.existsSync(q)) fs.renameSync(q, path.join(dest, 'queue.json'))
  for (const f of itemsForTask(p.key, id)) {
    const sub = path.join(dest, path.basename(path.dirname(f)))
    ensureDir(sub)
    fs.renameSync(f, path.join(sub, path.basename(f)))
  }
}

export interface TickReport {
  task: string
  status: TaskStatus
  action: string
}

async function tickTask(p: Project, id: string, now: number): Promise<TickReport> {
  const req = readRequest(p.key, id)
  const rec = await taskRecord(p.key, id)
  if (rec.brokenLast) await blockOnce(p, id, 'broken-log', String(rec.lineCount), `events.jsonl of ${id} ends in a broken line`, 'The last line of the task log is not JSON. Check the runner and the hooks.')
  const lockFile = runLockFile(p.key, id)
  const lockHeld = fs.existsSync(lockFile) && isLocked(lockFile)
  const pr = await prOf(p, id, req, rec, now)
  // gh could not answer (network, auth): decide nothing about this task now.
  if (pr === 'error') return { task: id, status: readStatus(p.key, id)?.status ?? 'pending', action: 'skipped: gh pr view failed' }
  const answers = answeredIds(p.key)
  const r = rec.status({
    now,
    statusFile: readStatus(p.key, id),
    lockHeld,
    answers,
    taskId: id,
    answerChoices: idleChoices(p.key, id, answers),
    pr,
    queued: isQueued(p.key, id),
    taskMinutes: Math.min(p.adapter.limits?.task_minutes ?? DEFAULT_TASK_MINUTES, DEFAULT_TASK_MINUTES),
  })
  const startedN = String(rec.startedCount)
  const act = r.action
  let status: TaskStatus = r.status
  switch (act.kind) {
    case 'archive':
      writeStatus(p.key, id, { status })
      archiveTask(p, id, req)
      return { task: id, status, action: 'archived' }
    case 'relaunch':
      if (await launch(p, id, { reason: act.reason, answer: act.answer_id, attempts: act.attempts }, now)) return { task: id, status: 'launching', action: `relaunched (attempt ${act.attempts})` }
      return { task: id, status, action: 'waiting for a slot' }
    case 'fail-launch': {
      await blockOnce(p, id, 'failed', `launch-${readStatus(p.key, id)?.launched_at ?? now}`, `${req?.title ?? id}: ${act.reason}`, `The runner for ${id} never started. Check ${path.join(taskDir(p.key, id), 'runner.log')} (for example node or claude missing from PATH under launchd).`)
      const sf = readStatus(p.key, id)
      writeStatus(p.key, id, { status: 'failed', launched_at: sf?.launched_at, launch_attempts: sf?.launch_attempts, reason: sf?.reason, answer_id: sf?.answer_id, launch_failed: true })
      return { task: id, status: 'failed', action: 'launch failed' }
    }
    case 'launch':
      if (await launch(p, id, { reason: 'new' }, now)) return { task: id, status: 'launching', action: 'launched' }
      break
    case 'resume':
      if (await launch(p, id, { reason: 'answer', answer: act.answer_id }, now)) return { task: id, status: 'launching', action: `resumed with ${act.answer_id}` }
      break
    case 'resume-dead':
      if (await launch(p, id, { reason: 'dead' }, now)) return { task: id, status: 'launching', action: 'resumed after death' }
      break
    case 'fail':
      if (!(act.reason.startsWith('exited 0') && hasBlockingItem(p, id))) {
        await blockOnce(p, id, 'failed', startedN, `${req?.title ?? id}: ${act.reason}`, `Task ${id} failed: ${act.reason}. Inspect with: bake open ${id}`)
      }
      break
    case 'over-time':
      await blockOnce(p, id, 'over-time', startedN, `${req?.title ?? id} has run ${act.minutes} minutes`, `Over limits.task_minutes. Inspect with: bake open ${id}`)
      break
    case 'ensure-idle-item':
      if (!readItem(p.key, act.item_id)) {
        const title = req?.title ?? rec.view.title ?? id
        createItem(p.key, { id: act.item_id, kind: 'idle-task', task_id: id, title: `Is ${title} finished?`, body: `No change for three days. Finished archives the task; Keep open leaves it.\nTask: ${id}`, questions: [{ question: `Is ${title} finished?`, options: [IDLE_FINISHED, IDLE_KEEP] }], created_by: 'tick' })
      }
      break
    case 'ensure-interactive-item':
      if (!readItem(p.key, act.item_id)) createItem(p.key, { id: act.item_id, kind: 'interactive', task_id: id, title: `${req?.title ?? id} needs a person`, body: `Continue with: bake open ${id}`, created_by: 'tick' })
      break
    default:
      break
  }
  // Keep the stored fields (launch_failed, reason) when the status itself did not change.
  if (status !== 'launching') {
    if (readStatus(p.key, id)?.status !== status) writeStatus(p.key, id, { status })
  } else status = readStatus(p.key, id)?.status ?? status
  const held = ['launch', 'resume', 'resume-dead'].includes(act.kind) && lastHold ? ` held: ${lastHold}` : ''
  return { task: id, status, action: act.kind + held }
}

function pendingSignature(p: Project): string {
  const names = (d: string) => {
    try {
      return fs.readdirSync(d).sort().join(',')
    } catch {
      return ''
    }
  }
  return names(p.dirs.queue) + '|' + names(p.dirs.answers)
}

export async function tickProject(p: Project, opts: { interactiveOnly?: boolean } = {}): Promise<TickReport[] | null> {
  const held = await acquire(p.dirs.tickLock, 0)
  if (!held) return null
  try {
    const reports: TickReport[] = []
    // One more pass when queue/ or answers/ changed while this tick ran (§8).
    for (let pass = 0; pass < 3; pass++) {
      const before = pendingSignature(p)
      const now = Date.now()
      for (const id of taskIds(p.key)) {
        if (opts.interactiveOnly && (await taskRecord(p.key, id)).view.mode !== 'interactive') continue
        reports.push(await tickTask(p, id, now))
      }
      if (pendingSignature(p) === before) break
    }
    return reports
  } finally {
    held.release()
  }
}

// HEAD of each task branch not yet archived: its verify record is what handoff reads (D25), so it stays.
// null when the repository cannot be read, so no verify record is taken for unused.
export async function liveBranchShas(p: Project): Promise<Set<string> | null> {
  const shas = new Set<string>()
  if (!p.mainWorktree || !git(p.mainWorktree, 'rev-parse', '--git-dir')) return null
  for (const id of taskIds(p.key)) {
    const branch = await branchOf(p, id, readRequest(p.key, id))
    const sha = branch ? git(p.mainWorktree, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`) : null
    if (!sha) continue
    shas.add(sha)
    // spec 2026-11-12 D8: a HEAD that changes only evidence lines uses its parent's records at handoff.
    const parent = evidenceParent(gitOps(p.mainWorktree, null), sha, specFileTest(p))
    if (parent) shas.add(parent)
  }
  return shas
}

// D44: once a day, after the tasks are ticked. A failure is reported and never fails tick. tick.log is
// trimmed last, so nothing this tick prints lands after the trim.
async function autoPrune(p: Project, now: number): Promise<void> {
  try {
    if (!pruneDue(p.dirs, now)) return
    const r = pruneFiles(p.dirs, now, await liveBranchShas(p))
    out(`prune: ${r.state} state file(s), ${r.verify} verify record(s)`)
    const trimmed = trimTickLog(p.dirs.tickLog)
    writePruneRecord(p.dirs, { at: new Date(now).toISOString(), state: r.state, verify: r.verify, tick_log_bytes: trimmed })
  } catch (e) {
    err(`prune: ${e instanceof Error ? e.message : String(e)}`)
  }
}

// D99: after the tasks, close the status items whose PR was merged or closed or that a newer item replaced.
// gh is asked once per branch of an open status item. A failure is reported and never fails tick.
function closeStale(p: Project): void {
  try {
    const closed = closeStatusItems(p.key, { apply: true, pr: prLookup(p) })
    for (const c of closed) out(`closed ${c.item.id} (${c.decision.reason})`)
  } catch (e) {
    err(`close: ${e instanceof Error ? e.message : String(e)}`)
  }
}

export async function tick(a: Args): Promise<number> {
  const p = projectFor(a, { repo: true })
  const reports = await tickProject(p)
  if (reports === null) {
    out(`tick: ${p.key} is already being ticked`)
    return 0
  }
  for (const r of reports) out(`${r.task}: ${r.status} (${r.action})`)
  closeStale(p)
  await autoPrune(p, Date.now())
  await sweepAgentless(p.key)
  return 0
}

// D107: projects with no launchd agent of their own get their interactive tasks and status items looked
// after by any project's tick. Their unattended tasks are never launched from here. Never fails tick.
async function sweepAgentless(self: string): Promise<void> {
  for (const key of listDirs(bakeHome())) {
    if (key === self || key === 'adapters' || fs.existsSync(plistPath(key))) continue
    try {
      const other = resolveProjectByKey(key)
      if (!other || !fs.existsSync(other.dirs.tasks) && !fs.existsSync(other.dirs.inbox)) continue
      const reports = await tickProject(other, { interactiveOnly: true })
      if (reports === null) continue
      for (const r of reports) out(`${key}/${r.task}: ${r.status} (${r.action})`)
      closeStale(other)
    } catch (e) {
      err(`${key}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
}

// ---------- run-task ----------

function taskPrompt(p: Project, req: TaskRequest): string {
  const note = `\n\n(bake unattended task ${req.id} on branch ${taskBranch(p.adapter, req.id, req.branch)}. No one is watching this session and AskUserQuestion is not available. When you need a person, run \`bake ask --question "<question>" --option "<recommended> (Recommended)" --option "<other>"\` and end your turn; the answer arrives as the next message.)`
  if (p.adapter.skill) {
    return `/${p.adapter.skill} ${req.prompt}${note}\n(Unattended runs only take the direct route; if the case is not direct, or the skill would ask the person anything, run bake ask and end your turn.)`
  }
  return `/bake ${req.prompt}${note}`
}

function answerPrompt(project: string, answerId: string): string {
  const item = readItem(project, answerId)
  const ans = readAnswer(project, answerId)
  const choices = ans?.choices ? Object.entries(ans.choices).map(([q, c]) => `- ${q}: ${c}`).join('\n') : ''
  return `Answer to your question (${item?.title ?? answerId}):\n${choices}${ans?.text ? `\n${ans.text}` : ''}\n\nContinue the task from where you stopped.`
}

interface ClaudeResult {
  session_id?: string
  is_error?: boolean
  subtype?: string
  num_turns?: number
  total_cost_usd?: number
  usage?: Record<string, number>
}

export function tokensOf(r: ClaudeResult | null): number {
  if (!r?.usage) return 0
  const u = r.usage
  return (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)
}

function parseResult(stdout: string): ClaudeResult | null {
  const lines = stdout.trim().split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const v = JSON.parse(lines[i]) as ClaudeResult & { type?: string }
      if (v && (v.type === 'result' || v.session_id)) return v
    } catch {
      // not the result line
    }
  }
  return null
}

export async function runTask(a: Args): Promise<number> {
  const p = projectFor(a, { repo: true })
  const id = a._[0]
  if (!id) throw usageError(runTaskCommand)
  const reason = (flag(a, 'reason') ?? 'new') as 'new' | 'answer' | 'dead'
  const answerId = flag(a, 'answer')
  const req = readRequest(p.key, id)
  if (!req) throw new CliError(`no queue request for ${id}`)
  if (!p.mainWorktree) throw new CliError(`project ${p.key} has no known repository`)
  const dir = taskDir(p.key, id)
  ensureDir(dir)
  const fd = fs.openSync(runLockFile(p.key, id), 'a')
  const prev = (await taskRecord(p.key, id)).lastSession
  const sessionId = reason === 'new' || !prev ? randomUUID() : prev
  const prompt = reason === 'answer' && answerId ? answerPrompt(p.key, answerId) : reason === 'dead' ? 'The previous run of this task stopped unexpectedly. Continue the task from where it stopped.' : taskPrompt(p, req)
  // The worktree path is known before it exists (findWorktree after create may differ only for adapter
  // templates, which name the same path every time), so the sandbox settings file is written up front
  // and rewritten once the worktree exists.
  const settingsFile = path.join(dir, 'claude-settings.json')
  const allowed = effectiveAllowed(p.adapter.headless?.allowed_tools)
  const claudeArgs = ['claude', '-p', prompt, '--plugin-dir', BAKE_ROOT, '--permission-mode', 'default', '--settings', settingsFile, '--output-format', 'json']
  if (reason === 'new' || !prev) claudeArgs.push('--session-id', sessionId)
  else claudeArgs.push('--resume', sessionId)
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    BAKE_WORKTREE: readJson<{ path: string }>(path.join(dir, 'worktree.json'))?.path ?? '',
    BAKE_HEADLESS: '1',
    BAKE_TASK_ID: id,
    BAKE_PROJECT: p.key,
    BAKE_HOME: bakeHome(),
    // bake's bin first and no relative entries, so `bake` is always this bake (D41).
    PATH: [path.join(BAKE_ROOT, 'bin'), ...(process.env.PATH ?? '').split(':').filter((d) => d.startsWith('/'))].join(':'),
  }
  const child = spawn('perl', [FLOCK, 'run-fd', '3', '30', '--', ...(process.env.BAKE_CLAUDE_BIN ? [process.env.BAKE_CLAUDE_BIN, ...claudeArgs.slice(1)] : claudeArgs)], {
    cwd: p.mainWorktree,
    env,
    stdio: ['pipe', 'pipe', 'ignore', fd],
  })
  const first = await readFirstLine(child, 40_000)
  // A late runner from an earlier launch: someone already started this launch (§8.1). Leave no event.
  const launchedAt = Number(flag(a, 'launched-at') ?? 0)
  const alreadyStarted = launchedAt > 0 && (await taskRecord(p.key, id)).startedSince(launchedAt)
  if (first !== 'LOCKED' || alreadyStarted) {
    // Another runner holds or already ran the task (§8.1): leave no event.
    child.kill()
    fs.closeSync(fd)
    return 0
  }
  const now = Date.now()
  appendEvent(p.key, id, startedLine(now, sessionId, reason, answerId))
  let cwd: string
  try {
    // The first record stays: on a resume the worktree's own metadata may have been changed from inside
    // the sandbox, so it is not read again (D41).
    const prior = readJson<Worktree>(path.join(dir, 'worktree.json'))
    const wt = prior?.gitDir && fs.existsSync(prior.path) ? prior : createWorktree(p.adapter, p.mainWorktree, id, req.branch)
    cwd = wt.path
    if (wt !== prior) writeJsonAtomic(path.join(dir, 'worktree.json'), wt)
    writeJsonAtomic(settingsFile, sandboxSettings(p, wt, allowed))
  } catch (e) {
    child.stdin?.end()
    child.kill()
    appendEvent(p.key, id, exitedLine(Date.now(), 70))
    appendEvent(p.key, id, noteLine(Date.now(), String((e as Error).message).slice(0, 400)))
    fs.closeSync(fd)
    touchWake()
    return 70
  }
  let stdout = ''
  child.stdout?.on('data', (d: Buffer) => (stdout += d.toString()))
  // The guard needs the worktree: the runner's env was fixed at spawn, so it is handed over in the file
  // the guard reads when BAKE_WORKTREE is empty.
  child.stdin?.write(`GO ${cwd}\n`)
  child.stdin?.end()
  const code: number = await new Promise((resolve) => child.on('exit', (c) => resolve(c ?? 1)))
  const result = parseResult(stdout)
  // Only numbers are kept; the model's output can carry project code (D32).
  appendJsonl(path.join(dir, 'usage.jsonl'), { at: Date.now(), session_id: result?.session_id ?? sessionId, num_turns: result?.num_turns ?? null, is_error: result?.is_error ?? null, subtype: result?.subtype ?? null, cost_usd: result?.total_cost_usd ?? null, usage: result?.usage ?? null })
  appendEvent(p.key, id, exitedLine(Date.now(), code, tokensOf(result)))
  fs.closeSync(fd)
  touchWake()
  return 0
}

// D41: unattended runs are sandboxed. Bash writes only to the worktree and the git data it needs;
// edits are scoped to the worktree by permission rules; no unsandboxed retry; bake ask and bake handoff
// (bake's own code, no project code) run outside the sandbox because they write bake data and push.
export function sandboxSettings(p: Project, wt: Worktree, allowed: string[]): Record<string, unknown> {
  const worktree = wt.path
  const common = wt.commonDir ?? path.join(worktree, '.git')
  const own = wt.gitDir ?? common
  const base = p.adapter.git?.base ?? 'main'
  const others = listDirs(path.join(common, 'worktrees')).map((d) => path.join(common, 'worktrees', d)).filter((d) => d !== own)
  // Bake's private data: corrections, answers, records. The specs folder stays readable (§4.7).
  const privateData = ['corrections', 'answers', 'inbox', 'tasks', 'queue', 'reviews', 'verify', 'retro', 'improve', 'holdout', 'proposals', 'archive', 'state']
  const home = envFacts().HOME ?? ''
  const secretsDirs = ['.ssh', '.aws', '.gnupg', '.config/gh', '.netrc', '.docker', '.kube'].map((d) => path.join(home, d))
  // spec 2026-11-24-arch-restructure D5: the repo root by repoFor (no task record here).
  const specs = layoutRoots(p.adapter, { repo: specRepo(p) ?? p.cwd, homeSpecs: p.dirs.specs })
  // Edits are allowed in the worktree and the layout's spec folders only; anything else is not in the list, and a
  // -p session has no one to approve it.
  const scoped = allowed.flatMap((t) => (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(t) ? [`${t}(/${worktree}/**)`, ...specs.map((s) => `${t}(/${s}/**)`)] : [t]))
  return {
    permissions: {
      allow: scoped,
      deny: [...secretsDirs.map((d) => `Read(/${d}/**)`), ...privateData.map((d) => `Read(/${bakeHome()}/*/${d}/**)`)],
    },
    sandbox: {
      enabled: true,
      failIfUnavailable: true,
      allowUnsandboxedCommands: false,
      autoAllowBashIfSandboxed: false,
      // No command leaves the sandbox: bake ask and bake handoff are run by headless.guard, outside it.
      excludedCommands: [],
      filesystem: {
        allowWrite: [own, path.join(common, 'objects'), path.join(common, 'refs', 'heads'), path.join(common, 'logs')],
        // Git metadata bake's own (unsandboxed) git calls depend on, other tasks' worktrees, the main
        // checkout's HEAD and index, the base branch ref, and the pointers that say where this worktree's
        // git data is (D41; bake reads those from its own record anyway).
        denyWrite: [
          ...['config', 'hooks', 'info', 'packed-refs', 'HEAD', 'index', 'refs/remotes', 'refs/replace', `refs/heads/${base}`].map((x) => path.join(common, x)),
          ...['commondir', 'gitdir', 'config.worktree'].map((x) => path.join(own, x)),
          path.join(worktree, '.git'),
          ...others,
        ],
        denyRead: [...secretsDirs, ...privateData.map((d) => path.join(bakeHome(), '*', d))],
      },
      network: { allowedDomains: p.adapter.headless?.allowed_domains ?? [] },
    },
  }
}

export function touchWake(): void {
  const f = wakeFile()
  ensureDir(path.dirname(f))
  fs.writeFileSync(f, String(Date.now()))
}

// ---------- retry (the person) ----------

// Clears a failed launch so the next tick starts the task again. The events stay.
export function retry(a: Args): number {
  const p = projectFor(a, { repo: true })
  const id = a._[0]
  if (!id || !readRequest(p.key, id)) throw usageError(retryCommand)
  writeStatus(p.key, id, { status: 'pending' })
  appendEvent(p.key, id, retryLine(Date.now()))
  touchWake()
  out(`${id}: will start again on the next tick`)
  return 0
}

// ---------- tasks ----------

export async function tasks(a: Args): Promise<number> {
  const projects = flag(a, 'project') ? [flag(a, 'project')!] : listDirs(bakeHome())
  const rows: string[] = []
  for (const project of projects) {
    // O4: the spec title needs the project's adapter and repo, looked up once and only for a task with a spec. A
    // project that cannot be resolved shows the spec id.
    let ctx: Project | null | undefined
    for (const id of taskIds(project)) {
      const v = (await taskRecord(project, id)).view
      if (v.specId && ctx === undefined) ctx = resolveProjectByKey(project)
      const row = taskListRow(id, v, readStatus(project, id), readRequest(project, id), ctx && v.specId ? await specTitleOf(ctx, v) : null)
      if (row.listed) rows.push(`${project}/${id}  ${row.status}  ${row.title}`)
    }
  }
  out(rows.length ? rows.join('\n') : 'no tasks')
  return 0
}

export const taskCommand: Command = {
  name: 'task',
  usage: [
    '  bake task new <title> | bind <task-id> | unbind   task record of this /bake session (prints task: <id>)',
    '  bake task end <task-id> pr|abandoned [--branch b] [--pr url] | list',
    '  bake task files <task-id> [--done <file>] [--spec <spec-id>] | docs <task-id> [--json]   task files (an approved spec in the repository goes to vg intent import - again), workflow documents',
  ].join('\n'),
  booleans: ['json'],
  run: task,
}
export const addCommand: Command = { name: 'add', usage: '  bake add <title> [--prompt text] [--source chat|jira|note|monitor]   queue a task', booleans: [], run: add }
export const tickCommand: Command = { name: 'tick', usage: '  bake tick [--project p]       supervise one project', booleans: [], run: tick, spends: { what: 'starts an unattended claude run of a task; limits.* bound it', ask: false } }
export const runTaskCommand: Command = { name: 'run-task', usage: '  bake run-task --project p <task-id> [--reason new|answer|dead] [--answer <item-id>]   run one task', booleans: [], run: runTask, spends: { what: 'starts an unattended claude run of a task; limits.* bound it', ask: false } }
export const retryCommand: Command = { name: 'retry', usage: '  bake retry <task>             start a failed task again', booleans: [], run: retry, spends: { what: 'starts an unattended claude run of a task; limits.* bound it', ask: false } }
export const tasksCommand: Command = { name: 'tasks', usage: '  bake tasks', booleans: [], run: tasks }

export const commands: Command[] = [taskCommand, addCommand, tickCommand, runTaskCommand, retryCommand, tasksCommand]
