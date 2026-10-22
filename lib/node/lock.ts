// flock(2) locks (D7, §8.1) through bin/flock.pl. macOS ships no flock(1) and node has no flock
// API; perl is part of macOS. A lock lives as long as any fd on its open file description, so a
// child that inherits the fd keeps the lock after the parent dies.

import { spawn, spawnSync } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import path from 'node:path'
import { BAKE_ROOT } from './home.ts'
import { ensureDir } from './fsx.ts'

export const FLOCK = path.join(BAKE_ROOT, 'bin', 'flock.pl')

// Non-blocking try that releases at once (§8.1 lock check). True when someone else holds the lock.
export function isLocked(file: string): boolean {
  ensureDir(path.dirname(file))
  const r = spawnSync('perl', [FLOCK, 'try', file], { encoding: 'utf8' })
  return r.status === 1
}

export interface Held {
  release: () => void
}

// Takes the lock, waiting up to waitSec (0 = do not wait). Null when it was not taken.
export async function acquire(file: string, waitSec: number): Promise<Held | null> {
  ensureDir(path.dirname(file))
  const child = spawn('perl', [FLOCK, 'hold', file, String(waitSec)], { stdio: ['pipe', 'pipe', 'ignore'] })
  const line = await readFirstLine(child, waitSec * 1000 + 10_000)
  if (line !== 'LOCKED') {
    child.kill()
    return null
  }
  return {
    release: () => {
      child.stdin?.end()
      child.kill()
    },
  }
}

export async function withLock<T>(file: string, waitSec: number, fn: () => Promise<T> | T): Promise<T | null> {
  const held = await acquire(file, waitSec)
  if (!held) return null
  try {
    return await fn()
  } finally {
    held.release()
  }
}

export function readFirstLine(child: ChildProcess, timeoutMs: number): Promise<string | null> {
  return new Promise((resolve) => {
    let buf = ''
    let settled = false
    const done = (v: string | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      child.stdout?.off('data', onData)
      resolve(v)
    }
    const onData = (d: Buffer | string) => {
      buf += d.toString()
      if (buf.includes('\n')) done(buf.split('\n')[0].trim())
    }
    const timer = setTimeout(() => done(null), timeoutMs)
    child.stdout?.on('data', onData)
    child.on('exit', () => done(buf.trim() || null))
  })
}
