// check-arch (D117, spec 2026-11-24-arch-restructure D18): code boundaries, read statically from the import graph.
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

// The source with comments blanked (line breaks kept, so line numbers hold). Strings stay; a quote left open at
// the end of a line is closed there, so a regex literal holding a quote spoils one line at most.
export function codeOnly(text: string): string {
  let out = ''
  let mode: 'code' | 'line' | 'block' | "'" | '"' | '`' = 'code'
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    const n = text[i + 1]
    if (mode === 'line') {
      if (c === '\n') {
        mode = 'code'
        out += c
      }
      continue
    }
    if (mode === 'block') {
      if (c === '*' && n === '/') {
        mode = 'code'
        i++
      } else if (c === '\n') out += c
      continue
    }
    if (mode === 'code') {
      if (c === '/' && n === '/') {
        mode = 'line'
        i++
        continue
      }
      if (c === '/' && n === '*') {
        mode = 'block'
        i++
        continue
      }
      if (c === "'" || c === '"' || c === '`') mode = c
      out += c
      continue
    }
    out += c
    if (c === '\\') {
      if (n !== undefined && n !== '\n') out += text[++i]
    } else if (c === mode || (c === '\n' && mode !== '`')) mode = 'code'
  }
  return out
}

// (4) The context's env names and git commands (I2), and the functions that resolve the context (I1).
const PROBE_FILES = ['lib/node/probe.ts', 'mod/io.ts']
const CONTEXT_ENV = ['BAKE_HOME', 'HOME', 'BAKE_ADAPTERS_DIR', 'BAKE_PROJECT']
// A line reads the process env when it names process.env (node) or $.env (mod). A probed facts object
// (`env.HOME` in mod/register.ts) is not the process env and does not match.
const ENV_READ = /\bprocess\.env\b|\$\.env\b/
const CONTEXT_GIT: { name: string; re: RegExp }[] = [
  { name: '--show-toplevel', re: /(['"`])--show-toplevel\1/ },
  { name: '--git-common-dir', re: /(['"`])--git-common-dir\1/ },
  { name: 'remote get-url', re: /(['"`])get-url\1/ },
]
// lib/adapter.ts defines selectAdapter and projectKey; lib/context.ts (resolveContext) is their one caller.
const RESOLVER_FILES = ['lib/context.ts', 'lib/adapter.ts']
const RESOLVERS = ['pickRepo', 'projectKey', 'selectAdapter']

// Lines rule (4) lets through: they do not find the run context. `text` is a piece of the line (comments
// removed); without it the whole file passes.
export const PROBE_ALLOW: { file: string; text?: string; reason: string }[] = [
  { file: 'lib/node/archcheck.ts', reason: 'names the patterns this rule looks for' },
  { file: 'lib/node/worktree.ts', text: 'commonDir: real(git(wtPath', reason: 'records the git common dir of the task worktree it just made (D41 trusted record)' },
  { file: 'lib/node/commands/delivery.ts', text: "G.out('remote', 'get-url', remote)", reason: 'the push gate compares the task worktree URL of an allowed remote, which may not be origin' },
  { file: 'lib/node/commands/launchd.ts', text: "for (const k of ['BAKE_ADAPTERS_DIR'", reason: 'copies BAKE_ADAPTERS_DIR into the launchd plist unread, so the agent looks where this shell looks' },
]

const outOfProbeRule = (file: string) => file.startsWith('test/') || file.startsWith('mod/tests/')

const word = (name: string) => new RegExp(`(?<![\\w$])${name}(?![\\w$])`)

// Names in `import { … }` and `export { … } from` lists of comment-free code, each with its 0-based line.
function namedImports(code: string, names: string[]): { name: string; line: number }[] {
  const found: { name: string; line: number }[] = []
  for (const m of code.matchAll(/(?:^|[\n;])[ \t]*(?:import|export)\s*(?:type\s*)?\{([^}]*)\}/g)) {
    const start = m.index + m[0].indexOf('{') + 1
    for (const name of names) {
      const at = m[1].search(word(name))
      if (at >= 0) found.push({ name, line: code.slice(0, start + at).split('\n').length - 1 })
    }
  }
  return found
}

// (2) The functions that take raw task events (I4). The spec's list named readEvents and readRecord; those are
// gone. lib/record/fold.ts now exports parseEvents (text to raw events) and afterRetry (raw events after the last
// retry); lib/record/record.ts turns raw events into projections, and lib/node/tasks.ts reads the record files.
const RAW_EVENT_FNS = ['parseEvents', 'afterRetry']
const RAW_EVENT_FILES = ['lib/node/tasks.ts']
// The task record file name: lib/record/files.ts holds it as RECORD_FILE, lib/node/tasks.ts reads the files.
const RECORD_NAME_FILES = ['lib/record/files.ts', 'lib/node/tasks.ts']

// Lines rule (2) lets through, in the shape of PROBE_ALLOW.
export const RECORD_ALLOW: { file: string; text?: string; reason: string }[] = [
  { file: 'lib/node/archcheck.ts', reason: 'names the patterns this rule looks for' },
  { file: 'lib/node/commands/task.ts', text: 'events.jsonl of ${id} ends in a broken line', reason: 'the broken-log block message names the file for the person; it does not read it' },
]

// (5) The mod split (I6, I8). Tests (mod/tests/) are out.
const isModSource = (file: string) => file.startsWith('mod/') && !file.startsWith('mod/tests/')
const MOD_CAPS: { cap: string; file: string; reason: string }[] = [
  { cap: 'fs', file: 'mod/io.ts', reason: 'only mod/io.ts calls $.fs and $.process, I8' },
  { cap: 'process', file: 'mod/io.ts', reason: 'only mod/io.ts calls $.fs and $.process, I8' },
  { cap: 'ui', file: 'mod/effects.ts', reason: 'only mod/effects.ts calls $.ui, I6' },
]
const capUse = (cap: string) => new RegExp(`(?<![\\w$])\\$\\s*(?:\\??\\.\\s*${cap}(?![\\w$])|\\[\\s*(['"\`])${cap}\\1\\s*\\])`)
const MODULE_LET = /^\s*(?:export\s+)?(let|var)\s/
// A comparison with an mtime operand: `m.mtime`, `taskMtime`, `known.mtime` (not `MtimeCache`, not a call such as
// `mtimeOf(…)`). Null and undefined checks are presence checks and are taken out first. `=>` is not an operator here.
const MTIME_OPERAND = String.raw`[\w$.]*(?:(?<![\w$])mtime|(?<=[a-z])Mtime)[\w$]*`
const CMP_OP = String.raw`(?:[!=]==?|(?<![=<>-])[<>]=?)`
const MTIME_CMP = new RegExp(`${MTIME_OPERAND}\\s*${CMP_OP}(?![=>])|(?<![=<>!])${CMP_OP}\\s*${MTIME_OPERAND}`)
const NULL_CHECK = /[!=]==?\s*(?:null|undefined)(?![\w$])|(?<![\w$])(?:null|undefined)\s*[!=]==?/g

// Lines rule (5) lets through, in the shape of PROBE_ALLOW.
export const MOD_ALLOW: { file: string; text?: string; reason: string }[] = [
  {
    file: 'mod/state.ts',
    text: 'm.mtime < s.taskMtime',
    reason: 'drops a record result that comes back after a newer one (result order, not a read decision); the read itself went through MtimeCache',
  },
]

// (6) The command files: lib/node/commands/*.ts, one level deep. index.ts is the registry.
const COMMANDS_DIR = 'lib/node/commands/'
const COMMANDS_INDEX = 'lib/node/commands/index.ts'
const isCommandFile = (file: string) => file.startsWith(COMMANDS_DIR) && !file.slice(COMMANDS_DIR.length).includes('/')

// The brace depth at the start of each line of comment-free code. Braces inside strings do not count; a template's
// `${…}` is code. A regex literal holding a brace would throw the count off (mod has none).
export function lineDepths(code: string): number[] {
  const depths = [0]
  const holes: number[] = []
  let depth = 0
  let mode: 'code' | "'" | '"' | '`' = 'code'
  for (let i = 0; i < code.length; i++) {
    const c = code[i]
    if (mode === 'code') {
      if (c === "'" || c === '"' || c === '`') mode = c
      else if (c === '{') depth++
      else if (c === '}') {
        if (holes.length && holes[holes.length - 1] === depth) {
          holes.pop()
          mode = '`'
        } else depth = Math.max(0, depth - 1)
      }
    } else if (c === '\\') {
      if (code[i + 1] !== '\n') i++
    } else if (mode === '`' && c === '$' && code[i + 1] === '{') {
      holes.push(depth)
      mode = 'code'
      i++
    } else if (c === mode || (c === '\n' && mode !== '`')) mode = 'code'
    if (c === '\n') depths.push(depth)
  }
  return depths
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
    // (2) Raw task events are read only in lib/record/ and lib/node/tasks.ts (I4): parseEvents and afterRetry are
    // imported or used there only, and the record file name `events.jsonl` is written only in lib/record/files.ts
    // and lib/node/tasks.ts. Tests are out.
    id: 'record-events',
    n: 2,
    check(files) {
      const hits: ArchHit[] = []
      for (const f of files) {
        if (outOfProbeRule(f.file)) continue
        const allow = RECORD_ALLOW.filter((a) => a.file === f.file)
        if (allow.some((a) => a.text === undefined)) continue
        const code = codeOnly(f.text)
        const lines = code.split('\n')
        const hit = (i: number, reason: string) => {
          if (!allow.some((a) => a.text !== undefined && lines[i].includes(a.text))) hits.push({ file: f.file, line: i + 1, rule: 'record-events', reason })
        }
        if (!f.file.startsWith('lib/record/') && !RAW_EVENT_FILES.includes(f.file)) {
          const reason = (verb: string, n: string) => `${verb} ${n} (only lib/record and lib/node/tasks.ts read raw task events, I4)`
          for (const m of namedImports(code, RAW_EVENT_FNS)) hit(m.line, reason('imports', m.name))
          lines.forEach((l, i) => {
            for (const n of RAW_EVENT_FNS) if (new RegExp(`\\.\\s*${n}(?![\\w$])`).test(l)) hit(i, reason('uses', n))
          })
        }
        if (!RECORD_NAME_FILES.includes(f.file)) {
          lines.forEach((l, i) => {
            if (l.includes('events.jsonl')) hit(i, 'names events.jsonl (only lib/record/files.ts and lib/node/tasks.ts name the task record file, I4)')
          })
        }
      }
      return hits
    },
  },
  {
    // (3) Layer direction (I5): lib/record/ imports nothing from lib/view/ or lib/draw/, lib/view/ imports nothing
    // from lib/draw/, and lib/draw/ imports only lib/view/ and lib/draw/ (no other file, package or built-in).
    id: 'layer-direction',
    n: 3,
    check(files) {
      const hits: ArchHit[] = []
      const inView = (t: string | null) => t !== null && t.startsWith('lib/view/')
      const inDraw = (t: string | null) => t !== null && t.startsWith('lib/draw/')
      for (const f of files) {
        const hit = (i: ImportRef, rule: string) => hits.push({ file: f.file, line: i.line, rule: 'layer-direction', reason: `imports ${i.spec} (${rule}, I5)` })
        for (const i of f.imports) {
          if (f.file.startsWith('lib/record/') && (inView(i.target) || inDraw(i.target))) hit(i, 'lib/record imports nothing from lib/view or lib/draw')
          else if (f.file.startsWith('lib/view/') && inDraw(i.target)) hit(i, 'lib/view imports nothing from lib/draw')
          else if (f.file.startsWith('lib/draw/') && !inView(i.target) && !inDraw(i.target)) hit(i, 'lib/draw imports only lib/view and lib/draw')
        }
      }
      return hits
    },
  },
  {
    // (4) Reads of BAKE_HOME, HOME, BAKE_ADAPTERS_DIR, BAKE_PROJECT from the process env and the git commands
    // `--show-toplevel`, `--git-common-dir`, `remote get-url` are only in lib/node/probe.ts and mod/io.ts (I2).
    // selectAdapter, projectKey and pickRepo are imported and called only in lib/context.ts (I1). Tests are out.
    id: 'context-probe',
    n: 4,
    check(files) {
      const hits: ArchHit[] = []
      for (const f of files) {
        if (outOfProbeRule(f.file)) continue
        const allow = PROBE_ALLOW.filter((a) => a.file === f.file)
        if (allow.some((a) => a.text === undefined)) continue
        const code = codeOnly(f.text)
        const lines = code.split('\n')
        const hit = (i: number, reason: string) => {
          if (!allow.some((a) => a.text !== undefined && lines[i].includes(a.text))) hits.push({ file: f.file, line: i + 1, rule: 'context-probe', reason })
        }
        if (!PROBE_FILES.includes(f.file)) {
          lines.forEach((l, i) => {
            if (ENV_READ.test(l)) {
              const names = CONTEXT_ENV.filter((n) => word(n).test(l))
              if (names.length) hit(i, `reads ${names.join(', ')} from the environment (only lib/node/probe.ts and mod/io.ts read it, I2)`)
            }
            for (const g of CONTEXT_GIT) if (g.re.test(l)) hit(i, `runs git ${g.name} (only lib/node/probe.ts and mod/io.ts run it, I2)`)
          })
        }
        if (!RESOLVER_FILES.includes(f.file)) {
          const reason = (verb: string, n: string) => `${verb} ${n} (only resolveContext in lib/context.ts resolves the context, I1)`
          for (const m of namedImports(code, RESOLVERS)) hit(m.line, reason('imports', m.name))
          lines.forEach((l, i) => {
            for (const n of RESOLVERS) if (new RegExp(`(?<![\\w$.]|function\\s)${n}\\s*\\(`).test(l)) hit(i, reason('calls', n))
          })
        }
      }
      return hits
    },
  },
  {
    // (5) The mod split (I6, I8): `$.fs` and `$.process` only in mod/io.ts, `$.ui` only in mod/effects.ts, no
    // module-level `let` or `var` (mod state is one State value), no mtime comparison and no `mtimeMs` outside
    // mod/io.ts (lib/io.ts MtimeCache decides what to read by mtime). mod/tests/ is out.
    id: 'mod-split',
    n: 5,
    check(files) {
      const hits: ArchHit[] = []
      for (const f of files) {
        if (!isModSource(f.file)) continue
        const allow = MOD_ALLOW.filter((a) => a.file === f.file)
        if (allow.some((a) => a.text === undefined)) continue
        const code = codeOnly(f.text)
        const lines = code.split('\n')
        const depths = lineDepths(code)
        const hit = (i: number, reason: string) => {
          if (!allow.some((a) => a.text !== undefined && lines[i].includes(a.text))) hits.push({ file: f.file, line: i + 1, rule: 'mod-split', reason })
        }
        lines.forEach((l, i) => {
          for (const c of MOD_CAPS) if (f.file !== c.file && capUse(c.cap).test(l)) hit(i, `uses $.${c.cap} (${c.reason})`)
          const decl = depths[i] === 0 ? MODULE_LET.exec(l) : null
          if (decl) hit(i, `declares module-level ${decl[1]} (mod state is one State value, I6)`)
          if (f.file !== 'mod/io.ts') {
            if (MTIME_CMP.test(l.replace(NULL_CHECK, ' '))) hit(i, 'compares an mtime (only lib/io.ts MtimeCache decides a read by mtime, I8)')
            if (word('mtimeMs').test(l)) hit(i, 'reads mtimeMs (only mod/io.ts stats files, I8)')
          }
        })
      }
      return hits
    },
  },
  {
    // (6) The command registry (I7): bin/bake.ts imports no command file but lib/node/commands/index.ts and names
    // no command (as a string or an object key), the command files import no cycle among themselves, and no
    // command file is named by stage number (f0.ts–f4.ts). Command names are the `name: '…'` values in the
    // command files.
    id: 'commands',
    n: 6,
    check(files) {
      const hits: ArchHit[] = []
      const cmds = files.filter((f) => isCommandFile(f.file))
      for (const f of cmds) {
        const base = f.file.slice(COMMANDS_DIR.length)
        if (/^f[0-4]\.ts$/.test(base)) hits.push({ file: f.file, line: 1, rule: 'commands', reason: `${base} is a stage-numbered command file (command files are named by what they do, I7)` })
      }
      const names = new Set(cmds.flatMap((f) => [...codeOnly(f.text).matchAll(/(?<![\w$])name\s*:\s*(['"])([a-z][\w-]*)\1/g)].map((m) => m[2])))
      const bin = files.find((f) => f.file === 'bin/bake.ts')
      if (bin) {
        const reason = (what: string) => `${what} (bin/bake.ts takes commands from the registry in lib/node/commands/index.ts, I7)`
        for (const i of bin.imports) {
          if (i.target !== null && isCommandFile(i.target) && i.target !== COMMANDS_INDEX) hits.push({ file: bin.file, line: i.line, rule: 'commands', reason: reason(`imports ${i.spec}`) })
        }
        codeOnly(bin.text)
          .split('\n')
          .forEach((l, i) => {
            for (const n of names) {
              const quoted = new RegExp(`(['"\`])${n}\\1`).test(l)
              const key = new RegExp(`(?:^|[{,])\\s*${n}\\s*:`).test(l)
              if (quoted || key) hits.push({ file: bin.file, line: i + 1, rule: 'commands', reason: reason(`names command ${n}`) })
            }
          })
      }
      // An import closes a cycle when the imported file leads back to the importing one.
      const edges = new Map<string, ImportRef[]>(cmds.map((f) => [f.file, f.imports.filter((i) => i.target !== null && isCommandFile(i.target))]))
      const pathBack = (from: string, to: string): string[] | null => {
        const prev = new Map<string, string>([[from, '']])
        const queue = [from]
        while (queue.length) {
          const at = queue.shift()!
          if (at === to) {
            const way = [at]
            for (let p = prev.get(at)!; p; p = prev.get(p)!) way.unshift(p)
            return way
          }
          for (const i of edges.get(at) ?? []) {
            if (!prev.has(i.target!)) {
              prev.set(i.target!, at)
              queue.push(i.target!)
            }
          }
        }
        return null
      }
      for (const [file, imports] of edges) {
        for (const i of imports) {
          const back = edges.has(i.target!) ? pathBack(i.target!, file) : null
          if (!back) continue
          const cycle = [file, ...back].map((x) => x.slice(COMMANDS_DIR.length)).join(' -> ')
          hits.push({ file, line: i.line, rule: 'commands', reason: `imports ${i.spec} in an import cycle ${cycle} (command files import no cycle, I7)` })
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
