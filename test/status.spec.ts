import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeStatus, LAUNCH_TIMEOUT_MS } from '../lib/record/status.ts'
import { parseEvents } from '../lib/record/fold.ts'
import type { StatusInput } from '../lib/record/status.ts'
import type { TaskEvent } from '../lib/record/fold.ts'

const base = (over: Partial<StatusInput> = {}): StatusInput => ({
  now: 10_000_000,
  statusFile: null,
  events: [],
  lockHeld: false,
  answers: new Set(),
  pr: 'none',
  queued: true,
  taskMinutes: 60,
  ...over,
})

const started = (at: number, extra: Partial<Extract<TaskEvent, { type: 'started' }>> = {}): TaskEvent => ({ type: 'started', at, session_id: 's', ...extra })

test('pending launches', () => {
  assert.deepEqual(computeStatus(base()), { status: 'pending', action: { kind: 'launch' } })
})

test('merged wins over everything', () => {
  const r = computeStatus(base({ pr: 'merged', events: [{ type: 'opened', at: 1 }], lockHeld: true }))
  assert.equal(r.status, 'merged')
})

test('launching waits, relaunches once after 2 minutes, then fails', () => {
  const now = 10_000_000
  const sf = { status: 'launching' as const, launched_at: now - 1000, launch_attempts: 1 }
  assert.equal(computeStatus(base({ statusFile: sf })).action.kind, 'wait')
  const late = { ...sf, launched_at: now - LAUNCH_TIMEOUT_MS - 1 }
  assert.deepEqual(computeStatus(base({ statusFile: late })).action, { kind: 'relaunch', attempts: 2, reason: 'new', answer_id: undefined })
  const second = { ...late, launch_attempts: 2 }
  assert.equal(computeStatus(base({ statusFile: second })).status, 'failed')
  assert.equal(computeStatus(base({ statusFile: second })).action.kind, 'fail-launch')
})

test('launching is above event rows: an old exited does not fail a fresh launch', () => {
  const now = 10_000_000
  const r = computeStatus(base({ statusFile: { status: 'launching', launched_at: now - 10, launch_attempts: 1 }, events: [started(1), { type: 'exited', at: 2, code: 1 }] }))
  assert.equal(r.status, 'launching')
})

test('once started after launch, events decide', () => {
  const now = 10_000_000
  const r = computeStatus(base({ statusFile: { status: 'launching', launched_at: now - 10 }, events: [started(now - 5)], lockHeld: true }))
  assert.equal(r.status, 'running')
})

test('opened makes it manual', () => {
  assert.equal(computeStatus(base({ events: [started(1), { type: 'opened', at: 2 }] })).status, 'manual')
})

test('needs_interactive after last started is interactive, even after exited', () => {
  const r = computeStatus(base({ events: [started(1), { type: 'needs_interactive', at: 2, item_id: 'i1' }, { type: 'exited', at: 3, code: 0 }] }))
  assert.deepEqual(r, { status: 'interactive', action: { kind: 'ensure-interactive-item', item_id: 'i1' } })
})

test('asked waits, then resumes once with a new answer, never twice', () => {
  const ev: TaskEvent[] = [started(1), { type: 'asked', at: 2, item_id: 'q1' }, { type: 'exited', at: 3, code: 0 }]
  assert.equal(computeStatus(base({ events: ev })).status, 'waiting')
  assert.deepEqual(computeStatus(base({ events: ev, answers: new Set(['q1']) })).action, { kind: 'resume', answer_id: 'q1' })
  // After resuming with q1 the new started carries answer_id; asking again with the same id is not resumable.
  const ev2: TaskEvent[] = [...ev, started(4, { answer_id: 'q1', reason: 'answer' }), { type: 'asked', at: 5, item_id: 'q1' }]
  assert.equal(computeStatus(base({ events: ev2, answers: new Set(['q1']) })).status, 'waiting')
})

test('an asked before the last started does not count', () => {
  const ev: TaskEvent[] = [started(1), { type: 'asked', at: 2, item_id: 'q1' }, started(3, { answer_id: 'q1' })]
  assert.equal(computeStatus(base({ events: ev, lockHeld: true })).status, 'running')
})

test('running with lock; over time; dead without lock; second death fails', () => {
  const now = 10_000_000
  assert.equal(computeStatus(base({ events: [started(now - 1000)], lockHeld: true })).action.kind, 'none')
  assert.equal(computeStatus(base({ events: [started(now - 61 * 60_000)], lockHeld: true })).action.kind, 'over-time')
  assert.deepEqual(computeStatus(base({ events: [started(1)] })), { status: 'dead', action: { kind: 'resume-dead' } })
  assert.equal(computeStatus(base({ events: [started(1), started(2, { reason: 'dead' })] })).status, 'failed')
})

test('exit 0 with open PR is done; without PR failed; non-zero failed', () => {
  const ev: TaskEvent[] = [started(1), { type: 'exited', at: 2, code: 0 }]
  assert.equal(computeStatus(base({ events: ev, pr: 'open' })).status, 'done')
  assert.equal(computeStatus(base({ events: ev })).status, 'failed')
  assert.equal(computeStatus(base({ events: [started(1), { type: 'exited', at: 2, code: 3 }] })).status, 'failed')
})

test('parseEvents skips broken lines and flags a broken last line', () => {
  const r = parseEvents('{"type":"started","at":1,"session_id":"s"}\nnot json\n{"type":"exited","at":2,"code":0}\n{"ty')
  assert.equal(r.events.length, 2)
  assert.equal(r.brokenLast, true)
  assert.equal(parseEvents('{"type":"opened","at":1}\n').brokenLast, false)
})

test('a relaunch keeps the answer it was for (A11 under a slow start)', () => {
  const now = 10_000_000
  const sf = { status: 'launching' as const, launched_at: now - LAUNCH_TIMEOUT_MS - 1, launch_attempts: 1, reason: 'answer' as const, answer_id: 'q1' }
  assert.deepEqual(computeStatus(base({ statusFile: sf })).action, { kind: 'relaunch', attempts: 2, reason: 'answer', answer_id: 'q1' })
})

test('a failed launch stays failed while the queue request still exists (§8)', () => {
  const r = computeStatus(base({ statusFile: { status: 'failed', launched_at: 5, launch_failed: true } }))
  assert.deepEqual(r, { status: 'failed', action: { kind: 'none' } })
  // A person can retry by relaunching; once it started, events decide again.
  const later = computeStatus(base({ statusFile: { status: 'failed', launched_at: 5, launch_failed: true }, events: [{ type: 'started', at: 6, session_id: 's' }], lockHeld: true }))
  assert.equal(later.status, 'running')
})

test('bake retry: events before the retry no longer decide (any failure)', () => {
  const ev: TaskEvent[] = [started(1), { type: 'exited', at: 2, code: 3 }, { type: 'retry', at: 3 }]
  assert.deepEqual(computeStatus(base({ events: ev })), { status: 'pending', action: { kind: 'launch' } })
  const dead: TaskEvent[] = [started(1), started(2, { reason: 'dead' }), { type: 'retry', at: 3 }]
  assert.equal(computeStatus(base({ events: dead })).status, 'pending')
})
