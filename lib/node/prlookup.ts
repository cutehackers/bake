// How the status items ask GitHub about a PR or a branch: tick (closing stale items) and inbox prune use it.
// D102: with no checkout, gh is asked by the remote's owner/name; with neither, nothing is asked.

import { repoSlug } from '../github.ts'
import { branchGone, prState } from './git.ts'
import type { PrLookup } from './inbox.ts'
import type { Project } from './project.ts'

export function prLookup(p: Project | null): PrLookup | null {
  if (!p) return null
  const repo = repoSlug(p.remote)
  const dir = p.mainWorktree ?? null
  if (!dir && !repo) return null
  return { state: (ref) => prState(dir ?? process.cwd(), ref, repo).state, gone: (b) => branchGone(dir, repo, b) }
}
