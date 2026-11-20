// D99–D101: which inbox items bake closes, and which items a person's command answers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { closeDecisions, itemBranch, itemsDecidedBy, prRef, refsToCheck } from '../lib/inboxclose.ts'
import type { ClosableItem } from '../lib/inboxclose.ts'

const item = (id: string, kind: string, title: string, at: string, more: Partial<ClosableItem> = {}): ClosableItem => ({ id, kind, title, created_at: at, ...more })

test('D101: the branch comes from the item, else from the titles bake wrote before D99', () => {
  assert.equal(itemBranch(item('a', 'push-gate', 'x', 't', { branch: 'feat/a' })), 'feat/a')
  assert.equal(itemBranch(item('a', 'push-gate', 'push gate found 4 finding(s) on feat/jh/x', 't')), 'feat/jh/x')
  assert.equal(itemBranch(item('a', 'verify-weak', 'not pushing feat/x: no test ran in this verification', 't')), 'feat/x')
  assert.equal(itemBranch(item('a', 'failed', 'gh pr create failed for bake/y', 't')), 'bake/y')
  assert.equal(itemBranch(item('a', 'failed', 'push of feat/z failed', 't')), 'feat/z')
  assert.equal(itemBranch(item('a', 'failed', 'bake-reviewer still requires changes on feat/r after 3 rounds', 't')), 'feat/r')
  assert.equal(itemBranch(item('a', 'failed', 'feat/w is waiting for a person after three review rounds', 't')), 'feat/w')
  // No branch in the title: the item stays.
  assert.equal(itemBranch(item('a', 'failed', 'no bake-reviewer Ready record for 16a2feff', 't')), null)
  assert.equal(itemBranch(item('a', 'failed', 'working tree is not clean', 't')), null)
  // A pr-ready item without a branch is asked about by its PR address.
  assert.equal(prRef(item('p', 'pr-ready', 'PR ready to merge: x', 't', { details: { url: 'https://github.com/a/b/pull/1' } })), 'https://github.com/a/b/pull/1')
})

test('D99 (2): an older item of the same kind and branch is superseded; other kinds and branches stay', () => {
  const items = [
    item('pg-1', 'push-gate', 'push gate found 1 finding(s) on feat/a', '2026-11-01T00:00:00Z'),
    item('pg-2', 'push-gate', 'push gate found 2 finding(s) on feat/a', '2026-11-02T00:00:00Z'),
    item('vw-1', 'verify-weak', 'not pushing feat/a: no test ran', '2026-11-01T00:00:00Z'),
    item('pg-3', 'push-gate', 'push gate found 1 finding(s) on feat/b', '2026-11-01T00:00:00Z'),
    item('f-1', 'failed', 'working tree is not clean', '2026-11-01T00:00:00Z'),
    item('f-2', 'failed', 'working tree is not clean', '2026-11-02T00:00:00Z'),
  ]
  assert.deepEqual(closeDecisions(items, {}), [{ id: 'pg-1', reason: 'superseded' }])
})

test('D99 (1): a merged or closed PR closes its status items; open, none and error leave them', () => {
  const items = [
    item('pr-1', 'pr-ready', 'PR ready to merge: x', '2026-11-01T00:00:00Z', { branch: 'feat/m' }),
    item('pg-1', 'push-gate', 'push gate found 1 finding(s) on feat/m', '2026-11-01T00:00:00Z'),
    item('pr-2', 'pr-ready', 'PR ready to merge: y', '2026-11-01T00:00:00Z', { details: { url: 'https://github.com/a/b/pull/2' } }),
    item('vw-1', 'verify-weak', 'not pushing feat/o: no test ran', '2026-11-01T00:00:00Z'),
    item('vw-2', 'verify-weak', 'not pushing feat/e: no test ran', '2026-11-01T00:00:00Z'),
    item('pm-1', 'promotion', 'promote x', '2026-11-01T00:00:00Z', { branch: 'feat/m' }),
  ]
  assert.deepEqual(refsToCheck(items), ['feat/e', 'feat/m', 'feat/o', 'https://github.com/a/b/pull/2'])
  const states = { 'feat/m': 'merged', 'https://github.com/a/b/pull/2': 'closed', 'feat/o': 'open', 'feat/e': 'error' } as const
  assert.deepEqual(closeDecisions(items, states), [
    { id: 'pg-1', reason: 'pr-merged' },
    { id: 'pr-1', reason: 'pr-merged' },
    { id: 'pr-2', reason: 'pr-closed' },
  ])
})

test('D100: a person command answers only the proposal items that name it', () => {
  const items = [
    item('gate-auto-approve-triage-2026-11-01', 'gate-reduction', 'auto-approve the triage gate', 't', { body: 'evidence\nApply with: bake gates accept triage' }),
    item('gate-revert-plan-2026-11-01', 'gate-reduction', 'stop auto-approving the plan gate', 't', { body: 'evidence\nApply with: bake gates revert plan' }),
    item('improvement-1', 'improvement', 'improvement ready: x', 't', { body: 'a\nAccept with: bake improve accept c-1\nReject with: bake improve reject c-1' }),
    item('improvement-2', 'improvement', 'improvement ready: y', 't', { body: 'Accept with: bake improve accept c-10' }),
    item('improvement-3', 'improvement', 'evaluation of c-1 stopped at the cost cap', 't', { body: 'Spent $1' }),
    item('improvement-4', 'improvement', 'z', 't', { details: { candidate: 'c-1' } }),
    item('rollback-c-1', 'rollback', 'roll back c-1: x', 't', { body: 'Revert with: bake improve rollback c-1 (git revert abc)' }),
  ]
  assert.deepEqual(itemsDecidedBy(items, { cmd: 'gates', action: 'accept', kind: 'triage' }), ['gate-auto-approve-triage-2026-11-01'])
  assert.deepEqual(itemsDecidedBy(items, { cmd: 'gates', action: 'accept', kind: 'plan' }), [])
  assert.deepEqual(itemsDecidedBy(items, { cmd: 'gates', action: 'revert', kind: 'plan' }), ['gate-revert-plan-2026-11-01'])
  assert.deepEqual(itemsDecidedBy(items, { cmd: 'improve', action: 'reject', id: 'c-1' }), ['improvement-1', 'improvement-3', 'improvement-4'])
  assert.deepEqual(itemsDecidedBy(items, { cmd: 'improve', action: 'rollback', id: 'c-1' }), ['rollback-c-1'])
})
