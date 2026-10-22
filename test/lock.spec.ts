import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { acquire, isLocked, FLOCK, readFirstLine } from '../lib/node/lock.ts'

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bake-lock-'))

test('acquire holds until release; isLocked sees it', async () => {
  const f = path.join(tmp(), 'a.lock')
  assert.equal(isLocked(f), false)
  const h = await acquire(f, 0)
  assert.ok(h)
  assert.equal(isLocked(f), true)
  assert.equal(await acquire(f, 0), null)
  h!.release()
  await new Promise((r) => setTimeout(r, 200))
  assert.equal(isLocked(f), false)
})

test('run-fd: the exec child keeps the lock after the runner closes its fd (§8.1)', async () => {
  const f = path.join(tmp(), 'run.lock')
  const fd = fs.openSync(f, 'a')
  const child = spawn('perl', [FLOCK, 'run-fd', '3', '5', '--', 'sleep', '1.5'], { stdio: ['pipe', 'pipe', 'ignore', fd] })
  assert.equal(await readFirstLine(child, 5000), 'LOCKED')
  child.stdin!.write('GO\n')
  fs.closeSync(fd)
  await new Promise((r) => setTimeout(r, 300))
  // Runner fd closed, `sleep` (the exec'd child) still holds it.
  assert.equal(isLocked(f), true)
  await new Promise<void>((r) => child.on('exit', () => r()))
  assert.equal(isLocked(f), false)
})

test('run-fd: the runner alone also keeps the lock after the child exits', async () => {
  const f = path.join(tmp(), 'run2.lock')
  const fd = fs.openSync(f, 'a')
  const child = spawn('perl', [FLOCK, 'run-fd', '3', '5', '--', 'true'], { stdio: ['pipe', 'pipe', 'ignore', fd] })
  assert.equal(await readFirstLine(child, 5000), 'LOCKED')
  child.stdin!.write('GO\n')
  await new Promise<void>((r) => child.on('exit', () => r()))
  assert.equal(isLocked(f), true)
  fs.closeSync(fd)
  assert.equal(isLocked(f), false)
})

test('run-fd times out when the lock is taken', async () => {
  const f = path.join(tmp(), 'run3.lock')
  const h = await acquire(f, 0)
  const fd = fs.openSync(f, 'a')
  const child = spawn('perl', [FLOCK, 'run-fd', '3', '0.3', '--', 'true'], { stdio: ['pipe', 'pipe', 'ignore', fd] })
  assert.equal(await readFirstLine(child, 5000), 'TIMEOUT')
  fs.closeSync(fd)
  h!.release()
})
