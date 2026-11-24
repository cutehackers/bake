// spec 2026-11-24-arch-restructure D2, R5: the node Reader. Sync `fs` runs at call time and its result comes back
// as an already settled promise, so callers see the same order as the sync code they replace.

import fs from 'node:fs'
import type { Reader } from '../io.ts'

export const nodeReader: Reader = {
  stat(path) {
    try {
      return Promise.resolve(fs.statSync(path).mtimeMs)
    } catch {
      return Promise.resolve(null)
    }
  },
  read(path) {
    try {
      return Promise.resolve(fs.readFileSync(path, 'utf8'))
    } catch (err) {
      return Promise.reject(err)
    }
  },
}
