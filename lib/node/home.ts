// $BAKE_HOME layout (SPEC §4.4) and the bake repo root.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const BAKE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export function bakeHome(): string {
  return process.env.BAKE_HOME && process.env.BAKE_HOME.trim() ? path.resolve(process.env.BAKE_HOME) : path.join(os.homedir(), '.bake')
}

export interface ProjectDirs {
  root: string
  corrections: string
  runs: string
  stageLog: string
  gates: string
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

export function projectDirs(project: string, home = bakeHome()): ProjectDirs {
  const root = path.join(home, project)
  return {
    root,
    corrections: path.join(root, 'corrections'),
    runs: path.join(root, 'runs.jsonl'),
    stageLog: path.join(root, 'stage-log.jsonl'),
    gates: path.join(root, 'gates.jsonl'),
    candidates: path.join(root, 'candidates.jsonl'),
    candidateTriage: path.join(root, 'candidate-triage.jsonl'),
    reads: path.join(root, 'reads.jsonl'),
    reviews: path.join(root, 'reviews'),
    verify: path.join(root, 'verify'),
    state: path.join(root, 'state'),
    queue: path.join(root, 'queue'),
    answers: path.join(root, 'answers'),
    tasks: path.join(root, 'tasks'),
    inbox: path.join(root, 'inbox'),
    tickLock: path.join(root, 'tick.lock'),
    tickLog: path.join(root, 'tick.log'),
    prune: path.join(root, 'prune.json'),
    archive: path.join(root, 'archive'),
    proposals: path.join(root, 'proposals'),
    specs: path.join(root, 'specs'),
    holdout: path.join(root, 'holdout'),
    collector: path.join(root, 'collector.json'),
    improve: path.join(root, 'improve'),
    monitor: path.join(root, 'monitor.json'),
  }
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
