// reviews/<sha> (D19 (3)) and reviews/log.jsonl (rework rounds, §8): written only by the review.record hook.

import fs from 'node:fs'
import path from 'node:path'
import { evidenceOnlyCommit, parseRawDiff, parseVerdict } from '../review.ts'
import type { ChangedFile, Verdict } from '../review.ts'
import { appendJsonl, readJson, readJsonl, writeTextAtomic } from './fsx.ts'
import { gitOps } from './trusted.ts'
import type { GitOps } from './trusted.ts'
import { createItem } from './inbox.ts'
import type { ProjectDirs } from './home.ts'

export const MAX_REWORK = 3

export interface ReviewRecord extends Verdict {
  sha: string
  at: string
  agent_id: string | null
}

// Records the verdict for HEAD. A review of a dirty tree records nothing and removes any record for HEAD,
// because the pull request would not carry what the reviewer saw.
// `g`: the task's trusted git in an unattended run (D41), plain git otherwise.
export function recordReview(dirs: ProjectDirs, cwd: string, message: string | null | undefined, agentId: string | null, g: GitOps = gitOps(cwd, null)): ReviewRecord | null {
  const v = parseVerdict(message)
  if (!v) return null
  const sha = g.out('rev-parse', 'HEAD')
  if (!sha) return null
  const file = path.join(dirs.reviews, sha)
  if (g.out('status', '--porcelain') !== '') {
    try {
      fs.rmSync(file)
    } catch {
      // nothing to remove
    }
    return null
  }
  const rec: ReviewRecord = { ...v, sha, at: new Date().toISOString(), agent_id: agentId }
  writeTextAtomic(file, JSON.stringify(rec, null, 2) + '\n')
  // §8: after three "Changes required" rounds on one branch, a person takes over.
  const branch = g.out('branch', '--show-current') || sha
  appendJsonl(path.join(dirs.reviews, 'log.jsonl'), { at: Date.now(), branch, sha, ready: v.ready })
  if (!v.ready) {
    const rounds = readJsonl<{ branch: string; ready: boolean }>(path.join(dirs.reviews, 'log.jsonl')).filter((r) => r.branch === branch && !r.ready).length
    if (rounds >= MAX_REWORK) {
      const project = path.basename(dirs.root)
      createItem(project, { id: `rework-${branch.replace(/[^A-Za-z0-9._-]+/g, '-')}`, kind: 'failed', task_id: process.env.BAKE_TASK_ID ?? null, title: `bake-reviewer still requires changes on ${branch} after ${rounds} rounds`, body: v.lines.join('\n'), branch, created_by: 'review.record' })
    }
  }
  return rec
}

export function readReview(dirs: ProjectDirs, sha: string): ReviewRecord | null {
  return readJson<ReviewRecord>(path.join(dirs.reviews, sha))
}

// spec 2026-11-12 D8: the parent of `sha` when `sha` has exactly one parent and changes only the evidence lines
// of spec files (`isSpecFile` takes a repository-relative path), else null. The caller still needs the parent's
// own Ready review and passing verify record.
export function evidenceParent(g: GitOps, sha: string, isSpecFile: (rel: string) => boolean): string | null {
  const parents = (g.out('rev-list', '--parents', '-n', '1', sha) ?? '').split(/\s+/).slice(1).filter(Boolean)
  if (parents.length !== 1) return null
  const parent = parents[0]
  const diff = g.raw(['diff', '--raw', '-z', '--no-renames', '--no-abbrev', '--no-ext-diff', '--no-textconv', parent, sha])
  if (diff.code !== 0) return null
  const blob = (id: string): string | null => {
    const r = g.raw(['cat-file', 'blob', id])
    return r.code === 0 ? r.stdout : null
  }
  const files: ChangedFile[] = []
  for (const e of parseRawDiff(diff.stdout)) {
    // Checked before reading any blob: only modified spec files are worth reading.
    if (e.status !== 'M' || !isSpecFile(e.path)) return null
    files.push({ status: e.status, srcMode: e.srcMode, dstMode: e.dstMode, path: e.path, before: blob(e.srcSha), after: blob(e.dstSha) })
  }
  return evidenceOnlyCommit(files, isSpecFile) ? parent : null
}
