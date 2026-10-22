// Push gate (D19 (2)): scan every commit in the push range for secret patterns (core) and
// sensitive paths (adapter git.sensitive_paths). Pure: takes `git log -p` text.

import { SECRET_PATTERNS } from './mask.ts'

export interface Finding {
  category: 'secret' | 'sensitive-path'
  path: string
  name: string
}

// Test and fixture files are skipped for "code" patterns only, like the team gate.
const TEST_PATH = /(^|\/)(test|tests|__tests__|spec|specs|fixtures?|testdata)\/|(_test|\.test|\.spec)\.[A-Za-z0-9]+$/

export interface AddedFile {
  path: string
  added: string[]
}

// Parses `git log -p --format=` (or `git diff`) output into added lines per file.
export function parseDiff(text: string): AddedFile[] {
  const files = new Map<string, string[]>()
  let current: string | null = null
  for (const line of text.split('\n')) {
    if (line.startsWith('+++ ')) {
      const p = line.slice(4).trim()
      // A deleted file keeps the path from its `diff --git` line.
      current = p === '/dev/null' ? null : p.replace(/^b\//, '')
      if (current && !files.has(current)) files.set(current, [])
      continue
    }
    if (line.startsWith('diff --git ')) {
      const m = / b\/(.+)$/.exec(line)
      current = m ? m[1] : null
      if (current && !files.has(current)) files.set(current, [])
      continue
    }
    if (current && line.startsWith('+') && !line.startsWith('+++')) files.get(current)!.push(line.slice(1))
  }
  return [...files.entries()].map(([path, added]) => ({ path, added }))
}

// Glob: "**" any path, "*" any run without "/", "?" one char. A pattern without "/" matches the basename too.
export function globToRegex(glob: string): RegExp {
  let re = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*' && glob[i + 1] === '*') {
      re += '.*'
      i++
      if (glob[i + 1] === '/') i++
    } else if (c === '*') re += '[^/]*'
    else if (c === '?') re += '[^/]'
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(glob.includes('/') ? `^${re}$` : `(^|/)${re}$`)
}

export function matchesAny(path: string, globs: string[]): boolean {
  return globs.some((g) => globToRegex(g).test(path))
}

export function scan(files: AddedFile[], sensitivePaths: string[]): Finding[] {
  const out: Finding[] = []
  const seen = new Set<string>()
  const push = (f: Finding) => {
    const k = `${f.category}|${f.path}|${f.name}`
    if (!seen.has(k)) {
      seen.add(k)
      out.push(f)
    }
  }
  for (const f of files) {
    for (const g of sensitivePaths) if (globToRegex(g).test(f.path)) push({ category: 'sensitive-path', path: f.path, name: g })
    const text = f.added.join('\n')
    for (const p of SECRET_PATTERNS) {
      if (p.where === 'code' && TEST_PATH.test(f.path)) continue
      if (p.re.test(text)) push({ category: 'secret', path: f.path, name: p.name })
    }
  }
  return out
}

// Never prints matched text: only the file and the pattern name.
export function formatFindings(findings: Finding[]): string {
  return findings.map((f) => `${f.category}: ${f.path} (${f.name})`).join('\n')
}
