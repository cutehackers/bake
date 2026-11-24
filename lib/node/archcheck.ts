// check-arch (D115, spec 2026-11-24-arch-restructure D18): code boundaries, read statically from the import graph.
// Each rule is one entry in RULES. A rule sees every scanned file with its imports and returns its violations.

import fs from 'node:fs'
import { builtinModules } from 'node:module'
import path from 'node:path'
import { out } from './cli.ts'
import { BAKE_ROOT } from './home.ts'

// Folders with TypeScript that runs or ships. docs/images holds the pane image renderer.
export const ARCH_DIRS = ['bin', 'hooks', 'lib', 'mod', 'test', 'docs/images']

export interface ImportRef {
  spec: string
  line: number
  // Repo-relative path the spec points at, for relative specs only.
  target: string | null
}

export interface SourceFile {
  // Repo-relative, with `/` separators.
  file: string
  text: string
  imports: ImportRef[]
}

export interface ArchHit {
  file: string
  line: number
  rule: string
  reason: string
}

export interface ArchRule {
  id: string
  // Number of the rule in D18's list.
  n: number
  check(files: SourceFile[], root: string): ArchHit[]
}

const IMPORT_PATTERNS = [
  // import x from '…', import type { x } from '…', export { x } from '…', export * from '…' (may span lines)
  /(?:^|[\n;])[ \t]*(?:import|export)\s[^'";]*?\bfrom\s*(['"])([^'"\n]+)\1/g,
  // import '…'
  /(?:^|[\n;])[ \t]*import\s*(['"])([^'"\n]+)\1/g,
  // import('…')
  /\bimport\(\s*(['"])([^'"\n]+)\1\s*\)/g,
]

const toPosix = (p: string) => p.split(path.sep).join('/')

export function readImports(file: string, text: string): ImportRef[] {
  const refs: ImportRef[] = []
  const seen = new Set<number>()
  for (const re of IMPORT_PATTERNS) {
    for (const m of text.matchAll(re)) {
      const spec = m[2]
      const at = m.index + m[0].lastIndexOf(m[1] + spec + m[1])
      if (seen.has(at)) continue
      seen.add(at)
      const line = text.slice(0, at).split('\n').length
      const target = spec.startsWith('./') || spec.startsWith('../') ? toPosix(path.posix.normalize(path.posix.join(path.posix.dirname(file), spec))) : null
      refs.push({ spec, line, target })
    }
  }
  return refs.sort((a, b) => a.line - b.line)
}

function walk(root: string, dir: string, files: string[]): void {
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true })
  } catch {
    return
  }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name === 'types' || e.name.startsWith('.')) continue
    const rel = dir ? `${dir}/${e.name}` : e.name
    if (e.isDirectory()) walk(root, rel, files)
    else if (e.name.endsWith('.ts')) files.push(rel)
  }
}

export function readSources(root: string): SourceFile[] {
  const files: string[] = []
  for (const d of ARCH_DIRS) walk(root, d, files)
  return files.sort().map((file) => {
    const text = fs.readFileSync(path.join(root, file), 'utf8')
    return { file, text, imports: readImports(file, text) }
  })
}

const NODE_BUILTINS = new Set(builtinModules)

function isPure(file: string): boolean {
  return file.startsWith('lib/') && !file.startsWith('lib/node/')
}

function isFile(p: string): boolean {
  try {
    return fs.statSync(p).isFile()
  } catch {
    return false
  }
}

export const RULES: ArchRule[] = [
  {
    // (1) The pure layer (lib/ outside lib/node/) imports no node built-in and nothing from lib/node/ (I3).
    id: 'pure-layer',
    n: 1,
    check(files) {
      const hits: ArchHit[] = []
      for (const f of files.filter((x) => isPure(x.file))) {
        for (const i of f.imports) {
          if (i.spec.startsWith('node:') || NODE_BUILTINS.has(i.spec.split('/')[0])) {
            hits.push({ file: f.file, line: i.line, rule: 'pure-layer', reason: `imports ${i.spec} (pure lib files import no node built-in, I3)` })
          } else if (i.target !== null && i.target.startsWith('lib/node/')) {
            hits.push({ file: f.file, line: i.line, rule: 'pure-layer', reason: `imports ${i.spec} (pure lib files import nothing from lib/node, I3)` })
          }
        }
      }
      return hits
    },
  },
  {
    // (7) Every relative import names a file that is there.
    id: 'import-exists',
    n: 7,
    check(files, root) {
      const hits: ArchHit[] = []
      for (const f of files) {
        for (const i of f.imports) {
          if (i.target !== null && !isFile(path.join(root, i.target))) hits.push({ file: f.file, line: i.line, rule: 'import-exists', reason: `${i.spec} is not a file` })
        }
      }
      return hits
    },
  },
]

export function scanArch(root = BAKE_ROOT, rules = RULES): { hits: ArchHit[]; files: number } {
  const files = readSources(root)
  const hits = rules.flatMap((r) => r.check(files, root))
  hits.sort((a, b) => (a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1))
  return { hits, files: files.length }
}

export function checkArch(root = BAKE_ROOT): number {
  const { hits, files } = scanArch(root)
  if (!hits.length) {
    out(`check-arch: ok (${RULES.length} rules, ${files} files)`)
    return 0
  }
  for (const h of hits) out(`${h.file}:${h.line}: ${h.rule}: ${h.reason}`)
  return 1
}
