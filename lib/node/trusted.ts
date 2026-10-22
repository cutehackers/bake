// Git for bake's own code (outside the sandbox) on a task worktree (D41). The worktree's `.git` file, its
// git dir's `commondir`, refs and replace objects are writable from inside the sandbox, so bake never
// lets git discover them: it uses the paths and base commit recorded when the worktree was created,
// and turns off fsmonitor, hooks, replace objects and grafts.

import path from 'node:path'
import { readJson } from './fsx.ts'
import { taskDir } from './home.ts'
import { run } from './git.ts'
import type { RunResult } from './git.ts'

export interface TrustedGit {
  worktree: string
  gitDir: string
  commonDir: string
  branch: string
  // The base commit the task branched from, resolved outside the sandbox.
  base: string | null
}

export function readTrusted(project: string, taskId: string): TrustedGit | null {
  const w = readJson<Partial<TrustedGit> & { path?: string }>(path.join(taskDir(project, taskId), 'worktree.json'))
  if (!w?.path || !w.gitDir || !w.commonDir || !w.branch) return null
  return { worktree: w.path, gitDir: w.gitDir, commonDir: w.commonDir, branch: w.branch, base: w.base ?? null }
}

export function trustedEnv(t: TrustedGit): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GIT_DIR: t.gitDir,
    GIT_COMMON_DIR: t.commonDir,
    GIT_WORK_TREE: t.worktree,
    GIT_NO_REPLACE_OBJECTS: '1',
    GIT_GRAFT_FILE: '/dev/null',
  }
}

export const SAFE_GIT = ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.untrackedCache=false']

export function tgitRun(t: TrustedGit, args: string[], timeoutMs = 120_000): RunResult {
  return run('git', [...SAFE_GIT, ...args], { cwd: t.worktree, env: trustedEnv(t), timeoutMs })
}

export function tgit(t: TrustedGit, ...args: string[]): string | null {
  const r = tgitRun(t, args)
  return r.code === 0 ? r.stdout.trim() : null
}

// The small git surface handoff and review.record need, trusted or plain.
export interface GitOps {
  out: (...args: string[]) => string | null
  raw: (args: string[], timeoutMs?: number) => RunResult
}

export function gitOps(cwd: string, trusted: TrustedGit | null): GitOps {
  if (trusted) return { out: (...a) => tgit(trusted, ...a), raw: (a, ms) => tgitRun(trusted, a, ms) }
  return {
    out: (...a) => {
      const r = run('git', a, { cwd })
      return r.code === 0 ? r.stdout.trim() : null
    },
    raw: (a, ms) => run('git', a, { cwd, timeoutMs: ms }),
  }
}
