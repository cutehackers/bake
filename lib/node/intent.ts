import fs from 'node:fs'
import path from 'node:path'
import type { ParsedSpec, TaskFile } from '../specblocks.ts'
import { renderSpecExport } from '../specexport.ts'
import { specStatus } from '../spec.ts'
import type { SpecStatus } from '../spec.ts'
import { out } from './cli.ts'
import { run } from './git.ts'
import { findSpec, specRepo } from './specs.ts'
import type { SpecProject } from './specs.ts'

export const INTENT_ACTIONS = ['check', 'import'] as const
export type IntentAction = (typeof INTENT_ACTIONS)[number]
export interface IntentSource { spec: ParsedSpec; tasks?: TaskFile[] }

const VG_TIMEOUT_MS = 30_000
const OUTSIDE_REPO = 'spec outside the repository: Intent layer skipped'
const REIMPORTED_STATUSES: readonly SpecStatus[] = ['approved', 'implemented']

export function insideRepo(p: SpecProject, spec: ParsedSpec): string | null {
  const repo = specRepo(p)
  return repo && !path.isAbsolute(spec.file) ? repo : null
}

export function intentToVg(p: SpecProject, source: IntentSource, action: IntentAction): void {
  const repo = insideRepo(p, source.spec)
  if (!repo) {
    out(OUTSIDE_REPO)
    return
  }
  const r = run('vg', ['intent', action, '-'], { cwd: repo, input: renderSpecExport(source.spec, source.tasks), timeoutMs: VG_TIMEOUT_MS })
  if (r.code === 127) return out('vg not found: Intent layer skipped')
  if (r.code === 124) return out('vg timed out: Intent layer skipped')
  if (r.code !== 0) {
    const first = (r.stderr.trim() || r.stdout.trim()).split('\n')[0].trim() || `vg exited ${r.code}`
    return out(`${first} (Intent layer skipped)`)
  }
  const shown = (r.stdout + r.stderr).replace(/\n+$/, '')
  if (shown) out(shown)
}

export async function importSpecToVg(p: SpecProject, id: string): Promise<void> {
  const found = await findSpec(p, id)
  if (!found) return out(`${id}: spec file not readable: Intent layer skipped`)
  intentToVg(p, found, 'import')
}

export function specStatusOf(p: SpecProject, specId: string): SpecStatus {
  try {
    return specStatus(fs.readFileSync(path.join(p.dirs.specs, specId, 'status.jsonl'), 'utf8'))
  } catch {
    return specStatus('')
  }
}

export async function importTaskSpecToVg(p: SpecProject, specId: string): Promise<void> {
  if (!REIMPORTED_STATUSES.includes(specStatusOf(p, specId))) return
  try {
    await importSpecToVg(p, specId)
  } catch {
    out('Intent layer skipped')
  }
}
