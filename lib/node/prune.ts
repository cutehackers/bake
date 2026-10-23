// D44 automatic cleanup: regenerable files only, once a day from tick. Records (*.jsonl, reviews/,
// archive/) and the person's decisions are never touched here, and neither are queue/ and answers/ (D7).

import fs from 'node:fs'
import path from 'node:path'
import type { ProjectDirs } from './home.ts'
import { readJson, writeJsonAtomic } from './fsx.ts'

const DAY = 86_400_000

export const PRUNE = {
  everyMs: DAY,
  stateDays: 7,
  verifyDays: 30,
  tickLogMax: 1024 * 1024,
  tickLogKeep: 256 * 1024,
}

export interface PruneRecord {
  at: string
  state: number
  verify: number
  tick_log_bytes: number
}

// Due when prune.json is missing, broken, or older than a day.
export function pruneDue(dirs: ProjectDirs, now: number): boolean {
  const at = Date.parse(readJson<PruneRecord>(dirs.prune)?.at ?? '')
  return !Number.isFinite(at) || now - at >= PRUNE.everyMs
}

function entries(dir: string): string[] {
  try {
    return fs.readdirSync(dir)
  } catch {
    return []
  }
}

// Newest mtime of a file, or of a folder and the files directly in it.
function lastModified(p: string): number {
  const st = fs.statSync(p)
  if (!st.isDirectory()) return st.mtimeMs
  let t = st.mtimeMs
  for (const f of entries(p)) {
    try {
      t = Math.max(t, fs.statSync(path.join(p, f)).mtimeMs)
    } catch {
      // gone meanwhile
    }
  }
  return t
}

// Removes what is older than `days`; a file it cannot read or remove is left for the next day.
function removeOlder(dir: string, names: string[], now: number, days: number): number {
  let n = 0
  for (const name of names) {
    const p = path.join(dir, name)
    try {
      if (now - lastModified(p) <= days * DAY) continue
      fs.rmSync(p, { recursive: true, force: true })
      n++
    } catch {
      // skipped
    }
  }
  return n
}

// state/<session-id>.json and .asks/ after 7 days; verify/<sha>.json after 30 days unless `keepShas`
// names it (the branch HEAD of a task not yet archived). keepShas null: those HEADs are unknown, so
// verify/ is left alone.
export function pruneFiles(dirs: ProjectDirs, now: number, keepShas: Set<string> | null): { state: number; verify: number } {
  const state = removeOlder(dirs.state, entries(dirs.state).filter((f) => f.endsWith('.json') || f.endsWith('.asks')), now, PRUNE.stateDays)
  if (!keepShas) return { state, verify: 0 }
  const verifyNames = entries(dirs.verify).filter((f) => f.endsWith('.json') && !keepShas.has(f.slice(0, -'.json'.length)))
  return { state, verify: removeOlder(dirs.verify, verifyNames, now, PRUNE.verifyDays) }
}

// Over 1MB, keeps the last 256KB in the same file, so launchd keeps writing to it. Returns bytes removed.
export function trimTickLog(file: string): number {
  let fd: number
  try {
    fd = fs.openSync(file, 'r+')
  } catch {
    return 0
  }
  try {
    const size = fs.fstatSync(fd).size
    if (size <= PRUNE.tickLogMax) return 0
    const tail = Buffer.alloc(PRUNE.tickLogKeep)
    const read = fs.readSync(fd, tail, 0, tail.length, size - tail.length)
    fs.writeSync(fd, tail, 0, read, 0)
    fs.ftruncateSync(fd, read)
    return size - read
  } finally {
    fs.closeSync(fd)
  }
}

export function writePruneRecord(dirs: ProjectDirs, rec: PruneRecord): void {
  writeJsonAtomic(dirs.prune, rec)
}
