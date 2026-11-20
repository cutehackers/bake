// D111: an interactive gate answer becomes the bake command that records it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gateApprovals } from '../lib/approval.ts'

const q = (header: string, question: string, options: string[]) => ({ header, question, options: options.map((label) => ({ label })) })

test('D111: an approved spec gate marks the held task spec approved; Revise does nothing', () => {
  const spec = q('Spec gate', 'Approve the spec?', ['Approve (Recommended)', 'Revise'])
  assert.deepEqual(gateApprovals({ questions: [spec], answers: { 'Approve the spec?': 'Approve (Recommended)' } }, { specId: 'S1' }), [['spec', 'mark', 'S1', 'approved']])
  assert.deepEqual(gateApprovals({ questions: [spec], answers: { 'Approve the spec?': 'Revise' } }, { specId: 'S1' }), [])
  assert.deepEqual(gateApprovals({ questions: [spec], answers: { 'Approve the spec?': 'Approve (Recommended)' } }, { specId: null }), [])
  // Another header is not a gate bake records.
  assert.deepEqual(gateApprovals({ questions: [q('Slice', 'Approve the slices?', ['Approve'])], answers: { 'Approve the slices?': 'Approve' } }, { specId: 'S1' }), [])
})

test('D111: the adapter gate becomes one bake adapter approve', () => {
  const qs = [
    q('Verify command', 'Does `npm test` run the tests?', ['Yes (Recommended)', 'No']),
    q('Spec location', 'Where do specs go?', ['User (Recommended)', 'Project']),
    q('Unattended runs', 'Turn on unattended runs?', ['Not now (Recommended)', 'Turn on']),
  ]
  const ask = (a: string[]) => ({ questions: qs, answers: { [qs[0].question]: a[0], [qs[1].question]: a[1], [qs[2].question]: a[2] } })
  assert.deepEqual(gateApprovals(ask(['Yes (Recommended)', 'User (Recommended)', 'Not now (Recommended)']), { specId: null }), [['adapter', 'approve', '--verify', '--specs', 'user']])
  assert.deepEqual(gateApprovals(ask(['make check', 'Project', 'Turn on']), { specId: null }), [['adapter', 'approve', '--verify-command', 'make check', '--specs', 'project', '--unattended']])
  assert.deepEqual(gateApprovals(ask(['No', 'Adopt the layout (Recommended)', 'Not now']), { specId: null }), [['adapter', 'approve']])
})
