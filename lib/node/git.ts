// git and gh calls. All return null/false on failure instead of throwing.

import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { NOT_VISIBLE } from '../github.ts'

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
  // 127: the program is missing. 124: it timed out or died on a signal (not "no result").
  const code = r.status ?? ((r.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT' ? 127 : 124)
  return { code, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error) : '') }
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

// Changed and untracked paths, from NUL-separated porcelain output (no trimming of the status columns).
export function changedFiles(cwd: string): string[] {
  const r = run('git', ['status', '--porcelain', '-z', '--untracked-files=all'], { cwd })
  if (r.code !== 0) return []
  const out: string[] = []
  const parts = r.stdout.split('\0')
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i]
    if (entry.length < 4) continue
    const xy = entry.slice(0, 2)
    out.push(entry.slice(3))
    // A rename or copy carries the source path in the next field.
    if (xy[0] === 'R' || xy[0] === 'C') i++
  }
  return out
}

export function isClean(cwd: string): boolean {
  const s = git(cwd, 'status', '--porcelain')
  return s !== null && s === ''
}

export function defaultBranch(cwd: string): string | null {
  const ref = git(cwd, 'symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD')
  if (ref) return ref.replace(/^refs\/remotes\/origin\//, '')
  for (const b of ['main', 'master', 'develop']) {
    if (git(cwd, 'rev-parse', '--verify', '--quiet', `refs/heads/${b}`)) return b
  }
  return null
}

export type PrState = 'open' | 'merged' | 'closed' | 'none' | 'error'

// A transient gh failure (network, timeout, auth, rate limit) is 'error': decide nothing now (§8).
// Any other failure means gh has no pull request for the branch.
const TRANSIENT = /timed? ?out|timeout|connection|network|could not connect|ENOTFOUND|ECONNRE|HTTP 5\d\d|rate limit|authenticat|gh auth login|token/i

// D102: gh as the active account, then, when that account cannot see the repository, as each other account
// logged in to github.com (GH_TOKEN from `gh auth token --user`). The account that worked is remembered per
// `key` (a repository) for this process. BAKE_GH_ACCOUNTS (comma-separated logins) replaces the account list
// in tests.
const ghAccount = new Map<string, string | null>()

function ghLogins(): string[] {
  if (process.env.BAKE_GH_ACCOUNTS !== undefined) return process.env.BAKE_GH_ACCOUNTS.split(',').filter(Boolean)
  const r = run('gh', ['auth', 'status', '--json', 'hosts'], { timeoutMs: 15_000 })
  if (r.code !== 0) return []
  try {
    const hosts = JSON.parse(r.stdout).hosts as Record<string, { login: string; active: boolean }[]>
    return (hosts['github.com'] ?? []).filter((a) => !a.active).map((a) => a.login)
  } catch {
    return []
  }
}

export function gh(args: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number; key?: string } = {}): RunResult {
  const base = opts.env ?? process.env
  const key = opts.key ?? opts.cwd ?? ''
  const remembered = ghAccount.get(key)
  const as = (login: string | null): RunResult => {
    if (!login) return run('gh', args, { cwd: opts.cwd, env: base, timeoutMs: opts.timeoutMs })
    const tok = run('gh', ['auth', 'token', '--user', login], { timeoutMs: 15_000, env: base })
    if (tok.code !== 0 || !tok.stdout.trim()) return { code: 1, stdout: '', stderr: `no token for ${login}` }
    return run('gh', args, { cwd: opts.cwd, env: { ...base, GH_TOKEN: tok.stdout.trim() }, timeoutMs: opts.timeoutMs })
  }
  const first = as(remembered ?? null)
  if (first.code === 0 || !NOT_VISIBLE.test(first.stderr + first.stdout)) {
    if (first.code === 0) ghAccount.set(key, remembered ?? null)
    return first
  }
  for (const login of ghLogins()) {
    if (login === remembered) continue
    const r = as(login)
    if (r.code === 0 || !NOT_VISIBLE.test(r.stderr + r.stdout)) {
      ghAccount.set(key, login)
      return r
    }
  }
  return first
}

// `ref` is a branch, a PR address, or `sha:<sha>` (D104 (1)). `repo` (`owner/name`) asks without a checkout.
export function prState(cwd: string, ref: string, repo?: string | null): { state: PrState; url: string | null } {
  const where = repo ? ['--repo', repo] : []
  const sha = ref.startsWith('sha:') ? ref.slice(4) : null
  const args = sha ? ['pr', 'list', '--search', sha, '--state', 'all', '--json', 'state,url', '--limit', '1', ...where] : ['pr', 'view', ref, '--json', 'state,url', ...where]
  const r = gh(args, { cwd, timeoutMs: 30_000, key: repo ?? cwd })
  if (r.code === 124) return { state: 'error', url: null }
  if (r.code !== 0) return { state: r.code !== 127 && TRANSIENT.test(r.stderr + r.stdout) ? 'error' : 'none', url: null }
  try {
    const parsed = JSON.parse(r.stdout) as { state: string; url: string } | { state: string; url: string }[]
    const v = Array.isArray(parsed) ? parsed[0] : parsed
    if (!v) return { state: 'none', url: null }
    const s = v.state.toLowerCase()
    return { state: s === 'merged' ? 'merged' : s === 'closed' ? 'closed' : 'open', url: v.url }
  } catch {
    return { state: 'none', url: null }
  }
}

// D104 (2): true only when the branch is in neither the main checkout nor the remote (gh answers 404).
// Any doubt (no checkout, an error) is false.
export function branchGone(mainDir: string | null, repo: string | null, branch: string): boolean {
  if (!mainDir || !repo) return false
  if (git(mainDir, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`)) return false
  // gh answers 404 for a repository no account can see, too: only a visible repository can say a branch is gone.
  if (gh(['api', `repos/${repo}`, '--silent'], { cwd: mainDir, timeoutMs: 30_000, key: repo }).code !== 0) return false
  const r = gh(['api', `repos/${repo}/branches/${encodeURIComponent(branch)}`, '--silent'], { cwd: mainDir, timeoutMs: 30_000, key: repo })
  return r.code !== 0 && /HTTP 404|Branch not found/i.test(r.stderr + r.stdout)
}
