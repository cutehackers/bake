// The verify record of a commit (D25, D40): `bake verify`, the push gate, handoff and the verify.record hook use
// it, so it is not a command file.

import path from 'node:path'
import type { Project } from './project.ts'

export interface VerifyRecord {
  sha: string | null
  at: string
  command: string
  code: number
  tests: number
  approved: boolean
  dirty: boolean
}

export function verifyFile(p: Project, sha: string): string {
  return path.join(p.dirs.verify, `${sha}.json`)
}
