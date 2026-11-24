// Inbox commands: the unattended question (D26), answers, opening a task for a person, and the inbox list,
// prune (D101) and plan (D108).

import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { BAKE_ROOT, bakeHome, projectDirs, taskDir } from '../home.ts'
import { resolveProject, resolveProjectByKey } from '../project.ts'
import { appendJsonl, listDirs, readJson } from '../fsx.ts'
import { appendEvent, readRequest, taskRecord } from '../tasks.ts'
import { closeItem, closeStatusItems, createItem, listItems, openItems, readItem, writeAnswer } from '../inbox.ts'
import { isProposalKind } from '../../inboxclose.ts'
import { itemPlan } from '../../inboxplan.ts'
import type { InboxItem } from '../inbox.ts'
import { loadState } from '../../io.ts'
import { nodeReader } from '../reader.ts'
import { askedLine, needsInteractiveLine, openedLine } from '../../record/lines.ts'
import { gateRecords } from '../../gates.ts'
import type { StageId } from '../../types.ts'
import { run } from '../git.ts'
import { envFacts } from '../probe.ts'
import { unattendedKey } from '../../context.ts'
import { findWorktree } from '../worktree.ts'
import { prLookup } from '../prlookup.ts'
import { projectFor } from '../projectfor.ts'
import { CliError, flag, has, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import { branchOf } from './task.ts'
import { usageError, type Command } from './types.ts'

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
  if (!questionText.length) throw usageError(askCommand)
  const options = a.multi.option ?? []
  const questions = questionText.map((q, i) => ({ question: q, header: flag(a, 'header'), options: i === 0 ? options : [] }))
  const now = Date.now()
  const session = (await taskRecord(p.key, taskId)).lastSession
  const stage = session ? ((await loadState<{ stage: string | null }>(nodeReader, path.join(p.dirs.state, `${session}.json`)))?.stage ?? null) : null
  if (!p.adapter.skill) {
    const item = createItem(p.key, { kind: 'gate', task_id: taskId, title: questions[0].question, body: questions.map((q) => `${q.question}\n  - ${q.options.join('\n  - ')}`).join('\n\n'), questions, gate: { stage, session_id: session }, created_by: 'bake ask' })
    appendEvent(p.key, taskId, askedLine(now, item?.id ?? `gate-${now}`))
  } else {
    const item = createItem(p.key, { kind: 'interactive', task_id: taskId, title: `${p.adapter.skill} asked: ${questions[0].question}`, body: `Continue with: bake open ${taskId}`, questions, created_by: 'bake ask' })
    appendEvent(p.key, taskId, needsInteractiveLine(now, item?.id ?? `interactive-${now}`, 'bake ask'))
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
  if (!id) throw usageError(answerCommand)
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
  if (!id) throw usageError(openCommand)
  const p = projectFor(a, { repo: true })
  const rec = await taskRecord(p.key, id)
  // An interactive task's session is the one holding it (its last `bound`), an unattended one's the last `started`.
  const session = rec.lastSession ?? rec.view.holder
  const branch = await branchOf(p, id, readRequest(p.key, id))
  const wt = readJson<{ path: string }>(path.join(taskDir(p.key, id), 'worktree.json'))?.path ?? (branch ? findWorktree(p.mainWorktree ?? '.', branch) : null)
  appendEvent(p.key, id, openedLine(Date.now()))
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
  if (a._[0]) throw usageError(inboxCommand)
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

export const askCommand: Command = { name: 'ask', usage: '  bake ask --question q --option a [--option b]   ask from an unattended run (AskUserQuestion is not there)', booleans: [], run: ask }
export const answerCommand: Command = { name: 'answer', usage: '  bake answer <item> [--option n|--choice q=a|--text]', booleans: [], run: answer }
export const openCommand: Command = { name: 'open', usage: '  bake open <task> [--terminal]', booleans: ['no-launch', 'terminal'], run: openTask }
export const inboxCommand: Command = {
  name: 'inbox',
  usage: [
    '  bake inbox [--long] [--all] [--proposals]',
    '  bake inbox prune [--apply]    close status items whose PR ended or that a newer item replaced',
    '  bake inbox plan <item>        how to answer one item: questions, actions, the recommended one (JSON)',
  ].join('\n'),
  booleans: ['long', 'all', 'proposals', 'apply'],
  run: inbox,
}

export const commands: Command[] = [askCommand, answerCommand, openCommand, inboxCommand]
