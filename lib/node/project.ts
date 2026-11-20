// Resolves the project for a working directory: adapter selection and the key (D30).

import path from 'node:path'
import fs from 'node:fs'
import { effectiveAdapter, projectKey, selectAdapter, validateAdapter } from '../adapter.ts'
import type { Adapter } from '../types.ts'
import { bakeHome, projectDirs } from './home.ts'
import type { ProjectDirs } from './home.ts'
import { listFiles, readJson, writeJsonAtomic } from './fsx.ts'
import { migrateLocation } from '../speclayout.ts'
import { mainWorktree, remoteUrl, topLevel } from './git.ts'

// Adapters are the person's data, not plugin code: the plugin folder is replaced on every update (D43).
export function adaptersDir(): string {
  return process.env.BAKE_ADAPTERS_DIR ? path.resolve(process.env.BAKE_ADAPTERS_DIR) : path.join(bakeHome(), 'adapters')
}

export interface LoadedAdapter {
  file: string
  adapter: Adapter
}

export function loadAdapters(dir = adaptersDir()): LoadedAdapter[] {
  const out: LoadedAdapter[] = []
  for (const file of listFiles(dir)) {
    const a = readJson<Adapter>(file)
    if (a && validateAdapter(a).length === 0) out.push({ file, adapter: a })
  }
  return out
}

// spec 2026-11-12 D13: moves every adapter's `specs_dir` into `layout` when that loses nothing (migrateLocation).
// Unreadable files and adapters that do not move are left byte for byte. Returns what changed.
export function migrateAdapterFiles(dir = adaptersDir()): { file: string; changes: string[] }[] {
  const out: { file: string; changes: string[] }[] = []
  for (const file of listFiles(dir)) {
    if (!file.endsWith('.json')) continue
    const a = readJson<Adapter>(file)
    if (!a || typeof a !== 'object') continue
    const m = migrateLocation(a)
    if (!m) continue
    writeJsonAtomic(file, m.next)
    out.push({ file, changes: m.changes })
  }
  return out
}

export interface Project {
  key: string
  // The adapter file that matched, or null.
  selected: Adapter | null
  selectedFile: string | null
  // What stage detection and the pane use.
  adapter: Adapter
  cwd: string
  repoRoot: string | null
  mainWorktree: string | null
  remote: string | null
  dirs: ProjectDirs
}

export function resolveProject(cwd: string): Project {
  const remote = remoteUrl(cwd)
  const main = mainWorktree(cwd)
  const loaded = loadAdapters()
  const ctx = { remote, mainWorktree: main ?? cwd }
  const selected = selectAdapter(
    loaded.map((l) => l.adapter),
    ctx,
  )
  const key = projectKey(selected, ctx)
  return {
    key,
    selected,
    selectedFile: selected ? (loaded.find((l) => l.adapter === selected)?.file ?? null) : null,
    adapter: effectiveAdapter(selected, key),
    cwd,
    repoRoot: topLevel(cwd),
    mainWorktree: main,
    remote,
    dirs: projectDirs(key),
  }
}

export function resolveProjectByKey(key: string): Project | null {
  const l = loadAdapters().find((x) => x.adapter.project === key)
  const dirs = projectDirs(key)
  const meta = readJson<{ repo: string; remote?: string | null }>(path.join(dirs.root, 'project.json'))
  const repo = meta?.repo && fs.existsSync(meta.repo) ? meta.repo : null
  // D102: a moved checkout still has its remote, so gh can be asked by owner/name.
  const knownRemote = typeof meta?.remote === 'string' && meta.remote ? meta.remote : null
  if (!l && !repo && !knownRemote) return null
  return {
    key,
    selected: l?.adapter ?? null,
    selectedFile: l?.file ?? null,
    adapter: effectiveAdapter(l?.adapter ?? null, key),
    cwd: repo ?? process.cwd(),
    repoRoot: repo,
    mainWorktree: repo,
    remote: (repo ? remoteUrl(repo) : null) ?? knownRemote,
    dirs,
  }
}

// Remembers where the project's main worktree lives so tick (run by launchd) can find it.
export function rememberProject(p: Project): void {
  if (!p.mainWorktree) return
  const file = path.join(p.dirs.root, 'project.json')
  const cur = readJson<{ repo: string }>(file)
  if (cur?.repo === p.mainWorktree) return
  fs.mkdirSync(p.dirs.root, { recursive: true })
  fs.writeFileSync(file, JSON.stringify({ repo: p.mainWorktree, remote: p.remote }, null, 2) + '\n')
}
