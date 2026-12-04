// spec 2026-11-24-arch-restructure D2, I8, F2, F7: one read interface for node and mod. node wraps `fs`
// (lib/node/reader.ts), mod wraps `$.fs`. "Read only when the mtime moved" lives in MtimeCache and nowhere else.
// No node built-ins here: mod loads this file.

import { validateAdapter } from './adapter.ts'
import { specTitle } from './record/docs.ts'
import { specFileCandidates } from './speclayout.ts'
import { parseRecord } from './record/record.ts'
import type { ParsedRecord, TaskRecord } from './record/record.ts'
import type { Adapter } from './types.ts'

export interface Reader {
  // The file's mtime in ms, or null when it is not there (or cannot be stat'ed).
  stat(path: string): Promise<number | null>
  // The file's text. Rejects when it cannot be read.
  read(path: string): Promise<string>
}

// Turns a file's text into a value. A throw counts as a read error.
export type Parse<T> = (text: string) => T

export interface Cached<T> {
  // The last value read, or null when the file is absent or was never read.
  value: T | null
  // The mtime `value` was read at, or null.
  mtime: number | null
  // True when this call read a new value or dropped the last one because the file is gone.
  changed: boolean
}

async function statOf(reader: Reader, path: string): Promise<number | null> {
  try {
    const m = await reader.stat(path)
    return typeof m === 'number' ? m : null
  } catch {
    return null
  }
}

// Per path: stat, and read and parse only when the mtime differs from the one last read. A missing file drops
// the last value. A read or parse error keeps the last value (null if none) and does not record the mtime, so
// the next call reads again.
export class MtimeCache<T> {
  private reader: Reader
  private parse: Parse<T>
  private entries = new Map<string, { mtime: number; value: T }>()

  constructor(reader: Reader, parse: Parse<T>) {
    this.reader = reader
    this.parse = parse
  }

  async get(path: string): Promise<Cached<T>> {
    const known = this.entries.get(path)
    const m = await statOf(this.reader, path)
    if (m === null) {
      this.entries.delete(path)
      return { value: null, mtime: null, changed: known !== undefined }
    }
    if (known && known.mtime === m) return { value: known.value, mtime: m, changed: false }
    try {
      const value = this.parse(String(await this.reader.read(path)))
      this.entries.set(path, { mtime: m, value })
      return { value, mtime: m, changed: true }
    } catch {
      return known ? { value: known.value, mtime: known.mtime, changed: false } : { value: null, mtime: null, changed: false }
    }
  }

  forget(path: string): void {
    this.entries.delete(path)
  }
}

// One read with no cache: null when the file cannot be read or parsed.
export async function readOnce<T>(reader: Reader, path: string, parse: Parse<T>): Promise<T | null> {
  try {
    return parse(String(await reader.read(path)))
  } catch {
    return null
  }
}

// --- shared loaders: each is a Parse for MtimeCache and a one-shot load ---

// Task record (`tasks/<id>/events.jsonl`): parsed lines that become the task's projections once the id is known
// (spec 2026-11-24-arch-restructure I4: a caller never gets the event array). The mtime caches keep this.
export const parseTaskRecord: Parse<ParsedRecord> = parseRecord

// One read of a task record as its projections; null when it cannot be read.
export async function loadTaskRecord(reader: Reader, path: string, id: string): Promise<TaskRecord | null> {
  return (await readOnce(reader, path, parseTaskRecord))?.forTask(id) ?? null
}

// spec.md title: the first heading outside a code fence (lib/record/docs.ts specTitle).
export const parseSpecTitle: Parse<string | null> = specTitle

// D121: the branch a git HEAD file names: `ref: refs/heads/<name>` gives `<name>`, a sha `detached <7 chars>`.
export function parseGitHead(text: string): string | null {
  const t = text.trim()
  if (!t) return null
  const ref = /^ref:\s*refs\/heads\/(.+)$/.exec(t)
  if (ref) return ref[1]
  if (/^ref:/.test(t)) return t.slice(4).trim() || null
  return /^[0-9a-f]{7,}$/i.test(t) ? `detached ${t.slice(0, 7)}` : null
}

// main:D119 (1): the first value `get` gives for the spec file candidates of a template path, `.html` first.
export async function firstSpecValue<T>(path: string, get: (file: string) => Promise<T | null | undefined>): Promise<T | null> {
  for (const f of specFileCandidates(path)) {
    const v = (await get(f)) ?? null
    if (v !== null) return v
  }
  return null
}

export function loadSpecTitle(reader: Reader, path: string): Promise<string | null> {
  return firstSpecValue(path, (f) => readOnce(reader, f, parseSpecTitle))
}

// state/<session-id>.json: the JSON as written, typed by the caller (lib/node/stagefile.ts StateFile).
export function parseState<T = Record<string, unknown>>(text: string): T | null {
  return JSON.parse(text) as T | null
}

export async function loadState<T = Record<string, unknown>>(reader: Reader, path: string): Promise<T | null> {
  return (await readOnce(reader, path, (t) => parseState<T>(t))) ?? null
}

// Adapters ($BAKE_HOME/adapters or BAKE_ADAPTERS_DIR): the folder's `.json` file names in name order, each read and
// kept only when it parses and passes validateAdapter. The caller lists the folder (Reader has no list); null or
// an empty list means no folder, which gives no adapters.
export interface LoadedAdapter {
  file: string
  adapter: Adapter
}

// The adapter list rule, shared by every loader (node probe and mod): the folder's `.json` names in name order,
// each kept when it parses and passes validateAdapter.
export function adapterNames(names: readonly string[]): string[] {
  return names.filter((n) => n.endsWith('.json')).sort()
}

export function parseAdapter(text: string): Adapter | null {
  let a: unknown
  try {
    a = JSON.parse(text)
  } catch {
    return null
  }
  return a && validateAdapter(a).length === 0 ? (a as Adapter) : null
}

export async function loadAdapters(reader: Reader, dir: string, names: readonly string[] | null): Promise<LoadedAdapter[]> {
  const out: LoadedAdapter[] = []
  if (!names) return out
  const base = dir.endsWith('/') ? dir : dir + '/'
  for (const name of adapterNames(names)) {
    const file = base + name
    const a = await readOnce(reader, file, parseAdapter)
    if (a) out.push({ file, adapter: a })
  }
  return out
}
