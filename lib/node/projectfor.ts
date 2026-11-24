// spec 2026-11-24-arch-restructure D15: the one function that gives a CLI command its project. An unattended run
// works on its own project only (BAKE_PROJECT, read by the probe); otherwise --project, then the current folder.

import { unattendedKey } from '../context.ts'
import { CliError, flag } from './cli.ts'
import type { Args } from './cli.ts'
import { envFacts } from './probe.ts'
import { rememberProject, resolveProject, resolveProjectByKey } from './project.ts'
import type { Project } from './project.ts'

export interface ProjectForOptions {
  // false: a read-only command (retro candidates) must not write project.json either.
  remember?: boolean
  // true: the folder lookup must be inside a git checkout (the task commands run there).
  repo?: boolean
}

export function projectFor(a: Args, { remember = true, repo = false }: ProjectForOptions = {}): Project {
  const key = process.env.BAKE_HEADLESS === '1' ? unattendedKey(envFacts()) : flag(a, 'project')
  if (key) {
    const p = resolveProjectByKey(key)
    if (!p) throw new CliError(`unknown project ${key}: run bake once inside its repository`)
    return p
  }
  const p = resolveProject(process.cwd())
  if (repo && !p.mainWorktree) throw new CliError('not inside a git repository; pass --project')
  if (remember) rememberProject(p)
  return p
}
