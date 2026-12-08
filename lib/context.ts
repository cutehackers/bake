// spec 2026-11-24-arch-restructure I1, D3, D4, D5: the run context (home, key, adapter, repo roots, remote, folders)
// from the facts a probe gathered. node's probe is lib/node/probe.ts, mod's is mod/io.ts. Both pass the same facts
// and get the same context. Pure: no node built-ins here, mod loads this file.

import { effectiveAdapter, projectKey, selectAdapter } from './adapter.ts'
import type { LoadedAdapter } from './io.ts'
import type { Adapter } from './types.ts'

// The four environment values the context reads. Unset is undefined (or null).
export interface EnvFacts {
  BAKE_HOME?: string | null
  // The user's home folder: $HOME, or the account's home when HOME is unset (node os.homedir()).
  HOME?: string | null
  BAKE_ADAPTERS_DIR?: string | null
  BAKE_PROJECT?: string | null
}

// Three git answers for one folder. A field is null when its command failed.
export interface GitFacts {
  // `git remote get-url origin`
  remote: string | null
  // `git rev-parse --path-format=absolute --git-common-dir`
  commonDir: string | null
  // `git rev-parse --show-toplevel`
  topLevel: string | null
  // `git rev-parse --absolute-git-dir`: the folder whose HEAD names the current branch (D121). Only mod asks.
  gitDir?: string | null
}

// `<home>/<key>/project.json`, as rememberProject writes it.
export interface ProjectMeta {
  repo?: string | null
  remote?: string | null
}

export interface ContextFacts {
  // The folder to resolve. With `key`, the folder the process runs in (used when the recorded repo is gone).
  cwd: string
  // The folder relative env paths (BAKE_HOME, BAKE_ADAPTERS_DIR) are resolved against: node's process cwd,
  // mod's session cwd (D4 (2)).
  base: string
  env: EnvFacts
  // At `cwd`, or with `key` at the recorded repo. null outside git (F1).
  git: GitFacts | null
  // The adapter list as the shared loader read it (lib/io.ts loadAdapters). Empty when the folder is missing (F7).
  adapters: readonly LoadedAdapter[]
  // Set: look the project up by key (tick, unattended runs, floor's other projects) instead of by `cwd`.
  key?: string | null
  // With `key`: the parsed project.json (null when absent or unreadable) and whether its `repo` is on disk.
  project?: { meta: ProjectMeta | null; repoPresent: boolean } | null
}

// The folders under `<home>/<key>` (SPEC §4.4).
export interface ProjectDirs {
  root: string
  corrections: string
  runs: string
  stageLog: string
  gates: string
  gateChecks: string
  candidates: string
  candidateTriage: string
  reads: string
  reviews: string
  verify: string
  state: string
  queue: string
  answers: string
  tasks: string
  inbox: string
  tickLock: string
  tickLog: string
  prune: string
  archive: string
  proposals: string
  specs: string
  holdout: string
  collector: string
  improve: string
  monitor: string
}

export interface Context {
  home: string
  key: string
  // The adapter file that matched, or null.
  selected: Adapter | null
  selectedFile: string | null
  // The adapter in effect (built-in /bake rules merged in).
  adapter: Adapter
  cwd: string
  // The toplevel of `cwd` (a worktree's own folder), or null outside git.
  cwdTop: string | null
  // The main checkout (parent of the git common dir), or null outside git.
  mainRepo: string | null
  remote: string | null
  dirs: ProjectDirs
}

// --- POSIX path rules, as node's path.resolve/join/dirname give them ---

export function normalizePath(p: string): string {
  const abs = p.startsWith('/')
  const out: string[] = []
  for (const s of p.split('/')) {
    if (s === '' || s === '.') continue
    if (s === '..') {
      if (out.length && out[out.length - 1] !== '..') out.pop()
      else if (!abs) out.push('..')
      continue
    }
    out.push(s)
  }
  const body = out.join('/')
  return abs ? '/' + body : body || '.'
}

export function resolvePath(base: string, p: string): string {
  return normalizePath(p.startsWith('/') ? p : `${base}/${p}`)
}

export function joinPath(...parts: string[]): string {
  return normalizePath(parts.filter((x) => x !== '').join('/'))
}

export function dirnamePath(p: string): string {
  const t = p.length > 1 ? p.replace(/\/+$/, '') : p
  const i = t.lastIndexOf('/')
  if (i < 0) return '.'
  if (i === 0) return '/'
  return t.slice(0, i)
}

// --- input rules (D4: mod follows these, node's long-standing ones) ---

// D4 (1): BAKE_HOME when it is not blank, made absolute against `base`. Otherwise `<HOME>/.bake`.
export function homeFor(env: EnvFacts, base: string): string {
  const h = env.BAKE_HOME
  if (h && h.trim()) return resolvePath(base, h)
  return joinPath(env.HOME ?? '', '.bake')
}

// D4 (2): BAKE_ADAPTERS_DIR made absolute against `base`, else `<home>/adapters` (D43).
export function adaptersDirFor(env: EnvFacts, base: string, home = homeFor(env, base)): string {
  return env.BAKE_ADAPTERS_DIR ? resolvePath(base, env.BAKE_ADAPTERS_DIR) : joinPath(home, 'adapters')
}

// D4 (3): the main checkout is the parent of the git common dir. Outside git it is null.
export function mainRepoOf(git: GitFacts | null): string | null {
  return git?.commonDir ? dirnamePath(git.commonDir) : null
}

// D4 (4): an unattended session's project key (the launcher sets BAKE_PROJECT). null when unset or blank.
export function unattendedKey(env: EnvFacts): string | null {
  const k = env.BAKE_PROJECT?.trim()
  return k ? k : null
}

// D4 / X18: the names under $BAKE_HOME that are projects. `adapters` holds adapter files, not a project.
export const NOT_PROJECTS: readonly string[] = ['adapters']

export function projectNames(names: readonly string[]): string[] {
  return names.filter((n) => !NOT_PROJECTS.includes(n))
}

export function projectDirs(key: string, home: string): ProjectDirs {
  const root = joinPath(home, key)
  const j = (name: string) => joinPath(root, name)
  return {
    root,
    corrections: j('corrections'),
    runs: j('runs.jsonl'),
    stageLog: j('stage-log.jsonl'),
    gates: j('gates.jsonl'),
    gateChecks: j('gate-checks.jsonl'),
    candidates: j('candidates.jsonl'),
    candidateTriage: j('candidate-triage.jsonl'),
    reads: j('reads.jsonl'),
    reviews: j('reviews'),
    verify: j('verify'),
    state: j('state'),
    queue: j('queue'),
    answers: j('answers'),
    tasks: j('tasks'),
    inbox: j('inbox'),
    tickLock: j('tick.lock'),
    tickLog: j('tick.log'),
    prune: j('prune.json'),
    archive: j('archive'),
    proposals: j('proposals'),
    specs: j('specs'),
    holdout: j('holdout'),
    collector: j('collector.json'),
    improve: j('improve'),
    monitor: j('monitor.json'),
  }
}

// `<home>/<key>/project.json`, where a probe reads the recorded repo for a key lookup.
export function projectJsonPath(key: string, home: string): string {
  return joinPath(projectDirs(key, home).root, 'project.json')
}

// --- the context ---

// I1, D3: one function for both lookups. By `cwd`, the adapter comes from the remote or the main checkout and
// the key from the adapter, remote or folder name (D30). By `key`, the adapter is the one whose `project` is the
// key and the repo is project.json's; null when neither an adapter, a repo on disk nor a recorded remote is known.
export function resolveContext(facts: ContextFacts): Context | null {
  const home = homeFor(facts.env, facts.base)
  const files = facts.adapters
  if (facts.key != null) return byKey(facts, facts.key, home)
  const remote = facts.git?.remote ?? null
  const mainRepo = mainRepoOf(facts.git)
  const pick = { remote, mainWorktree: mainRepo ?? facts.cwd }
  const selected = selectAdapter(
    files.map((l) => l.adapter),
    pick,
  )
  const key = projectKey(selected, pick)
  return {
    home,
    key,
    selected,
    selectedFile: selected ? (files.find((l) => l.adapter === selected)?.file ?? null) : null,
    adapter: effectiveAdapter(selected, key),
    cwd: facts.cwd,
    cwdTop: facts.git?.topLevel ?? null,
    mainRepo,
    remote,
    dirs: projectDirs(key, home),
  }
}

function byKey(facts: ContextFacts, key: string, home: string): Context | null {
  const l = facts.adapters.find((x) => x.adapter.project === key)
  const meta = facts.project?.meta ?? null
  const repo = meta?.repo && facts.project?.repoPresent ? meta.repo : null
  // D102: a moved checkout still has its remote, so gh can be asked by owner/name.
  const knownRemote = typeof meta?.remote === 'string' && meta.remote ? meta.remote : null
  if (!l && !repo && !knownRemote) return null
  return {
    home,
    key,
    selected: l?.adapter ?? null,
    selectedFile: l?.file ?? null,
    adapter: effectiveAdapter(l?.adapter ?? null, key),
    cwd: repo ?? facts.cwd,
    cwdTop: repo,
    mainRepo: repo,
    remote: (repo ? (facts.git?.remote ?? null) : null) ?? knownRemote,
    dirs: projectDirs(key, home),
  }
}

// D5, F9: the repo root for spec and doc paths. The recorded repo when it is on disk (its stat is not null; a
// permission error counts as null), else the toplevel of the session's folder, else the main checkout.
export function repoFor(ctx: Pick<Context, 'cwdTop' | 'mainRepo'>, recorded: string | null | undefined, recordedStat: number | null): string | null {
  if (recorded && recordedStat !== null) return recorded
  return ctx.cwdTop || ctx.mainRepo || null
}

// repoFor with the recorded repo stat'ed through a Reader-like `stat`. A throw counts as null.
export async function repoForStat(ctx: Pick<Context, 'cwdTop' | 'mainRepo'>, recorded: string | null | undefined, stat: (path: string) => Promise<number | null>): Promise<string | null> {
  let m: number | null = null
  if (recorded) {
    try {
      const v = await stat(recorded)
      m = typeof v === 'number' ? v : null
    } catch {
      m = null
    }
  }
  return repoFor(ctx, recorded, m)
}
