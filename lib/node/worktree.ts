// Task worktrees (adapter worktree.create / worktree.dispose). The default keeps worktrees beside the
// repository, never under $BAKE_HOME (D32: no project code in bake data).

import fs from 'node:fs'
import path from 'node:path'
import { defaultBranch, git, run } from './git.ts'
import type { Adapter } from '../types.ts'

export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m))
}

export function slugOf(branch: string): string {
  return branch.replace(/\//g, '-').replace(/[^A-Za-z0-9._-]+/g, '-')
}

export function defaultWorktreePath(repo: string, taskId: string): string {
  return path.join(path.dirname(repo), `${path.basename(repo)}.bake-worktrees`, taskId)
}

export function findWorktree(repo: string, branch: string): string | null {
  const list = git(repo, 'worktree', 'list', '--porcelain')
  if (!list) return null
  let current: string | null = null
  for (const line of list.split('\n')) {
    if (line.startsWith('worktree ')) current = line.slice(9)
    if (line === `branch refs/heads/${branch}` && current) return current
  }
  return null
}

export function createWorktree(adapter: Adapter, repo: string, taskId: string, branch: string): string {
  const existing = findWorktree(repo, branch)
  if (existing) return existing
  const base = adapter.git?.base ?? defaultBranch(repo) ?? 'HEAD'
  const wtPath = defaultWorktreePath(repo, taskId)
  if (adapter.worktree?.create) {
    const cmd = fill(adapter.worktree.create, { branch, slug: slugOf(branch), path: wtPath, base, task: taskId })
    const r = run('/bin/sh', ['-c', cmd], { cwd: repo, timeoutMs: 10 * 60_000 })
    if (r.code !== 0) throw new Error(`worktree.create failed (${r.code}): ${r.stderr.trim().slice(0, 400)}`)
  } else {
    fs.mkdirSync(path.dirname(wtPath), { recursive: true })
    const r = run('git', ['worktree', 'add', '-b', branch, wtPath, base], { cwd: repo })
    if (r.code !== 0) throw new Error(`git worktree add failed: ${r.stderr.trim()}`)
  }
  const found = findWorktree(repo, branch)
  if (!found) throw new Error(`worktree for ${branch} not found after create`)
  return found
}

// Only after the PR merged (§8). A dirty worktree is left in place.
export function disposeWorktree(adapter: Adapter, repo: string, wtPath: string, branch: string): boolean {
  if (!fs.existsSync(wtPath)) return true
  const cmd = adapter.worktree?.dispose
    ? fill(adapter.worktree.dispose, { path: wtPath, branch, slug: slugOf(branch) })
    : `git worktree remove ${JSON.stringify(wtPath)}`
  return run('/bin/sh', ['-c', cmd], { cwd: repo, timeoutMs: 120_000 }).code === 0
}
