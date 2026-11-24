// Resolves the project for a working directory or a key (D30). spec 2026-11-24-arch-restructure I1, D3: the rules are
// lib/context.ts resolveContext. These wrappers keep the call sites of hooks and commands.

import path from 'node:path'
import fs from 'node:fs'
import type { Adapter } from '../types.ts'
import type { ProjectDirs } from './home.ts'
import { listFiles, readJson, writeJsonAtomic } from './fsx.ts'
import { migrateLocation } from '../speclayout.ts'
import { resolveContext } from '../context.ts'
import type { Context } from '../context.ts'
import type { LoadedAdapter } from '../io.ts'
import { adaptersDir, probeCwd, probeKey, readAdapters } from './probe.ts'

// Adapters are the person's data, not plugin code: the plugin folder is replaced on every update (D43).
export { adaptersDir }
export type { LoadedAdapter }

export function loadAdapters(dir = adaptersDir()): LoadedAdapter[] {
  return readAdapters(dir)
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

function toProject(c: Context): Project {
  return {
    key: c.key,
    selected: c.selected,
    selectedFile: c.selectedFile,
    adapter: c.adapter,
    cwd: c.cwd,
    repoRoot: c.cwdTop,
    mainWorktree: c.mainRepo,
    remote: c.remote,
    dirs: c.dirs,
  }
}

export function resolveProject(cwd: string): Project {
  // A lookup by folder always gives a context.
  return toProject(resolveContext(probeCwd(cwd))!)
}

export function resolveProjectByKey(key: string): Project | null {
  const c = resolveContext(probeKey(key))
  return c ? toProject(c) : null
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
