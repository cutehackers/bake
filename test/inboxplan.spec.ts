// D108: one rule for how each inbox item is answered, shared by the factory floor and /bake-retro.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answerArgs, itemPlan } from '../lib/inboxplan.ts'
import type { PlanItem } from '../lib/inboxplan.ts'

const it = (kind: string, more: Partial<PlanItem> = {}): PlanItem => ({ id: `${kind}-1`, project: 'p', kind, title: 't', body: '', task_id: null, ...more })

test('D108: a gate asks its questions; the (Recommended) option is recommended, else the first', () => {
  const plan = itemPlan(it('gate', { questions: [{ question: 'Approve the spec?', options: ['Revise', 'Approve (Recommended)'] }] }))
  assert.deepEqual(plan.questions, [{ question: 'Approve the spec?', options: ['Revise', 'Approve (Recommended)'], recommended: 'Approve (Recommended)' }])
  assert.deepEqual(plan.actions, [])
  assert.deepEqual(answerArgs(it('gate'), { 'Approve the spec?': 'Approve (Recommended)' }), ['answer', 'gate-1', '--project', 'p', '--choice', 'Approve the spec?=Approve (Recommended)'])
  const plain = itemPlan(it('idle-task', { questions: [{ question: 'Is x finished?', options: ['Finished', 'Keep open'] }] }))
  assert.equal(plain.questions[0].recommended, 'Finished')
})

test('D108: improvement accept or reject follows the title; the reason is the evaluation', () => {
  const ready = itemPlan(it('improvement', { title: 'improvement ready: x', body: 'skills/a.md\n{"pass":3}\nwhy\nAccept with: bake improve accept c-1', details: { candidate: 'c-1' } }))
  assert.deepEqual(ready.actions.map((a) => [a.label, a.args, a.recommended]), [
    ['Accept', ['improve', 'accept', 'c-1', '--project', 'p'], true],
    ['Reject', ['improve', 'reject', 'c-1', '--project', 'p'], false],
  ])
  assert.equal(ready.reason, '{"pass":3}')
  const none = itemPlan(it('improvement', { title: 'no improvement: x', body: 'Accept with: bake improve accept c-2\nReject with: bake improve reject c-2' }))
  assert.deepEqual(none.actions.find((a) => a.recommended)?.args, ['improve', 'reject', 'c-2', '--project', 'p'])
})

test('D108: rollback, gate-reduction, proposals, pr-ready and status items', () => {
  const rb = itemPlan(it('rollback', { id: 'rollback-c-1', title: 'roll back c-1: rework_rate', body: 'Revert with: bake improve rollback c-1 (git revert abc)' }))
  assert.deepEqual(rb.actions.map((a) => [a.label, a.args, a.recommended]), [
    ['Roll back', ['improve', 'rollback', 'c-1', '--project', 'p'], true],
    ['Keep', ['answer', 'rollback-c-1', '--project', 'p', '--text', 'keep'], false],
  ])
  assert.equal(rb.reason, 'rework_rate')
  const gr = itemPlan(it('gate-reduction', { body: '5 of 5 approved\nApply with: bake gates accept triage' }))
  assert.deepEqual(gr.actions.map((a) => [a.label, a.args, a.recommended]), [
    ['Accept', ['gates', 'accept', 'triage', '--project', 'p'], true],
    ['Not now', null, false],
  ])
  assert.equal(gr.reason, '5 of 5 approved')
  const pp = itemPlan(it('project-proposal', { body: 'https://github.com/o/r/pull/3\nReady for review and merge are yours (D33).' }))
  assert.deepEqual(pp.actions.map((a) => [a.label, a.link ?? null, a.recommended]), [
    ['Open', 'https://github.com/o/r/pull/3', false],
    ['Done', null, true],
  ])
  const pr = itemPlan(it('pr-ready', { details: { url: 'https://github.com/o/r/pull/9' }, body: 'https://github.com/o/r/pull/9' }))
  assert.deepEqual(pr.actions.map((a) => [a.label, a.link ?? null, a.recommended]), [
    ['Open PR', 'https://github.com/o/r/pull/9', true],
    ['Done', null, false],
  ])
  const failed = itemPlan(it('failed', { body: 'Dispatch bake-reviewer first.\nmore' }))
  assert.deepEqual(failed.actions.map((a) => [a.label, a.args, a.recommended]), [['Dismiss', ['answer', 'failed-1', '--project', 'p', '--text', 'dismissed'], true]])
  assert.equal(failed.reason, 'Dispatch bake-reviewer first.')
  const withTask = itemPlan(it('interactive', { task_id: 'T1' }))
  assert.deepEqual(withTask.actions.map((a) => [a.label, a.args, a.recommended, a.mac]), [['Open in Terminal', ['open', 'T1', '--terminal', '--project', 'p'], true, true]])
})
