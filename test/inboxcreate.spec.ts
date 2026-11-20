// D103: writing a status item closes the older open item with the same kind, branch and cause.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.BAKE_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-create-'))
process.env.BAKE_NO_NOTIFY = '1'
const { createItem, openItems, readAnswer } = await import('../lib/node/inbox.ts')

test('D103: the same failure on the same branch is open once; another failure stays', () => {
  const a = createItem('p', { kind: 'failed', task_id: null, title: 'gh pr create failed for feat/a', body: '', branch: 'feat/a', created_by: 't' })!
  const other = createItem('p', { kind: 'failed', task_id: null, title: 'no bake-reviewer Ready record for 16a2feff', body: '', branch: 'feat/a', created_by: 't' })!
  const b = createItem('p', { kind: 'failed', task_id: null, title: 'gh pr create failed for feat/a', body: '', branch: 'feat/a', created_by: 't' })!
  assert.equal(b.cause, 'gh pr create failed for {branch}')
  assert.deepEqual([readAnswer('p', a.id)?.closed_by, readAnswer('p', a.id)?.reason], ['tick', 'superseded'])
  assert.deepEqual(openItems('p').map((i) => i.id).sort(), [b.id, other.id].sort())
})
