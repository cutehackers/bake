// git and gh calls. All return null/false on failure instead of throwing.

import { spawnSync } from 'node:child_process'
import path from 'node:path'

export interface RunResult {
  code: number
  stdout: string
  stderr: string
}

export function run(cmd: string, args: string[], opts: { cwd?: string; input?: string; timeoutMs?: number; env?: NodeJS.ProcessEnv } = {}): RunResult {
  const r = spawnSync(cmd, args, {
    cwd: opts.cwd,
    input: opts.input,
    encoding: 'utf8',
    timeout: opts.timeoutMs ?? 60_000,
    env: opts.env ?? process.env,
    maxBuffer: 64 * 1024 * 1024,
  })
  return { code: r.status ?? (r.error ? 127 : 1), stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error) : '') }
}

export function git(cwd: string, ...args: string[]): string | null {
  const r = run('git', args, { cwd })
  return r.code === 0 ? r.stdout.trim() : null
}

export function remoteUrl(cwd: string, name = 'origin'): string | null {
  return git(cwd, 'remote', 'get-url', name)
}

export function mainWorktree(cwd: string): string | null {
  const common = git(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir')
  if (!common) return null
  return path.dirname(common)
}

export function topLevel(cwd: string): string | null {
  return git(cwd, 'rev-parse', '--show-toplevel')
}

export function headSha(cwd: string): string | null {
  return git(cwd, 'rev-parse', 'HEAD')
}

export function currentBranch(cwd: string): string | null {
  return git(cwd, 'branch', '--show-current') || null
}

export function isClean(cwd: string): boolean {
  const s = git(cwd, 'status', '--porcelain')
  return s !== null && s === ''
}

export function defaultBranch(cwd: string): string | null {
  const ref = git(cwd, 'symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD')
  if (ref) return ref.replace(/^refs\/remotes\/origin\//, '')
  for (const b of ['main', 'master', 'sprint', 'develop']) {
    if (git(cwd, 'rev-parse', '--verify', '--quiet', `refs/heads/${b}`)) return b
  }
  return null
}

export type PrState = 'open' | 'merged' | 'closed' | 'none'

export function prState(cwd: string, branch: string): { state: PrState; url: string | null } {
  const r = run('gh', ['pr', 'view', branch, '--json', 'state,url'], { cwd, timeoutMs: 30_000 })
  if (r.code !== 0) return { state: 'none', url: null }
  try {
    const v = JSON.parse(r.stdout) as { state: string; url: string }
    const s = v.state.toLowerCase()
    return { state: s === 'merged' ? 'merged' : s === 'closed' ? 'closed' : 'open', url: v.url }
  } catch {
    return { state: 'none', url: null }
  }
}
