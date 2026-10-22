// File helpers with the write rules of D20 and §8: append-only JSONL lines, atomic replace for
// single-writer state files, write-once files for inbox items and answers.

import fs from 'node:fs'
import path from 'node:path'

export function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true })
}

// One write(2) per line on an O_APPEND fd; lines stay whole when shorter than PIPE_BUF (§9).
export function appendJsonl(file: string, value: unknown): void {
  ensureDir(path.dirname(file))
  const line = JSON.stringify(value) + '\n'
  const fd = fs.openSync(file, 'a')
  try {
    fs.writeSync(fd, line)
  } finally {
    fs.closeSync(fd)
  }
}

export function readJsonl<T>(file: string): T[] {
  let text: string
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch {
    return []
  }
  const out: T[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      out.push(JSON.parse(line) as T)
    } catch {
      // Broken lines are skipped (§8).
    }
  }
  return out
}

export function writeJsonAtomic(file: string, value: unknown): void {
  ensureDir(path.dirname(file))
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n')
  fs.renameSync(tmp, file)
}

export function writeTextAtomic(file: string, text: string): void {
  ensureDir(path.dirname(file))
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, text)
  fs.renameSync(tmp, file)
}

// Creates the file only if it does not exist. Returns false when it already existed.
export function writeOnce(file: string, text: string): boolean {
  ensureDir(path.dirname(file))
  try {
    fs.writeFileSync(file, text, { flag: 'wx' })
    return true
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') return false
    throw e
  }
}

export function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T
  } catch {
    return null
  }
}

export function listFiles(dir: string, ext = '.json'): string[] {
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(ext) && !f.endsWith('.tmp'))
      .sort()
      .map((f) => path.join(dir, f))
  } catch {
    return []
  }
}

export function listDirs(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort()
  } catch {
    return []
  }
}

export function exists(p: string): boolean {
  try {
    fs.accessSync(p)
    return true
  } catch {
    return false
  }
}

export function mtimeMs(p: string): number {
  try {
    return fs.statSync(p).mtimeMs
  } catch {
    return 0
  }
}
