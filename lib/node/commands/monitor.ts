// Monitoring command (spec 2026-11-24-arch-restructure D13): operating signals (monitor collector). Sources
// are listed in the adapter's `monitor.sources`:
//   { kind: "ci", branch? }                 failures of CI on the base branch (gh run list)
//   { kind: "command", name, command }      any command that prints a JSON array of issues,
//                                            [{ "id", "title", "signature"?, "url"?, "count"? }]
//                                            (e.g. a Crashlytics export script in the project)
// A new issue becomes a task (bake add). An issue that comes back after its task's PR merged becomes a
// correction with source "monitor" (release recurrence).

import path from 'node:path'
import type { Project } from '../project.ts'
import { listDirs, readJson, writeJsonAtomic } from '../fsx.ts'
import { addTask, readRequest, readStatus } from '../tasks.ts'
import { writeCorrection } from '../corrections.ts'
import { defaultBranch, run } from '../git.ts'
import { out } from '../cli.ts'
import type { Args } from '../cli.ts'
import type { MonitorSource } from '../../types.ts'
import { sanitize } from '../../mask.ts'
import { projectFor } from '../projectfor.ts'
import type { Command } from './types.ts'

export interface Issue {
  id: string
  title: string
  signature: string
  url?: string
}

interface MonitorState {
  seen: Record<string, string[]>
  // signature -> the task opened for it
  tasks: Record<string, { task_id: string; opened_at: number }>
  recurrences: string[]
}

export function fetchIssues(p: Project, src: MonitorSource): Issue[] {
  const repo = p.mainWorktree ?? p.cwd
  if (src.kind === 'ci') {
    const branch = src.branch ?? p.adapter.git?.base ?? defaultBranch(repo) ?? 'main'
    const r = run('gh', ['run', 'list', '--branch', branch, '--status', 'failure', '--limit', '30', '--json', 'databaseId,workflowName,url,headSha'], { cwd: repo, timeoutMs: 60_000 })
    if (r.code !== 0) return []
    try {
      const runs = JSON.parse(r.stdout) as { databaseId: number; workflowName: string; url: string; headSha: string }[]
      return runs.map((x) => ({ id: String(x.databaseId), title: `${x.workflowName} failing on ${branch}`, signature: `ci:${x.workflowName}`, url: x.url }))
    } catch {
      return []
    }
  }
  const r = run('/bin/sh', ['-c', src.command], { cwd: repo, timeoutMs: 5 * 60_000 })
  if (r.code !== 0) return []
  try {
    const list = JSON.parse(r.stdout) as { id: string | number; title: string; signature?: string; url?: string }[]
    return list.map((x) => ({ id: String(x.id), title: sanitize(String(x.title)).text, signature: `${src.name}:${x.signature ?? x.id}`, url: x.url }))
  } catch {
    return []
  }
}

// When did the task for this signature merge? Archived tasks carry status merged.
export function mergedAt(p: Project, taskId: string): number | null {
  for (const month of listDirs(p.dirs.archive)) {
    const st = readJson<{ status: string; updated_at?: number }>(path.join(p.dirs.archive, month, taskId, 'task', 'status.json'))
    if (st?.status === 'merged') return st.updated_at ?? 0
  }
  const live = readStatus(p.key, taskId)
  return live?.status === 'merged' ? (live.updated_at ?? 0) : null
}

export function monitorProject(p: Project): { tasks: string[]; recurrences: string[] } {
  const sources = p.adapter.monitor?.sources ?? []
  const state = readJson<MonitorState>(p.dirs.monitor) ?? { seen: {}, tasks: {}, recurrences: [] }
  const made: string[] = []
  const back: string[] = []
  for (const src of sources) {
    const key = src.kind === 'ci' ? `ci:${src.branch ?? ''}` : `command:${src.name}`
    const seen = new Set(state.seen[key] ?? [])
    for (const issue of fetchIssues(p, src)) {
      if (seen.has(issue.id)) continue
      seen.add(issue.id)
      const known = state.tasks[issue.signature]
      if (known) {
        const merged = mergedAt(p, known.task_id)
        if (merged !== null) {
          // Came back after the fix shipped: an escaped defect (F4).
          const w = writeCorrection({
            project: p.key,
            stage: 'verify',
            target: `fix for ${issue.signature}`,
            source: 'monitor',
            severity: 'blocker',
            refs: issue.url ? [issue.url] : [],
            produced: `Task ${known.task_id} fixed "${issue.title}" and merged, and the issue came back after release.`,
            corrected_to: 'The fix should have been verified against the failure it claimed to fix.',
            reason: 'collected by bake monitor',
            slug: `recur-${issue.signature}`,
          })
          if (w.file) back.push(w.correction.id)
          state.recurrences.push(issue.signature)
        }
        if (merged === null && readRequest(p.key, known.task_id)) continue
      }
      const req = addTask(p.key, { title: `Fix: ${issue.title}`, prompt: `Operating signal ${issue.signature} reports: ${issue.title}${issue.url ? ` (${issue.url})` : ''}. Find the cause and fix it.`, source: 'monitor', ref: issue.url ?? issue.signature })
      state.tasks[issue.signature] = { task_id: req.id, opened_at: Date.now() }
      made.push(req.id)
    }
    state.seen[key] = [...seen].slice(-500)
  }
  writeJsonAtomic(p.dirs.monitor, state)
  return { tasks: made, recurrences: back }
}

export function monitor(a: Args): number {
  const p = projectFor(a)
  if (!(p.adapter.monitor?.sources ?? []).length) {
    out(`monitor: ${p.key} has no monitor.sources in its adapter`)
    return 0
  }
  const r = monitorProject(p)
  out([...r.tasks.map((t) => `queued ${t}`), ...r.recurrences.map((c) => `recurrence correction ${c}`)].join('\n') || 'monitor: nothing new')
  return 0
}

// ---------- commands ----------

export const monitorCommand: Command = {
  name: 'monitor',
  usage: 'bake monitor                  operating signals (CI on the base branch, monitor commands)',
  booleans: [],
  run: monitor,
}

export const commands: Command[] = [monitorCommand]
