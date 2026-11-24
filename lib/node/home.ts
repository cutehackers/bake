// $BAKE_HOME layout (SPEC §4.4) and the bake repo root.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { projectDirs as contextDirs } from '../context.ts'
import type { ProjectDirs } from '../context.ts'
import { bakeHomeDir } from './probe.ts'

export const BAKE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

// The home rule and the folder layout live in lib/context.ts (spec 2026-11-24-arch-restructure I1); the env is read
// by the probe (I2).
export function bakeHome(): string {
  return bakeHomeDir()
}

export type { ProjectDirs }

export function projectDirs(project: string, home = bakeHome()): ProjectDirs {
  return contextDirs(project, home)
}

export function wakeFile(home = bakeHome()): string {
  return path.join(home, '.wake')
}

export function launchLock(home = bakeHome()): string {
  return path.join(home, 'launch.lock')
}

// True when $BAKE_HOME can be created and written (A4).
export function homeWritable(home = bakeHome()): boolean {
  try {
    fs.mkdirSync(home, { recursive: true })
    fs.accessSync(home, fs.constants.W_OK)
    return true
  } catch {
    return false
  }
}

export function taskDir(project: string, taskId: string, home = bakeHome()): string {
  return path.join(projectDirs(project, home).tasks, taskId)
}
