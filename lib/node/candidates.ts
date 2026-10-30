// candidates.jsonl (hook candidate.record is the only writer) and candidate-triage.jsonl
// (`bake retro triage` is the only writer), D55. Both are append only.

import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import { SUMMARY_MAX, TEXT_MAX, shortText } from '../candidate.ts'
import type { Candidate, CandidateDraft, TriageLine } from '../candidate.ts'
import { appendJsonl, readJsonl } from './fsx.ts'
import { projectDirs } from './home.ts'
import type { Project } from './project.ts'

// Keys already in the log; null when the file exists but cannot be read (then nothing is written).
function writtenKeys(file: string): Set<string> | null {
  let text: string
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? new Set() : null
  }
  const keys = new Set<string>()
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      const v = JSON.parse(line) as { key?: unknown }
      if (typeof v?.key === 'string') keys.add(v.key)
    } catch {
      // Broken lines are skipped (§8).
    }
  }
  return keys
}

function candidateId(now: number, source: string): string {
  const day = new Date(now).toISOString().slice(0, 10).replace(/-/g, '')
  return `${day}-${source}-${crypto.randomBytes(3).toString('hex')}`
}

// Appends one line per draft whose key is not in the log yet. Text and summary are masked again here
// so no caller can write raw text. Returns the lines written.
export function appendCandidates(p: Project, drafts: CandidateDraft[], now: number): Candidate[] {
  const file = p.dirs.candidates
  const keys = writtenKeys(file)
  if (!keys) return []
  const home = os.homedir()
  const out: Candidate[] = []
  for (const d of drafts) {
    if (keys.has(d.key)) continue
    keys.add(d.key)
    const c: Candidate = {
      id: candidateId(now, d.source),
      at: new Date(now).toISOString(),
      project: p.key,
      session_id: d.session_id ?? '',
      task_id: d.task_id ?? null,
      stage: d.stage ?? null,
      uncertain: d.uncertain ?? false,
      source: d.source,
      ...(d.signal ? { signal: d.signal } : {}),
      key: d.key,
      summary: shortText(d.summary, home, SUMMARY_MAX),
      text: shortText(d.text, home, TEXT_MAX),
      ...(d.run_id ? { run_id: d.run_id } : {}),
      refs: d.refs,
    }
    appendJsonl(file, c)
    out.push(c)
  }
  return out
}

export function readCandidates(project: string): Candidate[] {
  return readJsonl<Candidate>(projectDirs(project).candidates)
}

export function readTriage(project: string): TriageLine[] {
  return readJsonl<TriageLine>(projectDirs(project).candidateTriage)
}

export function appendTriage(project: string, lines: TriageLine[]): void {
  const file = projectDirs(project).candidateTriage
  for (const l of lines) appendJsonl(file, l)
}
