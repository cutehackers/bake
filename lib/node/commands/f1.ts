// F1 commands: the queue and inbox (D20), the supervisor tick and the task runner (D7, §8.1), answers and
// hand-over (D26), limits (D28), verification (D25), the push gate and the handoff (D19).

import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { BAKE_ROOT, bakeHome, launchLock, projectDirs, taskDir, wakeFile } from '../home.ts'
import { resolveProject, resolveProjectByKey, rememberProject } from '../project.ts'
import type { Project } from '../project.ts'
import { appendJsonl, ensureDir, listDirs, readJson, writeJsonAtomic } from '../fsx.ts'
import { addTask, appendEvent, isQueued, readEvents, readRequest, readStatus, runLockFile, taskIds, writeStatus, lastSession } from '../tasks.ts'
import type { TaskRequest } from '../tasks.ts'
import { acquire, isLocked, FLOCK, readFirstLine, withLock } from '../lock.ts'
import type { PrLookup } from '../inbox.ts'
import { answeredIds, closeItem, closeStatusItems, createItem, listItems, openItems, readAnswer, readItem, writeAnswer, itemsForTask } from '../inbox.ts'
import { isProposalKind } from '../../inboxclose.ts'
import { itemPlan } from '../../inboxplan.ts'
import type { InboxItem } from '../inbox.ts'
import { IDLE_FINISHED, IDLE_KEEP, computeStatus } from '../../status.ts'
import { loadState, loadTaskRecord } from '../../io.ts'
import { nodeReader } from '../reader.ts'
import { foldRecord, taskListRow } from '../../taskrecord.ts'
import { plistPath } from './launchd.ts'
import { gateRecords } from '../../gates.ts'
import type { StageId } from '../../types.ts'
import type { TaskEvent, TaskStatus } from '../../status.ts'
import { branchGone, defaultBranch, gh, git, headSha, isClean, prState, run } from '../git.ts'
import { envFacts, remoteUrl, topLevel } from '../probe.ts'
import { unattendedKey } from '../../context.ts'
import { repoSlug } from '../../github.ts'
import { createWorktree, disposeWorktree, findWorktree, taskBranch } from '../worktree.ts'
import type { Worktree } from '../worktree.ts'
import { effectiveAllowed, allowedToolsArg, protectedBranches } from '../../headless.ts'
import { parseDiff, scan, formatFindings } from '../../pushgate.ts'
import { findSecrets, sanitize } from '../../mask.ts'
import { isInside, realish } from '../paths.ts'
import { gitOps, readTrusted, trustedEnv } from '../trusted.ts'
import { evidenceParent, readReview } from '../reviews.ts'
import { layoutOf, specRepo } from '../specs.ts'
import { layoutRoots, matchLayout } from '../../speclayout.ts'
import { isSpecId } from '../../spec.ts'
import { notify } from '../notify.ts'
import { lastTarget, notifierNext } from '../notifier.ts'
import { pruneDue, pruneFiles, trimTickLog, writePruneRecord } from '../prune.ts'
import { CliError, err, flag, has, out } from '../cli.ts'
import type { Args } from '../cli.ts'

export const GLOBAL_CONCURRENT = (): number => Number(process.env.BAKE_CONCURRENT ?? 2)
// Core limits; an adapter can only lower them (D28). BAKE_DAILY_TASKS raises the machine-wide default.
const DEFAULT_TASK_MINUTES = 90
const DEFAULT_DAILY = Number(process.env.BAKE_DAILY_TASKS ?? 10)

function projectFor(a: Args): Project {
  // An unattended run works on its own project only.
  // spec 2026-11-24-arch-restructure I2: BAKE_PROJECT is read by the probe.
  const key = process.env.BAKE_HEADLESS === '1' ? unattendedKey(envFacts()) : flag(a, 'project')
  if (key) {
    const p = resolveProjectByKey(key)
    if (!p) throw new CliError(`unknown project ${key}: run bake once inside its repository`)
    return p
  }
  const p = resolveProject(process.cwd())
  if (!p.mainWorktree) throw new CliError('not inside a git repository; pass --project')
  rememberProject(p)
  return p
}

// ---------- add ----------

export function add(a: Args): number {
  const p = projectFor(a)
  const title = a._.join(' ').trim() || flag(a, 'title')
  if (!title) throw new CliError('bake add <title> [--prompt text] [--source chat|jira|note|monitor]')
  const source = (flag(a, 'source') ?? 'cli') as TaskRequest['source']
  const req = addTask(p.key, { title, prompt: flag(a, 'prompt') ?? title, source, ref: flag(a, 'ref') })
  out(`queued ${p.key}/${req.id} (${req.branch})`)
  return 0
}

// ---------- tick ----------

async function startedToday(project: string, now: number): Promise<number> {
  const day = new Date(now).toISOString().slice(0, 10)
  let n = 0
  const month = day.slice(0, 7)
  const archived: TaskEvent[][] = []
  for (const id of listDirs(path.join(projectDirs(project).archive, month))) archived.push(await readJsonlEvents(path.join(projectDirs(project).archive, month, id, 'task', 'events.jsonl')))
  for (const evs of archived) for (const e of evs) if (e.type === 'started' && e.reason !== 'answer' && e.reason !== 'dead' && new Date(e.at).toISOString().slice(0, 10) === day) n++
  for (const id of taskIds(project)) {
    for (const e of (await readEvents(project, id)).events) {
      if (e.type === 'started' && e.reason !== 'answer' && e.reason !== 'dead' && new Date(e.at).toISOString().slice(0, 10) === day) n++
    }
  }
  return n
}

async function readJsonlEvents(file: string): Promise<TaskEvent[]> {
  return (await loadTaskRecord(nodeReader, file))?.events ?? []
}

// D28 token cap: tokens of today's runs (claude -p reports them in its JSON result).
async function tokensToday(project: string, now: number): Promise<number> {
  const day = new Date(now).toISOString().slice(0, 10)
  let n = 0
  for (const id of taskIds(project)) {
    for (const e of (await readEvents(project, id)).events) {
      if (e.type === 'exited' && new Date(e.at).toISOString().slice(0, 10) === day) n += e.tokens ?? 0
    }
  }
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
        const started = (await readEvents(project, id)).events.some((e) => e.type === 'started' && e.at >= (st.launched_at ?? 0))
        if (!started) n++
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
// last `pushed` line (an interactive task has neither, D45).
export async function branchOf(p: Project, id: string, req: TaskRequest | null, events?: TaskEvent[]): Promise<string | null> {
  const wt = readJson<{ branch: string }>(path.join(taskDir(p.key, id), 'worktree.json'))?.branch ?? req?.branch
  if (wt) return wt
  const evs = events ?? (await readEvents(p.key, id)).events
  const pushed = evs.findLast((e) => e.type === 'pushed')
  return pushed?.type === 'pushed' ? pushed.branch : null
}

async function prOf(p: Project, id: string, req: TaskRequest | null, events: TaskEvent[]): Promise<'open' | 'merged' | 'closed' | 'none' | 'error'> {
  // An auto task (D57) whose branch git could not read still has its PR address.
  const lastPr = events.findLast((e) => e.type === 'pr')
  const ref = (await branchOf(p, id, req, events)) ?? (lastPr?.type === 'pr' ? lastPr.url : null)
  if (!ref || !p.mainWorktree) return 'none'
  const touched = events.some((e) => e.type === 'pushed' || e.type === 'pr' || (e.type === 'exited' && e.code === 0))
  if (!touched) return 'none'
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
      appendEvent(p.key, id, { type: 'note', at: Date.now(), text: `worktree ${wt.path} was not removed (dirty or locked)` })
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
  const { events, brokenLast } = await readEvents(p.key, id)
  if (brokenLast) await blockOnce(p, id, 'broken-log', String(events.length), `events.jsonl of ${id} ends in a broken line`, 'The last line of the task log is not JSON. Check the runner and the hooks.')
  const lockFile = runLockFile(p.key, id)
  const lockHeld = fs.existsSync(lockFile) && isLocked(lockFile)
  const pr = await prOf(p, id, req, events)
  // gh could not answer (network, auth): decide nothing about this task now.
  if (pr === 'error') return { task: id, status: readStatus(p.key, id)?.status ?? 'pending', action: 'skipped: gh pr view failed' }
  const answers = answeredIds(p.key)
  const r = computeStatus({
    now,
    statusFile: readStatus(p.key, id),
    events,
    lockHeld,
    answers,
    taskId: id,
    answerChoices: idleChoices(p.key, id, answers),
    pr,
    queued: isQueued(p.key, id),
    taskMinutes: Math.min(p.adapter.limits?.task_minutes ?? DEFAULT_TASK_MINUTES, DEFAULT_TASK_MINUTES),
  })
  const startedN = String(events.filter((e) => e.type === 'started').length)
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
        const title = req?.title ?? foldRecord(id, events).title ?? id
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
        if (opts.interactiveOnly && foldRecord(id, (await readEvents(p.key, id)).events).mode !== 'interactive') continue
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
// D102: with no checkout, gh is asked by the remote's owner/name; with neither, nothing is asked.
function prLookup(p: Project | null): PrLookup | null {
  if (!p) return null
  const repo = repoSlug(p.remote)
  const dir = p.mainWorktree ?? null
  if (!dir && !repo) return null
  return { state: (ref) => prState(dir ?? process.cwd(), ref, repo).state, gone: (b) => branchGone(dir, repo, b) }
}

function closeStale(p: Project): void {
  try {
    const closed = closeStatusItems(p.key, { apply: true, pr: prLookup(p) })
    for (const c of closed) out(`closed ${c.item.id} (${c.decision.reason})`)
  } catch (e) {
    err(`close: ${e instanceof Error ? e.message : String(e)}`)
  }
}

export async function tick(a: Args): Promise<number> {
  const p = projectFor(a)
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
  const p = projectFor(a)
  const id = a._[0]
  if (!id) throw new CliError('bake run-task --project <key> <task-id> [--reason new|answer|dead] [--answer <item-id>]')
  const reason = (flag(a, 'reason') ?? 'new') as 'new' | 'answer' | 'dead'
  const answerId = flag(a, 'answer')
  const req = readRequest(p.key, id)
  if (!req) throw new CliError(`no queue request for ${id}`)
  if (!p.mainWorktree) throw new CliError(`project ${p.key} has no known repository`)
  const dir = taskDir(p.key, id)
  ensureDir(dir)
  const fd = fs.openSync(runLockFile(p.key, id), 'a')
  const prev = lastSession((await readEvents(p.key, id)).events)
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
  const alreadyStarted = launchedAt > 0 && (await readEvents(p.key, id)).events.some((e) => e.type === 'started' && e.at >= launchedAt)
  if (first !== 'LOCKED' || alreadyStarted) {
    // Another runner holds or already ran the task (§8.1): leave no event.
    child.kill()
    fs.closeSync(fd)
    return 0
  }
  const now = Date.now()
  appendEvent(p.key, id, { type: 'started', at: now, session_id: sessionId, answer_id: answerId, reason })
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
    appendEvent(p.key, id, { type: 'exited', at: Date.now(), code: 70 })
    appendEvent(p.key, id, { type: 'note', at: Date.now(), text: String((e as Error).message).slice(0, 400) })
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
  appendEvent(p.key, id, { type: 'exited', at: Date.now(), code, tokens: tokensOf(result) })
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
  const p = projectFor(a)
  const id = a._[0]
  if (!id || !readRequest(p.key, id)) throw new CliError('bake retry <task-id>')
  writeStatus(p.key, id, { status: 'pending' })
  appendEvent(p.key, id, { type: 'retry', at: Date.now() })
  touchWake()
  out(`${id}: will start again on the next tick`)
  return 0
}

// ---------- ask (unattended gate, D26) ----------

// AskUserQuestion is not available in `claude -p`, so an unattended run asks through this command.
// /bake: a gate item and `asked` (answered with bake answer, then the same session resumes).
// A project skill: an interactive item and `needs_interactive` (continued with bake open).
// headless.guard denies every later tool call in the session.
export async function ask(a: Args): Promise<number> {
  const taskId = process.env.BAKE_TASK_ID
  const project = unattendedKey(envFacts())
  if (process.env.BAKE_HEADLESS !== '1' || !taskId || !project) throw new CliError('bake ask is for unattended runs; in a session with a person, use AskUserQuestion')
  const p = resolveProjectByKey(project) ?? resolveProject(process.cwd())
  const questionText = (a.multi.question ?? [flag(a, 'question') ?? a._.join(' ')]).filter(Boolean)
  if (!questionText.length) throw new CliError('bake ask --question "<question>" --option "<label> (Recommended)" --option "<label>"')
  const options = a.multi.option ?? []
  const questions = questionText.map((q, i) => ({ question: q, header: flag(a, 'header'), options: i === 0 ? options : [] }))
  const now = Date.now()
  const session = lastSession((await readEvents(p.key, taskId)).events)
  const stage = session ? ((await loadState<{ stage: string | null }>(nodeReader, path.join(p.dirs.state, `${session}.json`)))?.stage ?? null) : null
  if (!p.adapter.skill) {
    const item = createItem(p.key, { kind: 'gate', task_id: taskId, title: questions[0].question, body: questions.map((q) => `${q.question}\n  - ${q.options.join('\n  - ')}`).join('\n\n'), questions, gate: { stage, session_id: session }, created_by: 'bake ask' })
    appendEvent(p.key, taskId, { type: 'asked', at: now, item_id: item?.id ?? `gate-${now}` })
  } else {
    const item = createItem(p.key, { kind: 'interactive', task_id: taskId, title: `${p.adapter.skill} asked: ${questions[0].question}`, body: `Continue with: bake open ${taskId}`, questions, created_by: 'bake ask' })
    appendEvent(p.key, taskId, { type: 'needs_interactive', at: now, item_id: item?.id ?? `interactive-${now}`, tool: 'bake ask' })
  }
  out('Question sent to the person. Stop now and end your turn; the answer arrives as the next message in this session.')
  return 0
}

// ---------- answer / open / inbox / tasks ----------

function findItem(a: Args, id: string): { project: string; item: InboxItem } {
  const key = flag(a, 'project')
  const projects = key ? [key] : listDirs(bakeHome())
  for (const project of projects) {
    const item = readItem(project, id)
    if (item) return { project, item }
  }
  throw new CliError(`no inbox item ${id}`)
}

export function answer(a: Args): number {
  const id = a._[0]
  if (!id) throw new CliError('bake answer <item-id> [--choice "question=label"]... [--text "..."]')
  const { project, item } = findItem(a, id)
  const choices: Record<string, string> = {}
  for (const c of a.multi.choice ?? []) {
    const eq = c.indexOf('=')
    if (eq > 0) choices[c.slice(0, eq)] = c.slice(eq + 1)
    else if (item.questions?.length === 1) choices[item.questions[0].question] = c
  }
  // A bare option number answers a single-question gate.
  const pick = flag(a, 'option')
  if (pick && item.questions?.length === 1) {
    const opt = item.questions[0].options[Number(pick) - 1]
    if (!opt) throw new CliError(`option ${pick} does not exist`)
    choices[item.questions[0].question] = opt
  }
  const text = flag(a, 'text') ?? a._.slice(1).join(' ')
  if (item.kind === 'gate' && !Object.keys(choices).length && !text) throw new CliError('a gate needs --option, --choice, or --text')
  const answeredAt = new Date()
  if (!writeAnswer(project, { item_id: id, answered_at: answeredAt.toISOString(), text, choices: Object.keys(choices).length ? choices : undefined, closed_by: 'person' })) {
    throw new CliError(`${id} already has an answer`)
  }
  // Unattended gates feed the same gate records as interactive ones (D29).
  if (item.kind === 'gate' && item.questions?.length) {
    const recs = gateRecords(
      { questions: item.questions.map((q) => ({ question: q.question, header: q.header, options: q.options.map((label) => ({ label })) })), answers: choices },
      { at: answeredAt.getTime(), project, session_id: item.gate?.session_id ?? '', stage: (item.gate?.stage ?? null) as StageId | null, waited_ms: answeredAt.getTime() - Date.parse(item.created_at) },
    )
    for (const r of recs) appendJsonl(projectDirs(project).gates, r)
  }
  out(`answered ${project}/${id}`)
  return 0
}

export async function openTask(a: Args): Promise<number> {
  const id = a._[0]
  if (!id) throw new CliError('bake open <task-id>')
  const p = projectFor(a)
  const { events } = await readEvents(p.key, id)
  // An interactive task's session is the one holding it (its last `bound`), an unattended one's the last `started`.
  const session = lastSession(events) ?? foldRecord(id, events).holder
  const branch = await branchOf(p, id, readRequest(p.key, id))
  const wt = readJson<{ path: string }>(path.join(taskDir(p.key, id), 'worktree.json'))?.path ?? (branch ? findWorktree(p.mainWorktree ?? '.', branch) : null)
  appendEvent(p.key, id, { type: 'opened', at: Date.now() })
  // D108: opening the task is the answer to its interactive items.
  for (const it of openItems(p.key)) if (it.task_id === id && it.kind === 'interactive') closeItem(p.key, it.id, 'person', 'opened', 'opened')
  if (has(a, 'no-launch')) {
    out(`opened ${id}: session ${session ?? 'none'} in ${wt ?? p.mainWorktree}`)
    return 0
  }
  const args = ['--plugin-dir', BAKE_ROOT, ...(session ? ['--resume', session] : [])]
  // D108: from a pane button there is no terminal, so the session opens in a new Terminal window.
  if (has(a, 'terminal')) {
    const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`
    const cmd = `cd ${q(wt ?? p.mainWorktree ?? process.cwd())} && claude ${args.map(q).join(' ')}`
    const as = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    const r = run(process.env.BAKE_OSASCRIPT || 'osascript', ['-e', `tell application "Terminal" to do script "${as(cmd)}"`, '-e', 'tell application "Terminal" to activate'], { timeoutMs: 30_000 })
    if (r.code !== 0) throw new CliError(`could not open Terminal: ${r.stderr.trim().split('\n')[0]}`)
    out(`opened ${id} in Terminal${session ? `: session ${session.slice(0, 8)}` : ''}`)
    return 0
  }
  const r = spawnSyncInherit('claude', args, wt ?? p.mainWorktree ?? process.cwd())
  return r
}

// D113: what bake's notifier applet calls. `next` hands over one queued notification; `click` goes to the last one.
export async function notifierCmd(a: Args): Promise<number> {
  const sub = a._[0]
  if (sub === 'next') {
    out(notifierNext())
    return 0
  }
  if (sub === 'click') {
    const t = lastTarget()
    if (t?.task_id) {
      try {
        return await openTask({ _: [t.task_id], flags: { terminal: true, project: t.project }, multi: {} })
      } catch (e) {
        err(`notifier: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    const r = run(process.env.BAKE_OPEN || 'open', ['-a', 'Claude'], { timeoutMs: 15_000 })
    return r.code === 0 ? 0 : 1
  }
  throw new CliError('bake notifier next|click (used by the notifier applet)')
}

function spawnSyncInherit(cmd: string, args: string[], cwd: string): number {
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', env: { ...process.env, BAKE_HEADLESS: '' } })
  return r.status ?? 1
}

// D108: how one item is answered, as JSON, for /bake-retro.
function inboxPlan(a: Args): number {
  const id = a._[1]
  if (!id) throw new CliError('bake inbox plan <item-id> [--project p]')
  const { project, item } = findItem(a, id)
  out(JSON.stringify(itemPlan({ ...item, project }), null, 2))
  return 0
}

// D101: show the open status items D99 would close, and close them with --apply (closed_by tick).
function inboxPrune(a: Args, projects: string[]): number {
  const apply = has(a, 'apply')
  const rows: string[] = []
  for (const project of projects) {
    for (const c of closeStatusItems(project, { apply, pr: prLookup(resolveProjectByKey(project)) })) {
      rows.push(`${apply ? 'closed' : 'would close'} ${project}/${c.item.id}  ${c.decision.reason}  ${c.item.kind}: ${c.item.title}`)
    }
  }
  out(rows.length ? rows.join('\n') : 'inbox prune: nothing to close')
  if (rows.length && !apply) out('Run again with --apply to close them.')
  return 0
}

export function inbox(a: Args): number {
  const projects = flag(a, 'project') ? [flag(a, 'project')!] : listDirs(bakeHome())
  if (a._[0] === 'prune') return inboxPrune(a, projects)
  if (a._[0] === 'plan') return inboxPlan(a)
  if (a._[0]) throw new CliError('bake inbox [--long] [--all] [--proposals] | prune [--apply] | plan <item-id>')
  const rows: string[] = []
  for (const project of projects) {
    // D100: --proposals lists only the improvement proposals /bake-retro walks through.
    const items = (has(a, 'all') ? listItems(project) : openItems(project)).filter((i) => !has(a, 'proposals') || isProposalKind(i.kind))
    items.sort((x, y) => Number(y.blocking) - Number(x.blocking) || x.created_at.localeCompare(y.created_at))
    for (const i of items) {
      rows.push(`${i.blocking ? '!' : '·'} ${project}/${i.id}  ${i.kind}: ${i.title}`)
      if (has(a, 'long')) {
        if (i.body) rows.push('    ' + i.body.replace(/\n/g, '\n    '))
        i.questions?.forEach((q) => rows.push(`    ? ${q.question}\n${q.options.map((o, n) => `      ${n + 1}. ${o}`).join('\n')}`))
      }
    }
  }
  out(rows.length ? rows.join('\n') : 'inbox: empty')
  return 0
}

export async function tasks(a: Args): Promise<number> {
  const projects = flag(a, 'project') ? [flag(a, 'project')!] : listDirs(bakeHome())
  const rows: string[] = []
  for (const project of projects) {
    for (const id of taskIds(project)) {
      const row = taskListRow(id, foldRecord(id, (await readEvents(project, id)).events), readStatus(project, id), readRequest(project, id))
      if (row.listed) rows.push(`${project}/${id}  ${row.status}  ${row.title}`)
    }
  }
  out(rows.length ? rows.join('\n') : 'no tasks')
  return 0
}

// ---------- verify (D25) ----------

const GENERIC_TEST_COUNT = [
  /\+(\d+)(?: ~\d+)?(?: -\d+)?: All tests passed/, // flutter / dart
  /# pass (\d+)/, // node --test
  /ℹ pass (\d+)/, // node --test spec reporter
  /Tests:\s+(?:\d+ \w+, )*(\d+) passed/, // jest
  /(\d+) passed/, // pytest, vitest
  /test result: ok\. (\d+) passed/, // cargo
  /Executed (\d+) tests?, with 0 failures/, // xcodebuild
  /OK \((\d+) tests?\)/, // junit, unittest
]

export function countTests(output: string, pattern?: string): number {
  const res = pattern ? [new RegExp(pattern, 'g')] : GENERIC_TEST_COUNT.map((r) => new RegExp(r.source, 'g'))
  let best = 0
  for (const re of res) {
    let total = 0
    for (const m of output.matchAll(re)) total += Number(m[1] ?? 0)
    best = Math.max(best, total)
    if (pattern) break
  }
  return best
}

export interface VerifyRecord {
  sha: string | null
  at: string
  command: string
  code: number
  tests: number
  approved: boolean
  dirty: boolean
}

export function verifyFile(p: Project, sha: string): string {
  return path.join(p.dirs.verify, `${sha}.json`)
}

export function verify(a: Args): number {
  const p = projectFor(a)
  // Always the repository's top level, so a nested folder with easy tests is not what gets verified.
  const cwd = topLevel(process.cwd()) ?? process.cwd()
  const command = flag(a, 'command') ?? p.adapter.verify?.command
  if (!command) throw new CliError('no verify.command in the adapter; pass --command or set one with bake adapter infer')
  const r = run('/bin/sh', ['-c', command], { cwd, timeoutMs: 60 * 60_000 })
  const output = r.stdout + '\n' + r.stderr
  const tests = countTests(output, p.adapter.verify?.test_count)
  const sha = headSha(cwd)
  const rec: VerifyRecord = { sha, at: new Date().toISOString(), command, code: r.code, tests, approved: Boolean(p.adapter.verify?.approved), dirty: !isClean(cwd) }
  // In an unattended (sandboxed) run the verify.record hook writes the record from this command's
  // output, outside the sandbox (D41); nothing the sandbox can write is trusted as a record.
  if (sha && process.env.BAKE_HEADLESS !== '1') {
    try {
      writeJsonAtomic(verifyFile(p, sha), rec)
      if (process.env.BAKE_TASK_ID) appendEvent(p.key, process.env.BAKE_TASK_ID, { type: 'verify', at: Date.now(), code: r.code, tests })
    } catch {
      // sandboxed: handoff copies the record
    }
  }
  // The log stays in the worktree's git dir, not in $BAKE_HOME (D32).
  const gitDir = git(cwd, 'rev-parse', '--absolute-git-dir')
  if (gitDir) {
    try {
      fs.writeFileSync(path.join(gitDir, 'bake-verify.log'), output)
    } catch {
      // no log
    }
  }
  out(`verify: exit ${r.code}, ${tests} test(s) ran at ${sha ?? 'none'} ${rec.dirty ? 'dirty' : 'clean'}${rec.approved ? '' : ' (verify.approved is false)'}`)
  return r.code === 0 ? 0 : 1
}

// ---------- push gate (D19 (2)) ----------

export function pushGateFindings(p: Project, cwd: string, base: string) {
  const range = `${base}..HEAD`
  const log = run('git', ['log', '-p', '--text', '--no-textconv', '--no-ext-diff', '--format=', '--no-color', range], { cwd })
  if (log.code !== 0) throw new CliError(`push gate: git log ${range} failed: ${log.stderr.trim()}`)
  return scan(parseDiff(log.stdout), p.adapter.git?.sensitive_paths ?? [])
}

function baseRef(p: Project, cwd: string, a?: Args): string {
  const explicit = a ? flag(a, 'base') : undefined
  if (explicit) return explicit
  const b = p.adapter.git?.base ?? defaultBranch(cwd) ?? 'main'
  return git(cwd, 'rev-parse', '--verify', '--quiet', `origin/${b}`) ? `origin/${b}` : b
}

export function pushGate(a: Args): number {
  const p = projectFor(a)
  const f = pushGateFindings(p, process.cwd(), baseRef(p, process.cwd(), a))
  if (!f.length) {
    out('push gate: no findings')
    return 0
  }
  out(formatFindings(f))
  return 1
}

// ---------- handoff (D19, D25) ----------

// Repository-relative paths the layout finds as spec files (spec 2026-11-12 D8, D9). A $BAKE_HOME layout
// (absolute template) has none in the repository.
function specFileTest(p: Project): (rel: string) => boolean {
  const l = layoutOf(p)
  if (path.isAbsolute(l.spec)) return () => false
  return (rel) => {
    const id = matchLayout(l.spec, rel)?.id
    return Boolean(id) && isSpecId(id!)
  }
}


export function handoff(a: Args): number {
  const p = projectFor(a)
  const cwd = process.cwd()
  const taskId = process.env.BAKE_TASK_ID ?? null
  // D99: the branch the stop is about, once it is known.
  let stopBranch: string | null = null
  const block = (kind: InboxItem['kind'], title: string, body: string): number => {
    if (taskId) {
      createItem(p.key, { kind, task_id: taskId, title, body, branch: stopBranch, created_by: 'handoff' })
      appendEvent(p.key, taskId, { type: 'blocked', at: Date.now(), item_id: kind, reason: title })
    } else {
      // D98: a command does not know its session. stage.detect reads this line and writes the item only
      // when the session holds an open task; otherwise the stop stays in this output.
      out(`handoff item: ${JSON.stringify({ kind, title: sanitize(title).text, body: sanitize(body).text, branch: stopBranch })}`)
    }
    out(`handoff stopped: ${title}`)
    return 2
  }
  // D104: every stop names the branch it is about, the early ones included.
  stopBranch = git(cwd, 'branch', '--show-current') || null
  // D10: bake's own changes are never pushed by a run.
  if (p.mainWorktree && realish(p.mainWorktree) === realish(BAKE_ROOT)) return block('failed', 'refusing to hand off the bake repository itself', 'Changes to bake are committed by the person (D10).')
  // In a task, git paths and the base commit come from the record made outside the sandbox (D41).
  const trusted = taskId ? readTrusted(p.key, taskId) : null
  if (taskId && !trusted) return block('failed', 'no trusted worktree record for this task', 'The worktree record is missing; continue by hand.')
  const G = gitOps(cwd, trusted)
  const env = trusted ? trustedEnv(trusted) : process.env
  const branch = trusted ? trusted.branch : G.out('branch', '--show-current')
  stopBranch = branch || null
  if (trusted && G.out('branch', '--show-current') !== trusted.branch) return block('failed', `HEAD is not on the task branch ${trusted.branch}`, 'Switch back to the task branch.')
  const base = p.adapter.git?.base ?? defaultBranch(cwd) ?? 'main'
  // (1) never the default or a protected branch.
  const isProtected = (b: string) => protectedBranches({ ...p.adapter.git, base }).some((pat) => new RegExp('^' + pat.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$').test(b))
  if (!branch || isProtected(branch)) return block('failed', `refusing to hand off from ${branch ?? 'a detached HEAD'}`, 'bake commits, pushes and opens PRs only from feature branches (D19).')
  if (G.out('status', '--porcelain') !== '') return block('failed', 'working tree is not clean', 'Commit everything before the handoff.')
  const sha = G.out('rev-parse', 'HEAD')
  if (!sha) return block('failed', 'no HEAD commit', 'Commit first.')
  // (5) D25: weak verification means commit only. The record is written outside the sandbox (verify.record).
  const verified = (r: VerifyRecord | null) => Boolean(p.adapter.verify?.approved && r && p.adapter.verify.command && r.command === p.adapter.verify.command && !r.dirty && r.code === 0 && r.tests >= 1)
  // spec 2026-11-12 D8: a commit that only fills evidence lines in spec files may use its parent's records when the
  // parent has a passing verify and a Ready review. Each record kind falls back only when HEAD has none of its own:
  // a record on HEAD (a failing verify, a Changes-required review, or a passing one) always stands.
  let verifySha = sha
  let reviewSha = sha
  const headVerify = readJson<VerifyRecord>(verifyFile(p, sha))
  const headReview = readReview(p.dirs, sha)
  if (!headVerify || !headReview) {
    const parent = evidenceParent(G, sha, specFileTest(p))
    if (parent && verified(readJson<VerifyRecord>(verifyFile(p, parent))) && readReview(p.dirs, parent)?.ready) {
      if (!headVerify) verifySha = parent
      if (!headReview) reviewSha = parent
    }
  }
  const v = readJson<VerifyRecord>(verifyFile(p, verifySha))
  // §8: three Changes-required rounds put a person in charge of this branch.
  if (listItems(p.key).some((i) => i.id === `rework-${branch.replace(/[^A-Za-z0-9._-]+/g, '-')}` && !answeredIds(p.key).has(i.id))) {
    return block('failed', `${branch} is waiting for a person after three review rounds`, 'Resolve the rework item before the handoff (§8).')
  }
  const sameCommand = Boolean(v && p.adapter.verify?.command && v.command === p.adapter.verify.command)
  if (!p.adapter.verify?.approved || !v || !sameCommand || v.dirty || v.code !== 0 || v.tests < 1) {
    const why = !p.adapter.verify?.approved ? 'verify.approved is false' : !v ? 'no verification ran for this commit' : !sameCommand ? "the verification did not run the adapter's verify.command" : v.dirty ? 'the verification ran on a dirty tree' : v.code !== 0 ? `verification failed (exit ${v.code})` : 'no test ran in this verification'
    return block('verify-weak', `not pushing ${branch}: ${why}`, `The commit stays on ${branch}. Review it, then push by hand or approve the verify command (D25).`)
  }
  // (3) a bake-reviewer Ready record for HEAD.
  const review = readReview(p.dirs, reviewSha)
  if (!review?.ready) return block('failed', `no bake-reviewer Ready record for ${sha.slice(0, 8)}`, 'Dispatch bake-reviewer on the committed HEAD first (D19 (3)).')
  // (2) push gate over every commit since the base. In a task the base commit was recorded outside the
  // sandbox, so a moved remote-tracking ref cannot shrink the range.
  const rangeBase = trusted?.base ?? baseRef(p, cwd)
  if (trusted?.base && G.raw(['merge-base', '--is-ancestor', trusted.base, 'HEAD']).code !== 0) return block('push-gate', `HEAD does not descend from the recorded base ${trusted.base.slice(0, 8)}`, 'History was rewritten; push by hand after checking it.')
  // --text and no textconv/ext diff: .gitattributes in the branch cannot hide content from the scan.
  const log = G.raw(['log', '-p', '--text', '--no-textconv', '--no-ext-diff', '--format=', '--no-color', `${rangeBase}..${sha}`])
  if (log.code !== 0) return block('failed', 'push gate could not read the commits', log.stderr.trim().slice(0, 400))
  const findings = scan(parseDiff(log.stdout), p.adapter.git?.sensitive_paths ?? [])
  if (findings.length) return block('push-gate', `push gate found ${findings.length} finding(s) on ${branch}`, formatFindings(findings))
  // (4) an allowed remote, whose URL is the one the main checkout has.
  const remote = process.env.BAKE_HEADLESS === '1' ? 'origin' : (flag(a, 'remote') ?? 'origin')
  if (!(p.adapter.git?.allowed_remotes ?? ['origin']).includes(remote)) return block('failed', `remote ${remote} is not in git.allowed_remotes`, 'Add it to the adapter or push by hand.')
  const url = G.out('remote', 'get-url', remote)
  // The main checkout's origin is the context's remote (spec 2026-11-24-arch-restructure D3); another allowed remote
  // is asked of the main checkout.
  if (p.mainWorktree && url !== (remote === 'origin' ? p.remote : remoteUrl(p.mainWorktree, remote))) return block('failed', `remote ${remote} points somewhere else in this worktree`, 'The task worktree and the main checkout disagree on the remote URL.')
  // A same-name remote branch that is not behind HEAD would need a force push (§8): stop instead.
  const remoteSha = (G.raw(['ls-remote', '--heads', remote, branch], 60_000).stdout.split(/\s/)[0] ?? '').trim()
  if (remoteSha && G.raw(['merge-base', '--is-ancestor', remoteSha, 'HEAD']).code !== 0) {
    return block('failed', `remote branch ${branch} already exists and is not behind HEAD`, 'No force push (§8). Rename the branch or reconcile by hand.')
  }
  // Hooks off: handoff runs outside the sandbox, and a hook script in the worktree is the model's to edit.
  // Push the commit that was checked, never whatever the branch points at by now.
  const push = G.raw(['-c', 'core.hooksPath=/dev/null', 'push', '--no-verify', remote, `${sha}:refs/heads/${branch}`], 5 * 60_000)
  if (push.code !== 0) return block('failed', `push of ${branch} failed`, `${push.stderr.trim().slice(0, 600)}\nNo retry and no force push (§8).`)
  const landed = (G.raw(['ls-remote', '--heads', remote, branch], 60_000).stdout.split(/\s/)[0] ?? '').trim()
  if (landed !== sha) return block('failed', `the remote ${branch} is not the checked commit after the push`, `Expected ${sha.slice(0, 12)}, found ${landed.slice(0, 12) || 'nothing'}. No PR was opened.`)
  if (taskId) appendEvent(p.key, taskId, { type: 'pushed', at: Date.now(), branch })
  const title = sanitize(flag(a, 'title') ?? G.out('log', '-1', '--format=%s') ?? branch).text.split('\n')[0]
  // PR text is sanitized and secret-scanned before it leaves (D19, D32). A body file must be in the worktree.
  let body = `Opened by bake.\n\nVerification: ${v.command} exit 0, ${v.tests} tests.\nReview: ${review.lines.join(' / ')}`
  const inline = flag(a, 'body')
  const bodyFile = flag(a, 'body-file')
  if (inline) body = sanitize(inline).text
  else if (bodyFile) {
    // Read the committed blob through git, never the file system (no symlink race, nothing outside the repo).
    const rel = path.relative(trusted?.worktree ?? cwd, path.resolve(cwd, bodyFile))
    if (rel.startsWith('..') || path.isAbsolute(rel)) return block('failed', 'the PR body file is outside the worktree', `${bodyFile} was not used.`)
    const blob = G.raw(['show', `${sha}:${rel}`])
    if (blob.code !== 0) return block('failed', 'the PR body file is not committed', `${bodyFile} must be in the commit.`)
    body = sanitize(blob.stdout).text
  }
  const leaked = findSecrets(title + '\n' + body)
  if (leaked.length) return block('push-gate', `the PR title or body matches a secret pattern (${leaked.join(', ')})`, 'The branch is pushed; write the PR by hand.')
  // D52: a fix after the PR opened (CI, review comments) goes to the PR the branch already has.
  const ghKey = repoSlug(url) ?? cwd
  const existing = gh(['pr', 'view', branch, '--json', 'state,url'], { cwd, env, timeoutMs: 60_000, key: ghKey })
  if (existing.code === 0) {
    try {
      const v = JSON.parse(existing.stdout) as { state?: string; url?: string }
      if (v.state?.toUpperCase() === 'OPEN' && v.url) {
        if (taskId) appendEvent(p.key, taskId, { type: 'pr', at: Date.now(), url: v.url })
        out(`pushed ${branch} to its open pull request`)
        out(v.url)
        return 0
      }
    } catch {
      // not JSON: open a new one as before
    }
  }
  const prArgs = ['pr', 'create', '--base', base, '--head', branch, '--title', title, '--body', body]
  let pr = gh(prArgs, { cwd, env, timeoutMs: 120_000, key: ghKey })
  if (pr.code !== 0) pr = gh(prArgs, { cwd, env, timeoutMs: 120_000, key: ghKey })
  if (pr.code !== 0) return block('failed', `gh pr create failed for ${branch}`, `${pr.stderr.trim().slice(0, 600)}\nThe branch is pushed (§8).`)
  const prUrl = pr.stdout.trim().split('\n').pop() ?? ''
  if (taskId) appendEvent(p.key, taskId, { type: 'pr', at: Date.now(), url: prUrl })
  const stat = G.out('diff', '--shortstat', `${rangeBase}...HEAD`) ?? ''
  const prItem = createItem(p.key, {
    kind: 'pr-ready',
    task_id: taskId,
    title: `PR ready to merge: ${title}`,
    body: prUrl,
    branch,
    details: { url: prUrl, verification: { command: v.command, code: v.code, tests: v.tests }, review: review.lines, diff: stat, push_gate: 'no findings' },
    created_by: 'handoff',
  })
  notify(`bake: ${p.key}`, `PR ready: ${title}`, prItem ? { project: p.key, item_id: prItem.id, task_id: taskId } : null)
  out(prUrl)
  return 0
}
