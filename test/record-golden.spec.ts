// spec 2026-11-24-arch-restructure A6 (I9): the task record interpretations give today's results through the move
// into lib/record/. Each folder under test/fixtures/record/cases/ holds an events.jsonl and an optional case.json
// (status file, answers, request, worktree.json, spec title, `now`). For every case this file runs the
// interpretations from where they live today and compares one JSON object with test/fixtures/record/expected/<case>.json:
//
// - parseEvents, foldRecord, lastSession
// - computeStatus for pr none, open, merged and closed (the retry cut and the launched-then-started checks)
// - needsCleanup at the fixed `now` and one hour after the last line
// - taskListRow with the case's status file and request, and with neither
// - progressSummary with and without a spec title and a request title (the title order)
// - branchOf (task.ts) from a temp $BAKE_HOME, with and without the request (O3: the ended line's branch counts), and
//   from the case's record projection (lib/record/record.ts projectRecord)
// - the stop check of hooks/headless-guard.ts (lib/record/progress.ts sinceLastStart) through the hook: a Read call is
//   denied only when the task stopped after its last `started`
//
// Times are fixed epoch values in the past. Paths in the expected files are fixture text, never this machine's.
//
// To rewrite the expected files after a change the person chose (I9 exception): BAKE_GOLDEN_UPDATE=1 node --test test/record-golden.spec.ts

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { computeStatus } from '../lib/record/status.ts'
import { parseEvents } from '../lib/record/fold.ts'
import type { StatusFile } from '../lib/record/status.ts'
import type { TaskEvent } from '../lib/record/fold.ts'
import { foldRecord, lastSession, taskListRow } from '../lib/record/fold.ts'
import { projectRecord } from '../lib/record/record.ts'
import { needsCleanup } from '../lib/record/delivery.ts'
import { progressSummary } from '../lib/view/summary.ts'
import { BAKE_GRAPH } from '../lib/adapter.ts'
import type { TaskRequest } from '../lib/node/tasks.ts'
import { branchOf } from '../lib/node/commands/task.ts'
import type { Project } from '../lib/node/project.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const FIXTURE = path.join(ROOT, 'test', 'fixtures', 'record')
const CASES = path.join(FIXTURE, 'cases')
const EXPECTED = path.join(FIXTURE, 'expected')
const UPDATE = process.env.BAKE_GOLDEN_UPDATE === '1'
const PROJECT = 'golden'
// 2026-05-28T08:26:40Z, after every fixture line.
const NOW = 1780000000000
const HOUR = 60 * 60_000

interface CaseFile {
  now?: number
  statusFile?: StatusFile
  lockHeld?: boolean
  answers?: string[]
  answerChoices?: Record<string, string>
  queued?: boolean
  taskMinutes?: number
  request?: { title?: string; branch?: string }
  worktree?: { branch: string }
  specTitle?: string
}

function readCase(name: string): { text: string; c: CaseFile } {
  const dir = path.join(CASES, name)
  const text = fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8')
  const cf = path.join(dir, 'case.json')
  return { text, c: fs.existsSync(cf) ? (JSON.parse(fs.readFileSync(cf, 'utf8')) as CaseFile) : {} }
}

// A temp $BAKE_HOME with this case's task folder: events.jsonl and, when given, worktree.json.
function home(name: string, text: string, c: CaseFile): { tmp: string; bakeHome: string } {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-record-golden-')))
  const bakeHome = path.join(tmp, 'bake')
  const task = path.join(bakeHome, PROJECT, 'tasks', name)
  fs.mkdirSync(task, { recursive: true })
  fs.writeFileSync(path.join(task, 'events.jsonl'), text)
  if (c.worktree) fs.writeFileSync(path.join(task, 'worktree.json'), JSON.stringify({ path: path.join(tmp, 'wt'), ...c.worktree }))
  fs.mkdirSync(path.join(tmp, 'loose'))
  return { tmp, bakeHome }
}

// stoppedSinceStart lives inside the headless.guard hook. A Read call is allowed unless the task stopped.
function stoppedThroughGuard(name: string, tmp: string, bakeHome: string): boolean {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'hooks', 'headless-guard.ts')], {
    input: JSON.stringify({ session_id: 'sess-guard', cwd: path.join(tmp, 'loose'), hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: 'a.txt' } }),
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      HOME: tmp,
      BAKE_HOME: bakeHome,
      BAKE_HEADLESS: '1',
      BAKE_TASK_ID: name,
      BAKE_PROJECT: PROJECT,
      BAKE_NO_NOTIFY: '1',
      GIT_CEILING_DIRECTORIES: tmp,
      GIT_CONFIG_NOSYSTEM: '1',
    },
  })
  assert.equal(r.status, 0, r.stderr)
  if (r.stdout === '') return false
  const out = JSON.parse(r.stdout) as { stopReason?: string }
  assert.match(String(out.stopReason), /waiting for a person/, `${name}: the guard stopped for another reason: ${r.stdout}`)
  return true
}

async function project(name: string): Promise<unknown> {
  const { text, c } = readCase(name)
  const { events, brokenLast } = parseEvents(text)
  const now = c.now ?? NOW
  const view = foldRecord(name, events)
  const statusFile = c.statusFile ?? null
  const status = Object.fromEntries(
    (['none', 'open', 'merged', 'closed'] as const).map((pr) => [
      pr,
      computeStatus({
        now,
        statusFile,
        events,
        lockHeld: c.lockHeld ?? false,
        answers: new Set(c.answers ?? []),
        pr,
        taskId: name,
        answerChoices: c.answerChoices,
        queued: c.queued ?? false,
        taskMinutes: c.taskMinutes ?? 60,
      }),
    ]),
  )
  const req = c.request ?? null
  const summary = (specTitle: string | null, fallbackTitle: string | null) =>
    progressSummary(BAKE_GRAPH, view, { project: PROJECT, skill: 'bake', specTitle, fallbackTitle })
  const specTitle = c.specTitle ?? 'Spec title'
  const reqTitle = typeof req?.title === 'string' ? req.title : null

  const { tmp, bakeHome } = home(name, text, c)
  const saved = process.env.BAKE_HOME
  let branch: Record<string, string | null>
  let stopped: boolean
  try {
    process.env.BAKE_HOME = bakeHome
    const p = { key: PROJECT } as unknown as Project
    const request = req as TaskRequest | null
    branch = {
      withRequest: await branchOf(p, name, request),
      withoutRequest: await branchOf(p, name, null),
      withoutRequestFromEvents: await branchOf(p, name, null, projectRecord(name, events)),
    }
    stopped = stoppedThroughGuard(name, tmp, bakeHome)
  } finally {
    if (saved === undefined) delete process.env.BAKE_HOME
    else process.env.BAKE_HOME = saved
    fs.rmSync(tmp, { recursive: true, force: true })
  }

  return {
    parse: { count: events.length, brokenLast },
    view,
    lastSession: lastSession(events as TaskEvent[]),
    stoppedSinceStart: stopped,
    status,
    needsCleanup: { atNow: needsCleanup(view, now), hourAfterLastLine: needsCleanup(view, view.updatedAt + HOUR) },
    taskListRow: { withCase: taskListRow(name, view, statusFile, req), bare: taskListRow(name, view, null, null) },
    progressSummary: {
      summary: summary(specTitle, reqTitle),
      titles: {
        specAndRequest: summary(specTitle, reqTitle).title,
        requestOnly: summary(null, reqTitle).title,
        noneGiven: summary(null, null).title,
        emptySpecTitle: summary('', reqTitle).title,
      },
    },
    branchOf: branch,
  }
}

const names = fs.readdirSync(CASES).filter((n) => fs.statSync(path.join(CASES, n)).isDirectory()).sort()

test('record golden: every case has an expected file and every expected file a case', () => {
  if (UPDATE) return
  const expected = fs.readdirSync(EXPECTED).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort()
  assert.deepEqual(expected, names)
})

for (const name of names) {
  test(`record golden: ${name}`, async () => {
    const got = JSON.stringify(await project(name), null, 2) + '\n'
    assert.ok(!got.includes(os.tmpdir()) && !got.includes(ROOT) && !got.includes(os.homedir()), `${name}: a machine path leaked into the result`)
    const file = path.join(EXPECTED, `${name}.json`)
    if (UPDATE) {
      fs.mkdirSync(EXPECTED, { recursive: true })
      fs.writeFileSync(file, got)
      return
    }
    assert.equal(got, fs.readFileSync(file, 'utf8'))
  })
}
