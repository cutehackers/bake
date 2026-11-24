// spec 2026-11-24-arch-restructure I2, D3: gathers the facts lib/context.ts resolves, and nothing else. The context's
// git commands and env names are read here only (mod's twin is mod/io.ts). No interpretation: where to look comes
// from the pure rules in lib/context.ts.

import fs from 'node:fs'
import os from 'node:os'
import { adaptersDirFor, homeFor, projectJsonPath, resolvePath } from '../context.ts'
import type { ContextFacts, EnvFacts, GitFacts, ProjectMeta } from '../context.ts'
import { adapterNames, parseAdapter } from '../io.ts'
import type { LoadedAdapter } from '../io.ts'
import type { Adapter } from '../types.ts'
import { git } from './git.ts'

export function envFacts(): EnvFacts {
  const e = process.env
  return {
    BAKE_HOME: e.BAKE_HOME,
    // os.homedir() is $HOME when set, else the account's home.
    HOME: e.HOME || os.homedir(),
    BAKE_ADAPTERS_DIR: e.BAKE_ADAPTERS_DIR,
    BAKE_PROJECT: e.BAKE_PROJECT,
  }
}

export function remoteUrl(cwd: string, name = 'origin'): string | null {
  return git(cwd, 'remote', 'get-url', name)
}

export function gitCommonDir(cwd: string): string | null {
  return git(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir')
}

export function topLevel(cwd: string): string | null {
  return git(cwd, 'rev-parse', '--show-toplevel')
}

// The three answers for `cwd`, or null when none came back (outside git, F1).
export function gitFacts(cwd: string): GitFacts | null {
  const f = { remote: remoteUrl(cwd), commonDir: gitCommonDir(cwd), topLevel: topLevel(cwd) }
  return f.remote === null && f.commonDir === null && f.topLevel === null ? null : f
}

export function bakeHomeDir(): string {
  return homeFor(envFacts(), process.cwd())
}

export function adaptersDir(): string {
  return adaptersDirFor(envFacts(), process.cwd())
}

// The adapter list, by the shared loader's rule (lib/io.ts loadAdapters): the folder's `.json` names in name
// order, each kept when it parses and passes validateAdapter. A missing folder gives none (F7). Sync, because
// hooks and commands resolve their context synchronously.
export function readAdapters(dir = adaptersDir()): LoadedAdapter[] {
  let names: string[]
  try {
    names = fs.readdirSync(dir)
  } catch {
    return []
  }
  const out: LoadedAdapter[] = []
  for (const name of adapterNames(names)) {
    const file = resolvePath(dir, name)
    let text: string
    try {
      text = fs.readFileSync(file, 'utf8')
    } catch {
      continue
    }
    const a = parseAdapter(text)
    if (a) out.push({ file, adapter: a })
  }
  return out
}

// The file's mtime, or null when it is gone or cannot be stat'ed (F9: a permission error is null too).
export function statOrNull(p: string): number | null {
  try {
    return fs.statSync(p).mtimeMs
  } catch {
    return null
  }
}

function readMeta(file: string): ProjectMeta | null {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown
    return v && typeof v === 'object' ? (v as ProjectMeta) : null
  } catch {
    return null
  }
}

// Facts for the context of a working folder.
export function probeCwd(cwd: string): ContextFacts {
  const env = envFacts()
  const base = process.cwd()
  return { cwd, base, env, git: gitFacts(cwd), adapters: readAdapters(adaptersDirFor(env, base)) }
}

// Facts for the context of a project key: its project.json and, when the recorded repo is on disk, its remote.
export function probeKey(key: string): ContextFacts {
  const env = envFacts()
  const base = process.cwd()
  const meta = readMeta(projectJsonPath(key, homeFor(env, base)))
  const repoPresent = Boolean(meta?.repo && fs.existsSync(meta.repo))
  const git = repoPresent ? { remote: remoteUrl(meta!.repo!), commonDir: null, topLevel: null } : null
  return { cwd: base, base, env, git, adapters: readAdapters(adaptersDirFor(env, base)), key, project: { meta, repoPresent } }
}
