// spec 2026-11-24-arch-restructure A6 (D7, I4, F5): the delivery, progress and activity projections in lib/record/.
// The first tests pin what stagefile letGo and f1 prOf decide today, through their public paths; the O3 tests pin the
// one change the person chose: the `ended` line's branch and PR count as the task's branch and PR.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { prOf } from '../lib/node/commands/task.ts'
import type { Project } from '../lib/node/project.ts'
import type { TaskRequest } from '../lib/node/tasks.ts'
import type { TaskEvent } from '../lib/record/fold.ts'
import { afterRetry, foldRecord, isAuto, lastSession, wasBound } from '../lib/record/fold.ts'
import { hasPrOrSuccess, needsCleanup, touched } from '../lib/record/delivery.ts'
import { answerUsed, sinceLastStart } from '../lib/record/progress.ts'
import { runTotals, runsOn, startedCount, startedSince, tokensOn } from '../lib/record/activity.ts'
import { emptyRecord, parseRecord, projectRecord } from '../lib/record/record.ts'
import { parseEvents, taskListRow, titleOf } from '../lib/record/fold.ts'
import { restoredStage, stageFact } from '../lib/record/progress.ts'
import { computeStatus } from '../lib/record/status.ts'
import { artifactLine, askedLine, blockedLine, boundLine, createdLine, endedLine, exitedLine, needsInteractiveLine, noteLine, openedLine, prLine, pushedLine, retryLine, specLine, stageLine, startedLine, taskFilesLine, unboundLine, verifyLine } from '../lib/record/lines.ts'
import { progressSummary } from '../lib/view/summary.ts'
import { BAKE_GRAPH } from '../lib/adapter.ts'
import { emptyState } from '../lib/types.ts'
import type { StageState } from '../lib/types.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const KEY = 'my-tool'
const PR = 'https://github.com/me/my-tool/pull/7'
const T0 = 1770000000000

// ---------- stagefile letGo, through the stage hooks ----------

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-record-'))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'repo')
  fs.mkdirSync(repo)
  fs.mkdirSync(home)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'feat-x')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  g('remote', 'add', 'origin', 'https://github.com/me/my-tool.git')
  fs.writeFileSync(path.join(repo, 'a.txt'), 'a')
  g('add', '.')
  g('commit', '-qm', 'init')
  const a = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/adapters/team-app.json'), 'utf8'))
  fs.mkdirSync(path.join(home, 'adapters'))
  fs.writeFileSync(path.join(home, 'adapters', `${KEY}.json`), JSON.stringify({ ...a, project: KEY, match: { remote: 'github.com/me/my-tool' } }))
  const tasksDir = path.join(home, KEY, 'tasks')
  const ids = () => (fs.existsSync(tasksDir) ? fs.readdirSync(tasksDir).sort() : [])
  const file = (id: string) => path.join(tasksDir, id, 'events.jsonl')
  const lines = (id: string): Record<string, unknown>[] => fs.readFileSync(file(id), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
  const append = (id: string, line: Record<string, unknown>) => fs.appendFileSync(file(id), JSON.stringify(line) + '\n')
  const hook = (name: string, input: Record<string, unknown>) => {
    const e: Record<string, string | undefined> = { ...process.env, BAKE_NO_NOTIFY: '1', BAKE_HOME: home }
    delete e.BAKE_TASK_ID
    delete e.BAKE_ADAPTERS_DIR
    delete e.BAKE_HEADLESS
    const r = spawnSync('node', [path.join(ROOT, 'hooks', `${name}.ts`)], { input: JSON.stringify({ session_id: 'SA', cwd: repo, ...input }), encoding: 'utf8', env: e as NodeJS.ProcessEnv })
    assert.equal(r.status, 0, r.stderr)
  }
  const prompt = (text: string) => hook('stage-prompt', { hook_event_name: 'UserPromptSubmit', prompt: text })
  const edit = () => hook('stage-detect', { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: 'x.ts' } })
  return { dir, ids, lines, append, prompt, edit }
}

// An auto task held by SA with `extra` appended, then a new run (a reset): the tail the hook wrote.
function newRunAfter(extra: Record<string, unknown> | null): string[] {
  const s = sandbox()
  try {
    s.prompt('/team-flow fix login')
    s.edit()
    const [id] = s.ids()
    assert.ok(id)
    if (extra) s.append(id, { at: Date.now(), ...extra })
    const n = s.lines(id).length
    s.prompt('/team-flow something else')
    return s.lines(id).slice(n).map((l) => (l.type === 'ended' ? `ended:${l.reason}` : String(l.type)))
  } finally {
    fs.rmSync(s.dir, { recursive: true, force: true })
  }
}

test('letGo: a new run abandons a held auto task with no pushed, pr or ended line', () => {
  assert.deepEqual(newRunAfter(null), ['unbound', 'ended:abandoned'])
  assert.deepEqual(newRunAfter({ type: 'note', text: 'n' }), ['unbound', 'ended:abandoned'])
  // An exited line is not a delivery for letGo: an auto task never has one, and it does not count.
  assert.deepEqual(newRunAfter({ type: 'exited', code: 0 }), ['unbound', 'ended:abandoned'])
})

test('letGo: a pushed, pr or ended line keeps the auto task open; the session only unbinds', () => {
  assert.deepEqual(newRunAfter({ type: 'pushed', branch: 'feat-x' }), ['unbound'])
  assert.deepEqual(newRunAfter({ type: 'pr', url: PR }), ['unbound'])
  assert.deepEqual(newRunAfter({ type: 'ended', reason: 'pr' }), ['unbound'])
})

// ---------- f1 prOf, with a gh on PATH that logs what it is asked ----------

interface PrCase {
  events: Partial<TaskEvent>[]
  req?: Partial<TaskRequest> | null
  worktree?: string
  noCheckout?: boolean
}

async function askPr(c: PrCase): Promise<{ state: string; asked: string | null }> {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-record-pr-')))
  const bin = path.join(dir, 'bin')
  const log = path.join(dir, 'gh.log')
  fs.mkdirSync(bin)
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\necho "$@" >> ${log}\n[ "$1 $2" = "pr view" ] && echo '{"state":"OPEN","url":"u"}' && exit 0\nexit 1\n`)
  fs.chmodSync(path.join(bin, 'gh'), 0o755)
  const home = path.join(dir, 'bake')
  const id = 'T1'
  fs.mkdirSync(path.join(home, KEY, 'tasks', id), { recursive: true })
  if (c.worktree) fs.writeFileSync(path.join(home, KEY, 'tasks', id, 'worktree.json'), JSON.stringify({ path: path.join(dir, 'wt'), branch: c.worktree }))
  const saved = { home: process.env.BAKE_HOME, path: process.env.PATH }
  try {
    process.env.BAKE_HOME = home
    process.env.PATH = `${bin}:${saved.path}`
    const p = { key: KEY, mainWorktree: c.noCheckout ? null : dir, remote: null } as unknown as Project
    const events = c.events.map((e, i) => ({ at: T0 + i, ...e }) as TaskEvent)
    const state = await prOf(p, id, (c.req ?? null) as TaskRequest | null, projectRecord(id, events))
    const asked = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim() : null
    return { state, asked }
  } finally {
    process.env.BAKE_HOME = saved.home
    process.env.PATH = saved.path
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test('prOf: no branch and no PR, or nothing delivered, asks gh nothing', async () => {
  assert.deepEqual(await askPr({ events: [] }), { state: 'none', asked: null })
  assert.deepEqual(await askPr({ events: [{ type: 'started', session_id: 's' }], req: { branch: 'bake/T1' } }), { state: 'none', asked: null })
  assert.deepEqual(await askPr({ events: [{ type: 'exited', code: 1 }], req: { branch: 'bake/T1' } }), { state: 'none', asked: null })
  assert.deepEqual(await askPr({ events: [{ type: 'pushed', branch: 'b' }], noCheckout: true }), { state: 'none', asked: null })
})

test('prOf: asks gh for the worktree branch, else the request branch, else the pushed branch, else the PR address', async () => {
  assert.deepEqual(await askPr({ events: [{ type: 'pushed', branch: 'pushed-b' }], req: { branch: 'req-b' }, worktree: 'wt-b' }), { state: 'open', asked: 'pr view wt-b --json state,url' })
  assert.deepEqual(await askPr({ events: [{ type: 'exited', code: 0 }], req: { branch: 'req-b' } }), { state: 'open', asked: 'pr view req-b --json state,url' })
  assert.deepEqual(await askPr({ events: [{ type: 'pushed', branch: 'pushed-b' }] }), { state: 'open', asked: 'pr view pushed-b --json state,url' })
  assert.deepEqual(await askPr({ events: [{ type: 'pr', url: PR }] }), { state: 'open', asked: `pr view ${PR} --json state,url` })
  assert.deepEqual(await askPr({ events: [{ type: 'pushed', branch: 'old' }, { type: 'pushed', branch: 'new' }, { type: 'pr', url: PR }] }), { state: 'open', asked: 'pr view new --json state,url' })
})

test('prOf O3: a PR or branch only on the ended line counts as the task PR', async () => {
  assert.deepEqual(await askPr({ events: [{ type: 'ended', reason: 'pr', pr: PR }] }), { state: 'open', asked: `pr view ${PR} --json state,url` })
  assert.deepEqual(await askPr({ events: [{ type: 'ended', reason: 'pr', branch: 'ended-b', pr: PR }] }), { state: 'open', asked: 'pr view ended-b --json state,url' })
  assert.deepEqual(await askPr({ events: [{ type: 'pushed', branch: 'pushed-b' }, { type: 'ended', reason: 'pr', branch: 'ended-b' }] }), { state: 'open', asked: 'pr view ended-b --json state,url' })
  // An abandoned end with no address is still nothing to ask about.
  assert.deepEqual(await askPr({ events: [{ type: 'ended', reason: 'abandoned' }] }), { state: 'none', asked: null })
})

// ---------- the projections ----------

const ev = (...xs: Partial<TaskEvent>[]): TaskEvent[] => xs.map((e, i) => ({ at: T0 + i, ...e }) as TaskEvent)

test('fold: auto, bound and the last started session', () => {
  assert.equal(isAuto(ev({ type: 'created', mode: 'interactive', title: 't', project: 'p', auto: true })), true)
  assert.equal(isAuto(ev({ type: 'created', mode: 'interactive', title: 't', project: 'p' })), false)
  assert.equal(wasBound(ev({ type: 'bound', session_id: 's' }, { type: 'unbound', session_id: 's', reason: 'unbind' })), true)
  assert.equal(wasBound(ev({ type: 'started', session_id: 's' })), false)
  assert.equal(lastSession(ev({ type: 'started', session_id: 'a' }, { type: 'exited', code: 0 }, { type: 'started', session_id: 'b' }, { type: 'bound', session_id: 'c' })), 'b')
  assert.equal(lastSession(ev({ type: 'bound', session_id: 'c' })), null)
  // A started line without a session id is skipped, as the floor did.
  assert.equal(lastSession(ev({ type: 'started', session_id: 'a' }, { type: 'started' } as Partial<TaskEvent>)), 'a')
})

test('delivery: touched, PR or a successful end, and cleanup are three named answers', () => {
  assert.equal(touched(ev({ type: 'pushed', branch: 'b' })), true)
  assert.equal(touched(ev({ type: 'pr', url: PR })), true)
  assert.equal(touched(ev({ type: 'ended', reason: 'abandoned' })), true)
  assert.equal(touched(ev({ type: 'exited', code: 0 }, { type: 'note', text: 'n' })), false)

  assert.equal(hasPrOrSuccess(ev({ type: 'exited', code: 0 })), true)
  assert.equal(hasPrOrSuccess(ev({ type: 'exited', code: 1 })), false)
  assert.equal(hasPrOrSuccess(ev({ type: 'pushed', branch: 'b' })), true)
  assert.equal(hasPrOrSuccess(ev({ type: 'pr', url: PR })), true)
  assert.equal(hasPrOrSuccess(ev({ type: 'ended', reason: 'pr', pr: PR })), true)
  assert.equal(hasPrOrSuccess(ev({ type: 'ended', reason: 'pr', branch: 'b' })), true)
  assert.equal(hasPrOrSuccess(ev({ type: 'ended', reason: 'abandoned' })), false)
  // The window is the caller's: lines before a retry are left out by passing only what follows it.
  const all = ev({ type: 'exited', code: 0 }, { type: 'retry' }, { type: 'started', session_id: 's' })
  assert.equal(hasPrOrSuccess(afterRetry(all)), false)
  assert.equal(hasPrOrSuccess(all), true)

  const view = foldRecord('T', ev({ type: 'created', mode: 'interactive', title: 't', project: 'p' }))
  assert.equal(needsCleanup(view, view.updatedAt + 13 * 60 * 60_000), true)
  assert.equal(needsCleanup(foldRecord('T', ev({ type: 'ended', reason: 'pr', branch: 'b' })), T0 + 13 * 60 * 60_000), false)
})

test('afterRetry: the lines after the last retry, or all of them', () => {
  const all = ev({ type: 'note', text: 'a' }, { type: 'retry' }, { type: 'note', text: 'b' }, { type: 'retry' }, { type: 'note', text: 'c' })
  assert.deepEqual(afterRetry(all).map((e) => (e.type === 'note' ? e.text : e.type)), ['c'])
  assert.equal(afterRetry(ev({ type: 'note', text: 'a' })).length, 1)
})

test('branch and PR come from foldRecord, ended line included (O3); old records keep their values (F5)', () => {
  const ended = foldRecord('T', ev({ type: 'pushed', branch: 'p' }, { type: 'pr', url: 'u1' }, { type: 'ended', reason: 'pr', branch: 'e', pr: 'u2' }))
  assert.deepEqual([ended.branch, ended.pr], ['e', 'u2'])
  const old = foldRecord('T', ev({ type: 'spec', spec_id: 'S' }, { type: 'pushed', branch: 'p' }, { type: 'pr', url: 'u1' }))
  assert.deepEqual([old.branch, old.pr, old.repo, old.ended], ['p', 'u1', null, null])
})

test('progress: the run since the last started line', () => {
  const run = sinceLastStart(ev({ type: 'started', session_id: 'a' }, { type: 'asked', item_id: 'q0' }, { type: 'started', session_id: 'b', reason: 'answer', answer_id: 'q0' }, { type: 'needs_interactive', item_id: 'i1' }, { type: 'needs_interactive', item_id: 'i2' }, { type: 'asked', item_id: 'q1' }, { type: 'asked', item_id: 'q2' }, { type: 'exited', code: 3 }, { type: 'exited', code: 0 }))
  assert.equal(run.started?.session_id, 'b')
  assert.equal(run.interactive?.item_id, 'i1')
  assert.equal(run.asked?.item_id, 'q2')
  assert.equal(run.exited?.code, 3)
  assert.equal(run.stopped, true)
  assert.ok(!('events' in run))
  assert.deepEqual(sinceLastStart([]), { started: null, interactive: null, asked: null, exited: null, stopped: false })
  // With no started line the guard reads every line: a question before any start still stops the session.
  assert.equal(sinceLastStart(ev({ type: 'asked', item_id: 'q' })).stopped, true)
  assert.equal(sinceLastStart(ev({ type: 'asked', item_id: 'q' }, { type: 'started', session_id: 's' })).stopped, false)
  assert.equal(answerUsed(ev({ type: 'started', session_id: 's', answer_id: 'q0' }), 'q0'), true)
  assert.equal(answerUsed(ev({ type: 'started', session_id: 's' }), 'q0'), false)
})

test('activity: launch then start, runs and tokens per day, run totals', () => {
  const day = (iso: string) => Date.parse(iso)
  const events = ev(
    { type: 'started', session_id: 'a', reason: 'new', at: day('2026-11-20T01:00:00Z') },
    { type: 'exited', code: 0, tokens: 100, at: day('2026-11-20T01:30:00Z') },
    { type: 'started', session_id: 'a', reason: 'answer', at: day('2026-11-20T02:00:00Z') },
    { type: 'exited', code: 0, at: day('2026-11-20T02:10:00Z') },
    { type: 'started', session_id: 'b', reason: 'dead', at: day('2026-11-21T02:00:00Z') },
    { type: 'started', session_id: 'c', at: day('2026-11-21T03:00:00Z') },
    { type: 'exited', code: 1, tokens: 7, at: day('2026-11-21T03:30:00Z') },
  )
  assert.equal(startedSince(events, day('2026-11-21T03:00:00Z')), true)
  assert.equal(startedSince(events, day('2026-11-21T03:00:01Z')), false)
  assert.equal(startedCount(events), 4)
  assert.equal(runsOn(events, '2026-11-20'), 1)
  assert.equal(runsOn(events, '2026-11-21'), 1)
  assert.equal(tokensOn(events, '2026-11-20'), 100)
  assert.equal(tokensOn(events, '2026-11-21'), 7)
  const verify = ev({ type: 'verify', code: 0, tests: 3 }, { type: 'pr', url: 'u' }, { type: 'verify', code: 1, tests: 0 }, { type: 'pr', url: 'u' })
  assert.deepEqual(runTotals(events, day('2026-11-20T01:15:00Z')), { taskMs: 40 * 60_000, tokens: 107, prs: 0, firstVerifyPass: null })
  assert.deepEqual(runTotals(verify, 0), { taskMs: 0, tokens: 0, prs: 2, firstVerifyPass: true })
  assert.deepEqual(runTotals(ev({ type: 'verify', code: 0, tests: 0 }), 0).firstVerifyPass, false)
})

// ---------- spec 2026-11-24-arch-restructure D8 (O4): one title rule, one stage-guess fact ----------

test('titleOf: spec title, spec id, record title, request title, then the id; empty values are skipped', () => {
  const all = { id: 'T1', specTitle: 'Spec title', specId: '2026-11-24-x', recordTitle: 'record', requestTitle: 'request' }
  assert.equal(titleOf(all), 'Spec title')
  assert.equal(titleOf({ ...all, specTitle: null }), '2026-11-24-x')
  assert.equal(titleOf({ ...all, specTitle: '', specId: null }), 'record')
  assert.equal(titleOf({ ...all, specTitle: null, specId: null, recordTitle: '' }), 'request')
  assert.equal(titleOf({ id: 'T1', requestTitle: 42 }), 'T1')
  assert.equal(titleOf({ id: 'T1' }), 'T1')
})

test('taskListRow and progressSummary give the same titleOf title', () => {
  const v = foldRecord('T1', ev({ type: 'created', mode: 'interactive', title: 'record', project: 'p' }, { type: 'spec', spec_id: '2026-11-24-x' }))
  assert.equal(taskListRow('T1', v, null, { title: 'request' }).title, '2026-11-24-x')
  assert.equal(taskListRow('T1', v, null, { title: 'request' }, 'Spec title').title, 'Spec title')
  assert.equal(progressSummary(BAKE_GRAPH, v, { project: 'p', skill: 'bake', specTitle: null, fallbackTitle: 'request' }).title, '2026-11-24-x')
  const bare = foldRecord('T2', ev({ type: 'created', mode: 'interactive', title: 'record', project: 'p' }))
  assert.equal(taskListRow('T2', bare, null, { title: 'request' }).title, 'record')
  assert.equal(taskListRow('T3', foldRecord('T3', []), null, { title: 'request' }).title, 'request')
})

test('stageFact: a guess only when there is a stage', () => {
  const s = emptyState('s', 'p', 0)
  assert.deepEqual(stageFact(null), { stage: null, uncertain: false })
  assert.deepEqual(stageFact({ ...s, uncertain: true }), { stage: null, uncertain: false })
  assert.deepEqual(stageFact({ ...s, stage: 'implement', uncertain: true }), { stage: 'implement', uncertain: true })
  assert.deepEqual(stageFact({ ...s, stage: 'implement' }), { stage: 'implement', uncertain: false })
})

test('restoredStage: the record stage wins; without one, the starting session state file', () => {
  const staged = foldRecord('T1', ev({ type: 'stage', session_id: 's', stage: 'review', route: null, done: [], waiting: true, uncertain: false, actor: null }))
  const keep = restoredStage(staged, 'other', { stage: 'spec' }, 'p')
  assert.deepEqual([keep.stage, keep.waiting, keep.view], ['review', true, staged])
  const plain = foldRecord('T2', ev({ type: 'started', session_id: 'run' }))
  const none = restoredStage(plain, null, null, 'p')
  assert.deepEqual([none.stage, none.waiting, none.view], [null, false, plain])
  const back = restoredStage(plain, 'run', { stage: 'implement', route: 'r', done: ['spec'], waiting: true, uncertain: true, blocked: 'checks' }, 'p')
  assert.deepEqual([back.stage, back.waiting], ['implement', true])
  assert.deepEqual(back.view.state, { ...emptyState('run', 'p', 0), stage: 'implement', route: 'r', done: ['spec'], waiting: true, uncertain: true, blocked: 'checks' })
  // A state file whose stage is not text gives the stage as read and draws no state.
  const odd = restoredStage(plain, 'run', { stage: null, waiting: true }, 'p')
  assert.deepEqual([odd.stage, odd.waiting, odd.view], [null, true, plain])
})

// ---------- spec 2026-11-24-arch-restructure I4: the record bundle ----------

test('projectRecord: every field is the named projection of the same lines, and no field is the line array', () => {
  const day = (iso: string) => Date.parse(iso)
  const lines = ev(
    { type: 'created', mode: 'interactive', title: 't', project: 'p', auto: true },
    { type: 'bound', session_id: 'b' },
    { type: 'started', session_id: 'a', reason: 'new', at: day('2026-11-20T01:00:00Z') },
    { type: 'asked', item_id: 'q1' },
    { type: 'exited', code: 0, tokens: 9, at: day('2026-11-20T02:00:00Z') },
    { type: 'pushed', branch: 'b1' },
  )
  const rec = projectRecord('T1', lines, true)
  assert.deepEqual(rec.view, foldRecord('T1', lines))
  assert.equal(rec.id, 'T1')
  assert.equal(rec.brokenLast, true)
  assert.equal(rec.lineCount, lines.length)
  assert.equal(rec.auto, isAuto(lines))
  assert.equal(rec.bound, wasBound(lines))
  assert.equal(rec.lastSession, lastSession(lines))
  assert.equal(rec.touched, touched(lines))
  assert.equal(rec.hasPrOrSuccess, hasPrOrSuccess(lines))
  assert.equal(rec.stopped, sinceLastStart(lines).stopped)
  assert.equal(rec.startedCount, startedCount(lines))
  assert.equal(rec.startedSince(day('2026-11-20T01:00:00Z')), true)
  assert.equal(rec.startedSince(day('2026-11-20T01:00:01Z')), false)
  assert.equal(rec.runsOn('2026-11-20'), runsOn(lines, '2026-11-20'))
  assert.equal(rec.tokensOn('2026-11-20'), tokensOn(lines, '2026-11-20'))
  const input = { now: T0, statusFile: null, lockHeld: false, answers: new Set(['q1']), pr: 'none' as const, queued: false, taskMinutes: 60 }
  assert.deepEqual(rec.status(input), computeStatus({ ...input, events: lines }))
  assert.equal(Object.values(rec).some(Array.isArray), false)
})

test('parseRecord: the parsed lines become a record once the id is known', () => {
  const text = JSON.stringify({ type: 'created', at: 1, mode: 'interactive', title: 't', project: 'p' }) + '\n{"type":"bro'
  const parsed = parseRecord(text)
  assert.deepEqual([parsed.brokenLast, parsed.lineCount], [true, 1])
  assert.deepEqual(parsed.forTask('T9').view, foldRecord('T9', parseEvents(text).events))
  assert.equal(parsed.forTask('T9').brokenLast, true)
  assert.deepEqual(emptyRecord('T0').view, foldRecord('T0', []))
})

// ---------- spec 2026-11-24-arch-restructure D9: line builders write today's JSON ----------

test('lines: every builder gives the JSON the writers wrote before lib/record/lines.ts', () => {
  const at = 1234
  const s: StageState = { ...emptyState('s1', 'p', 0), stage: 'review', route: 'r', done: ['spec'], waiting: true, uncertain: false, actor: 'reviewer', rework: null, rounds: { 'review>implement': 1 }, blocked: null }
  const same = (got: unknown, want: unknown) => assert.equal(JSON.stringify(got), JSON.stringify(want))
  same(createdLine(at, 't', 'p'), { type: 'created', at, mode: 'interactive', title: 't', project: 'p' })
  same(createdLine(at, 't', 'p', true), { type: 'created', at, mode: 'interactive', title: 't', project: 'p', auto: true })
  same(boundLine(at, 's1'), { type: 'bound', at, session_id: 's1' })
  same(unboundLine(at, 's1', 'reset'), { type: 'unbound', at, session_id: 's1', reason: 'reset' })
  same(stageLine(at, 's1', s), { type: 'stage', at, session_id: 's1', stage: s.stage, route: s.route, done: [...s.done], waiting: s.waiting, uncertain: s.uncertain, actor: s.actor, rework: s.rework ?? null, rounds: { ...(s.rounds ?? {}) }, blocked: s.blocked ?? null })
  same(specLine(at, '2026-11-24-x', null), { type: 'spec', at, spec_id: '2026-11-24-x' })
  same(specLine(at, '2026-11-24-x', '/r'), { type: 'spec', at, spec_id: '2026-11-24-x', repo: '/r' })
  same(artifactLine(at, 'tasks', 'docs/x'), { type: 'artifact', at, kind: 'tasks', path: 'docs/x' })
  same(taskFilesLine(at, 3), { type: 'task-files', at, total: 3 })
  same(taskFilesLine(at, 3, '1-a.md'), { type: 'task-files', at, total: 3, done: '1-a.md' })
  same(endedLine(at, 'abandoned'), { type: 'ended', at, reason: 'abandoned' })
  same(endedLine(at, 'pr', 'b', PR), { type: 'ended', at, reason: 'pr', branch: 'b', pr: PR })
  same(pushedLine(at, 'b'), { type: 'pushed', at, branch: 'b' })
  same(prLine(at, PR), { type: 'pr', at, url: PR })
  same(verifyLine(at, 0, 5), { type: 'verify', at, code: 0, tests: 5 })
  same(startedLine(at, 's1', 'new'), { type: 'started', at, session_id: 's1', answer_id: undefined, reason: 'new' })
  same(startedLine(at, 's1', 'answer', 'q1'), { type: 'started', at, session_id: 's1', answer_id: 'q1', reason: 'answer' })
  same(exitedLine(at, 70), { type: 'exited', at, code: 70 })
  same(exitedLine(at, 0, 12), { type: 'exited', at, code: 0, tokens: 12 })
  same(exitedLine(at, 0, undefined), { type: 'exited', at, code: 0, tokens: undefined })
  same(noteLine(at, 'n'), { type: 'note', at, text: 'n' })
  same(retryLine(at), { type: 'retry', at })
  same(askedLine(at, 'q1'), { type: 'asked', at, item_id: 'q1' })
  same(needsInteractiveLine(at, 'i1', 'bake ask'), { type: 'needs_interactive', at, item_id: 'i1', tool: 'bake ask' })
  same(openedLine(at), { type: 'opened', at })
  same(blockedLine(at, 'failed', 'why'), { type: 'blocked', at, item_id: 'failed', reason: 'why' })
})

// Source checks: who knows the record path and who reads the raw lines.
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const sources = (dir: string): string[] =>
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? sources(path.join(dir, d.name)) : d.name.endsWith('.ts') && !d.name.endsWith('.d.ts') ? [path.join(dir, d.name)] : []))

test('D9: on the node side only lib/node/tasks.ts names the record file; hooks append through appendEvent', () => {
  // lib/node/archcheck.ts holds these names as the patterns its rules look for.
  const named = ['bin', 'hooks', 'lib/node'].flatMap(sources).filter((f) => f !== 'lib/node/archcheck.ts' && /events\.jsonl'|RECORD_FILE/.test(read(f)))
  assert.deepEqual(named, ['lib/node/tasks.ts'])
  assert.match(read('hooks/verify-record.ts'), /appendEvent\(project, taskId, verifyLine\(/)
})

test('I4: outside lib/record and lib/node/tasks.ts nothing imports the raw readers or the line parser', () => {
  const files = ['bin', 'hooks', 'lib', 'mod'].flatMap(sources).filter((f) => !f.startsWith('lib/record/') && f !== 'lib/node/tasks.ts' && !f.startsWith('mod/tests/') && f !== 'lib/node/archcheck.ts')
  const raw = /import\s[^;]*\b(readEvents|readRecord|readArchivedEvents|parseEvents|foldRecord|lastSession|isAuto|wasBound|sinceLastStart)\b[^;]*from/
  assert.deepEqual(files.filter((f) => raw.test(read(f))), [])
})

test('D6: stagefile reads a task record in one place, which reads again only after an append', () => {
  const src = read('lib/node/stagefile.ts')
  assert.equal(src.match(/existingRecord\(/g)?.length, 1)
  assert.equal(src.match(/appendEvent\(/g)?.length, 1)
})
