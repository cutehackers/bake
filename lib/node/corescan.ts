// A7 check-core: the names core code must not hold, and the scan for them. check-core, retro and the case and
// improve commands use it, so it is not a command file.

import fs from 'node:fs'
import path from 'node:path'
import { BAKE_ROOT } from './home.ts'
import { loadAdapters } from './project.ts'

export const CORE_DIRS = ['skills', 'agents', 'hooks', 'lib', 'mod', 'bin', 'evals']

// The plugin's own name from its manifest, or null when the manifest is missing or broken.
function pluginName(): string | null {
  try {
    const name = JSON.parse(fs.readFileSync(path.join(BAKE_ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).name
    return typeof name === 'string' && name ? name : null
  } catch {
    return null
  }
}

// A7: core code and prompts name no project, team skill, or project path.
// D50: bake's own adapter (project = manifest name) is skipped whole; without a manifest nothing is skipped.
export function forbiddenNames(): string[] {
  const names = new Set<string>()
  const self = pluginName()
  for (const { adapter } of loadAdapters()) {
    if (self !== null && adapter.project === self) continue
    names.add(adapter.project)
    if (adapter.skill) names.add(adapter.skill)
    // A project's own base branch name is a project fact; common names are not.
    const base = adapter.git?.base
    if (base && !['main', 'master', 'develop', 'trunk'].includes(base)) names.add(base)
    const remote = adapter.match?.remote
    if (remote) {
      const parts = remote.split('/').filter((x) => x && !x.includes('*'))
      if (parts.length >= 2) names.add(parts.slice(-2).join('/'))
    }
  }
  return [...names].filter((n) => n.length >= 3)
}

function walk(dir: string, outFiles: string[]): void {
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name === 'types' || e.name.startsWith('.')) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, outFiles)
    else if (/\.(ts|md|json|pl|sh)$/.test(e.name) || !e.name.includes('.')) outFiles.push(p)
  }
}

export interface CoreHit {
  file: string
  line: number
  name: string
}

export function scanCore(root = BAKE_ROOT, names = forbiddenNames()): CoreHit[] {
  const files: string[] = []
  for (const d of CORE_DIRS) walk(path.join(root, d), files)
  const hits: CoreHit[] = []
  for (const f of files) {
    const lines = fs.readFileSync(f, 'utf8').split('\n')
    lines.forEach((text, i) => {
      for (const n of names) {
        const re = new RegExp(`(^|[^A-Za-z0-9_-])${n.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}($|[^A-Za-z0-9_-])`)
        if (re.test(text)) hits.push({ file: path.relative(root, f), line: i + 1, name: n })
      }
      if (/\/workspace\/[A-Za-z0-9._-]+/.test(text) && !/\/workspace\/bake\b/.test(text)) hits.push({ file: path.relative(root, f), line: i + 1, name: 'project path' })
    })
  }
  return hits
}
