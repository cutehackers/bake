import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STALE_MS, foldRecord, isOpen, needsCleanup, seedState } from '../lib/record/fold.ts'
import { computeStatus } from '../lib/record/status.ts'
import { parseEvents } from '../lib/record/fold.ts'
import type { StatusInput } from '../lib/record/status.ts'
import type { TaskEvent } from '../lib/record/fold.ts'

const A = 'aaaaaaaa-1111-2222-3333-444444444444'
const B = 'bbbbbbbb-1111-2222-3333-444444444444'
const ID = '20261023-add-subtract-1a2b'

const created: TaskEvent = { type: 'created', at: 1000, mode: 'interactive', title: 'add subtract', project: 'demo' }
const stageLine = (at: number, session_id: string, stage: 'intake' | 'triage' | 'spec-review' | 'implement', done: ('intake' | 'triage' | 'spec' | 'spec-review')[], waiting = false): TaskEvent => ({
  type: 'stage',
  at,
  session_id,
  stage,
  route: 'design-first',
  done,
  waiting,
  uncertain: false,
  actor: null,
})

test('an interactive record folds to its title, mode, holder, last stage and spec', () => {
  const v = foldRecord(ID, [
    created,
    { type: 'bound', at: 1001, session_id: A },
    stageLine(1002, A, 'intake', []),
    { type: 'spec', at: 1003, spec_id: '2026-10-23-add-subtract' },
    stageLine(1004, A, 'spec-review', ['intake', 'triage', 'spec'], true),
  ])
  assert.equal(v.id, ID)
  assert.equal(v.title, 'add subtract')
  assert.equal(v.mode, 'interactive')
  assert.equal(v.holder, A)
  assert.equal(v.specId, '2026-10-23-add-subtract')
  assert.equal(v.ended, null)
  assert.equal(v.updatedAt, 1004)
  assert.equal(v.state?.stage, 'spec-review')
  assert.equal(v.state?.session_id, A)
  assert.equal(v.state?.project, 'demo')
  assert.equal(v.state?.waiting, true)
  assert.deepEqual(v.state?.done, ['intake', 'triage', 'spec'])
  assert.equal(isOpen(v), true)
})

test('the holding session is the last bound one', () => {
  const v = foldRecord(ID, [
    created,
    { type: 'bound', at: 1001, session_id: A },
    stageLine(1002, A, 'spec-review', ['intake']),
    { type: 'bound', at: 1003, session_id: B },
    stageLine(1004, B, 'implement', ['intake', 'spec-review']),
  ])
  assert.equal(v.holder, B)
  assert.equal(v.state?.stage, 'implement')
  assert.equal(v.state?.session_id, B)
})

test('unbound by the holding session leaves no holder; unbound by another session does not', () => {
  const base: TaskEvent[] = [created, { type: 'bound', at: 1001, session_id: A }, { type: 'bound', at: 1002, session_id: B }]
  assert.equal(foldRecord(ID, [...base, { type: 'unbound', at: 1003, session_id: B, reason: 'unbind' }]).holder, null)
  assert.equal(foldRecord(ID, [...base, { type: 'unbound', at: 1003, session_id: A, reason: 'reset' }]).holder, B)
  // Binding again after unbinding holds again.
  const again = foldRecord(ID, [...base, { type: 'unbound', at: 1003, session_id: B, reason: 'unbind' }, { type: 'bound', at: 1004, session_id: A }])
  assert.equal(again.holder, A)
  // A record without bound lines (unattended) has no holder.
  assert.equal(foldRecord(ID, [{ type: 'started', at: 1, session_id: A }]).holder, null)
})

test('an ended record is not open and keeps its last stage and PR', () => {
  const v = foldRecord(ID, [
    created,
    { type: 'bound', at: 1001, session_id: A },
    stageLine(1002, A, 'implement', ['intake']),
    { type: 'pushed', at: 1003, branch: 'bake/add-subtract' },
    { type: 'pr', at: 1004, url: 'https://github.com/acme/tool/pull/7' },
    { type: 'ended', at: 1005, reason: 'pr', branch: 'bake/add-subtract', pr: 'https://github.com/acme/tool/pull/7' },
  ])
  assert.deepEqual(v.ended, { reason: 'pr', pr: 'https://github.com/acme/tool/pull/7' })
  assert.equal(isOpen(v), false)
  assert.equal(v.state?.stage, 'implement')
  const abandoned = foldRecord(ID, [created, { type: 'ended', at: 1002, reason: 'abandoned' }])
  assert.deepEqual(abandoned.ended, { reason: 'abandoned' })
  assert.equal(isOpen(abandoned), false)
})

test('a broken last line is skipped', () => {
  const text = [created, { type: 'bound', at: 1001, session_id: A }, stageLine(1002, A, 'triage', ['intake'])].map((e) => JSON.stringify(e)).join('\n') + '\n{"type":"stage","at":10'
  const { events, brokenLast } = parseEvents(text)
  assert.equal(brokenLast, true)
  const v = foldRecord(ID, events)
  assert.equal(v.state?.stage, 'triage')
  assert.equal(v.holder, A)
  assert.equal(v.updatedAt, 1002)
})

test('lines missing their fields are ignored, not trusted', () => {
  const v = foldRecord(ID, [
    created,
    { type: 'bound', at: 1001, session_id: A },
    { type: 'bound', at: 1002 } as unknown as TaskEvent,
    { type: 'stage', at: 1003, session_id: A, stage: 'not-a-stage' } as unknown as TaskEvent,
  ])
  assert.equal(v.holder, A)
  assert.equal(v.state, null)
})

test('an old record is still open: there is no time rule (결정10)', () => {
  const v = foldRecord(ID, [{ ...created, at: 1 }, { type: 'bound', at: 2, session_id: A }])
  assert.equal(isOpen(v), true)
  assert.equal(v.updatedAt, 2)
  // Empty record: open, unattended, nothing known.
  const empty = foldRecord(ID, [])
  assert.equal(empty.mode, 'unattended')
  assert.equal(empty.title, null)
  assert.equal(empty.state, null)
  assert.equal(empty.updatedAt, 0)
  assert.equal(isOpen(empty), true)
})

test('seedState starts the receiving session at the record\'s last stage, not waiting', () => {
  const v = foldRecord(ID, [created, { type: 'bound', at: 1001, session_id: A }, stageLine(1002, A, 'spec-review', ['intake', 'triage', 'spec'], true)])
  const s = seedState(v, B, 'demo', 5000)
  assert.equal(s.session_id, B)
  assert.equal(s.project, 'demo')
  assert.equal(s.stage, 'spec-review')
  assert.equal(s.route, 'design-first')
  assert.deepEqual(s.done, ['intake', 'triage', 'spec'])
  assert.equal(s.waiting, false)
  assert.equal(s.updated_at, 5000)
  assert.equal(s.v, 1)
  // The seeded done list is a copy.
  s.done.push('implement')
  assert.deepEqual(v.state?.done, ['intake', 'triage', 'spec'])
  // No stage line yet: an empty state for this session.
  const fresh = seedState(foldRecord(ID, [created]), B, 'demo', 5000)
  assert.equal(fresh.stage, null)
  assert.equal(fresh.session_id, B)
  assert.deepEqual(fresh.done, [])
})

test('computeStatus ignores the new lines: an unattended record decides the same with or without them', () => {
  const input = (events: TaskEvent[]): StatusInput => ({ now: 10_000, statusFile: null, events, lockHeld: true, answers: new Set(), pr: 'none', queued: true, taskMinutes: 60 })
  const plain: TaskEvent[] = [{ type: 'started', at: 1000, session_id: A }]
  const withLines: TaskEvent[] = [
    { type: 'started', at: 1000, session_id: A },
    { type: 'bound', at: 1001, session_id: A },
    stageLine(1002, A, 'implement', ['intake']),
    { type: 'spec', at: 1003, spec_id: 's' },
    { type: 'unbound', at: 1004, session_id: A, reason: 'reset' },
  ]
  assert.deepEqual(computeStatus(input(withLines)), computeStatus(input(plain)))
})

test('artifact lines fill specPath and tasksDir from the last line of each kind (D68, A-6)', () => {
  const v = foldRecord(ID, [
    created,
    { type: 'bound', at: 1001, session_id: A },
    { type: 'artifact', at: 1002, kind: 'spec', path: 'docs/specs/old/spec.md' },
    { type: 'artifact', at: 1003, kind: 'tasks', path: 'docs/specs/old/tasks' },
    { type: 'artifact', at: 1004, kind: 'spec', path: 'docs/specs/new/spec.md' },
  ])
  assert.equal(v.specPath, 'docs/specs/new/spec.md')
  assert.equal(v.tasksDir, 'docs/specs/old/tasks')
  assert.equal(v.updatedAt, 1004)
  const none = foldRecord(ID, [created])
  assert.equal(none.specPath, null)
  assert.equal(none.tasksDir, null)
})

test('artifact lines without a path or with an unknown kind are ignored (A-6)', () => {
  const v = foldRecord(ID, [
    created,
    { type: 'artifact', at: 1002, kind: 'spec', path: 'docs/specs/a/spec.md' },
    { type: 'artifact', at: 1003, kind: 'spec' } as unknown as TaskEvent,
    { type: 'artifact', at: 1004, kind: 'spec', path: '' } as unknown as TaskEvent,
    { type: 'artifact', at: 1005, kind: 'tasks' } as unknown as TaskEvent,
    { type: 'artifact', at: 1006, kind: 'other', path: 'x' } as unknown as TaskEvent,
  ])
  assert.equal(v.specPath, 'docs/specs/a/spec.md')
  assert.equal(v.tasksDir, null)
})

const HOUR = 60 * 60_000

test('STALE_MS is 12 hours (D71)', () => {
  assert.equal(STALE_MS, 12 * HOUR)
})

test('needsCleanup: open, no push or PR, last line older than 12 hours (D71, A-12)', () => {
  const t0 = 1_000_000
  // Stopped at implement and stopped at triage: both are flagged, the stage is not looked at.
  const atImplement = foldRecord(ID, [{ ...created, at: t0 }, { type: 'bound', at: t0, session_id: A }, stageLine(t0, A, 'implement', ['intake'])])
  const atTriage = foldRecord(ID, [{ ...created, at: t0 }, stageLine(t0, A, 'triage', ['intake'])])
  assert.equal(needsCleanup(atImplement, t0 + 12 * HOUR + 1), true)
  assert.equal(needsCleanup(atTriage, t0 + 12 * HOUR + 1), true)
  // Within 12 hours (and exactly 12 hours) it is not flagged.
  assert.equal(needsCleanup(atImplement, t0 + 12 * HOUR), false)
  assert.equal(needsCleanup(atImplement, t0 + HOUR), false)
  // A custom staleMs is used.
  assert.equal(needsCleanup(atImplement, t0 + HOUR + 1, HOUR), true)
})

test('needsCleanup is false when the task is closed, pushed or has a PR (A-12)', () => {
  const t0 = 1_000_000
  const late = t0 + 24 * HOUR
  const closed = foldRecord(ID, [{ ...created, at: t0 }, { type: 'ended', at: t0, reason: 'abandoned' }])
  assert.equal(needsCleanup(closed, late), false)
  const withPr = foldRecord(ID, [{ ...created, at: t0 }, { type: 'pr', at: t0, url: 'https://github.com/acme/tool/pull/7' }])
  assert.equal(needsCleanup(withPr, late), false)
  const pushed = foldRecord(ID, [{ ...created, at: t0 }, { type: 'pushed', at: t0, branch: 'bake/x' }])
  assert.equal(needsCleanup(pushed, late), false)
})

test('task-files lines fold into taskFiles: last total, done names without duplicates (A-1, A111)', () => {
  const v = foldRecord(ID, [
    created,
    { type: 'task-files', at: 1001, total: 3 },
    { type: 'task-files', at: 1002, total: 3, done: '1-a.md' },
    { type: 'task-files', at: 1003, total: 4, done: '2-b.md' },
    { type: 'task-files', at: 1004, total: 4, done: '1-a.md' },
  ])
  assert.deepEqual(v.taskFiles, { total: 4, done: ['1-a.md', '2-b.md'] })
  assert.equal(v.updatedAt, 1004)
  assert.equal(foldRecord(ID, [created]).taskFiles, null)
})

test('task-files lines without a numeric total are ignored, an empty done is not a name (A-1)', () => {
  const v = foldRecord(ID, [
    created,
    { type: 'task-files', at: 1001, total: 'x', done: '1-a.md' } as unknown as TaskEvent,
    { type: 'task-files', at: 1002, total: 2, done: '' } as unknown as TaskEvent,
  ])
  assert.deepEqual(v.taskFiles, { total: 2, done: [] })
  assert.equal(foldRecord(ID, [created, { type: 'task-files', at: 1, done: '1-a.md' } as unknown as TaskEvent]).taskFiles, null)
})

// A3 (spec 2026-11-24-pane-workflow-docs D3, F1): the `spec` line's `repo` is the worktree root it was made in.
test('A3: foldRecord reads repo from the spec line into view.repo; an old spec line leaves it null', () => {
  const withRepo = { type: 'spec', at: 1003, spec_id: '2026-10-23-add-subtract', repo: '/work/tool-wt' } as TaskEvent
  const v = foldRecord(ID, [created, withRepo])
  assert.equal(v.specId, '2026-10-23-add-subtract')
  assert.equal(v.repo, '/work/tool-wt')
  const old = foldRecord(ID, [created, { type: 'spec', at: 1003, spec_id: '2026-10-23-add-subtract' }])
  assert.equal(old.specId, '2026-10-23-add-subtract')
  assert.equal(old.repo, null)
  assert.equal(foldRecord(ID, [created]).repo, null)
  // The repo belongs to its spec line: a later spec line without one leaves no repo.
  assert.equal(foldRecord(ID, [created, withRepo, { type: 'spec', at: 1004, spec_id: '2026-10-24-other' }]).repo, null)
  // A non-text repo is ignored.
  assert.equal(foldRecord(ID, [created, { type: 'spec', at: 1, spec_id: 's', repo: 3 } as unknown as TaskEvent]).repo, null)
})
