// spec 2026-11-24-arch-restructure D2, I8: the mod Reader over `$.fs`, and the floor's cache. The mtime rule itself is
// lib/io.ts MtimeCache; this file only adapts `$.fs` to Reader.

import { MtimeCache } from '../lib/io.ts'
import type { Parse, Reader } from '../lib/io.ts'

// `$.fs` as a Reader for the caches. A handler calls useFs($) before the caches read, so the latest `$` reads.
// stat: the mtime as the pane compared it before (a missing or non-numeric mtimeMs is 0), null when stat throws.
let statFs: (path: string) => Promise<number | null> = () => Promise.resolve(null)
let readFs: (path: string) => Promise<string> = () => Promise.reject(new Error('no fs yet'))

export const modReader: Reader = {
  stat: (path) => statFs(path),
  read: (path) => readFs(path),
}

export function useFs($: any): void {
  statFs = async (path) => {
    try {
      return Number((await $.fs.stat(path)).mtimeMs) || 0
    } catch {
      return null
    }
  }
  readFs = async (path) => String(await $.fs.read(path))
}

// A read or parse error inside FloorCache: kept apart from any text a file can hold.
const FAILED_TEXT = '\u0000bake:read-failed\u0000'
const FAILED: unique symbol = Symbol('read failed')

// The floor's reads: MtimeCache reads a file only when its mtime moved. As the floor did before, a missing file, a
// read error or a parse error gives null and the next round reads again (MtimeCache alone would keep the last value).
export class FloorCache<T> {
  private cache: MtimeCache<T | typeof FAILED>

  constructor(reader: Reader, parse: Parse<T>) {
    const soft: Reader = {
      stat: (path) => reader.stat(path),
      read: (path) => reader.read(path).catch(() => FAILED_TEXT),
    }
    this.cache = new MtimeCache<T | typeof FAILED>(soft, (text) => {
      if (text === FAILED_TEXT) return FAILED
      try {
        return parse(text)
      } catch {
        return FAILED
      }
    })
  }

  async get(path: string): Promise<T | null> {
    const r = await this.cache.get(path)
    if (r.value === FAILED) {
      this.cache.forget(path)
      return null
    }
    return r.value
  }
}
