// reviews/<sha> (D19 (3)): written only by the review.record hook.

import fs from 'node:fs'
import path from 'node:path'
import { parseVerdict } from '../review.ts'
import type { Verdict } from '../review.ts'
import { readJson, writeTextAtomic } from './fsx.ts'
import { headSha, isClean } from './git.ts'
import type { ProjectDirs } from './home.ts'

export interface ReviewRecord extends Verdict {
  sha: string
  at: string
  agent_id: string | null
}

// Records the verdict for HEAD. A review of a dirty tree records nothing and removes any record for HEAD,
// because the pull request would not carry what the reviewer saw.
export function recordReview(dirs: ProjectDirs, cwd: string, message: string | null | undefined, agentId: string | null): ReviewRecord | null {
  const v = parseVerdict(message)
  if (!v) return null
  const sha = headSha(cwd)
  if (!sha) return null
  const file = path.join(dirs.reviews, sha)
  if (!isClean(cwd)) {
    try {
      fs.rmSync(file)
    } catch {
      // nothing to remove
    }
    return null
  }
  const rec: ReviewRecord = { ...v, sha, at: new Date().toISOString(), agent_id: agentId }
  writeTextAtomic(file, JSON.stringify(rec, null, 2) + '\n')
  return rec
}

export function readReview(dirs: ProjectDirs, sha: string): ReviewRecord | null {
  return readJson<ReviewRecord>(path.join(dirs.reviews, sha))
}
