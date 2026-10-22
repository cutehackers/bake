// corrections/<id>.md: written by /bake-note (through `bake note`) and the failure collector only (D8).

import fs from 'node:fs'
import path from 'node:path'
import { buildCorrection, parseCorrection, serializeCorrection } from '../correction.ts'
import type { BuildResult, DraftInput } from '../correction.ts'
import type { Correction } from '../types.ts'
import { listFiles, writeOnce, writeTextAtomic } from './fsx.ts'
import { projectDirs } from './home.ts'

export function loadCorrections(project: string): Correction[] {
  return listFiles(projectDirs(project).corrections, '.md')
    .map((f) => {
      try {
        return parseCorrection(fs.readFileSync(f, 'utf8'))
      } catch {
        return null
      }
    })
    .filter((c): c is Correction => c !== null)
}

export interface WriteResult extends BuildResult {
  file: string | null
}

// Writes a new correction; a clash on the id gets a numeric suffix.
export function writeCorrection(input: DraftInput, now = new Date()): WriteResult {
  const built = buildCorrection(input, now)
  if (built.errors.length) return { ...built, file: null }
  const dir = projectDirs(input.project).corrections
  let id = built.correction.id
  for (let n = 2; n < 100; n++) {
    const file = path.join(dir, `${id}.md`)
    const c = { ...built.correction, id }
    if (writeOnce(file, serializeCorrection(c))) return { ...built, correction: c, file }
    id = `${built.correction.id}-${n}`
  }
  return { ...built, errors: ['could not pick a free correction id'], file: null }
}

export function updateCorrection(project: string, c: Correction): void {
  writeTextAtomic(path.join(projectDirs(project).corrections, `${c.id}.md`), serializeCorrection(c))
}
