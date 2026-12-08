// Headless permission rules (D31). Pure: does a tool call fit an allowed-tools list?

// Read-only commands every unattended run may use, on top of the adapter's list (D31). None of them
// writes files, changes git state, or reaches the network.
export const READ_ONLY_BASH = [
  'git status', 'git diff', 'git log', 'git show', 'git ls-files', 'git ls-tree', 'git rev-parse',
  'git branch --show-current', 'git merge-base', 'git blame', 'git grep', 'git cat-file',
  'cat', 'head', 'tail', 'wc', 'sort', 'uniq', 'cut', 'tr', 'ls', 'pwd', 'echo', 'printf', 'grep', 'rg',
  'diff', 'basename', 'dirname', 'realpath', 'which', 'date', 'stat', 'true', 'cd',
].map((c) => `Bash(${c}:*)`)

// Tools that only load or plan, never act. AskUserQuestion is deferred in -p sessions, so the model
// loads it through ToolSearch first; the guard still stops at AskUserQuestion itself.
export const META_TOOLS = ['ToolSearch', 'TodoWrite']

export const DEFAULT_ALLOWED_TOOLS = [
  'Read',
  'Grep',
  'Glob',
  'Edit',
  'Write',
  'MultiEdit',
  'Agent',
  'Skill',
  'TodoWrite',
  'SendMessage',
  'SubagentHandback',
  'Bash(git add:*)',
  'Bash(git commit:*)',
  // Only the subcommands headlessBakeAllowed accepts pass checkPart.
  'Bash(bake:*)',
]

// What an unattended run of this adapter may use: the read-only set plus the adapter's list.
export function effectiveAllowed(adapterList: string[] | undefined): string[] {
  return [...new Set([...META_TOOLS, ...READ_ONLY_BASH, ...(adapterList ?? DEFAULT_ALLOWED_TOOLS)])]
}

interface Rule {
  tool: string
  prefix: string | null
}

function parse(rule: string): Rule {
  const m = /^([A-Za-z0-9_*.-]+)(?:\((.*)\))?$/.exec(rule.trim())
  if (!m) return { tool: rule.trim(), prefix: null }
  let prefix = m[2] ?? null
  if (prefix !== null) prefix = prefix.replace(/:\*$/, '').replace(/\*$/, '')
  return { tool: m[1], prefix }
}

// Splits a shell command into the simple commands it runs, so each must be allowed on its own.
// Splits on && || ; | & and newlines outside quotes; skips heredoc bodies; command substitutions
// ($(...) and backticks, outside single quotes) are split out as commands of their own.
export function commandParts(command: string): string[] {
  const parts: string[] = []
  let cur = ''
  let i = 0
  const n = command.length
  let quote: "'" | '"' | null = null
  const heredocs: string[] = []
  const push = () => {
    const t = cur.trim()
    if (t) parts.push(t)
    cur = ''
  }
  while (i < n) {
    const c = command[i]
    if (quote === "'") {
      cur += c
      if (c === "'") quote = null
      i++
      continue
    }
    if (c === '\\' && i + 1 < n) {
      cur += c + command[i + 1]
      i += 2
      continue
    }
    if (quote === '"') {
      if (c === '"') quote = null
      else if (c === '$' && command[i + 1] === '(') {
        const end = matchParen(command, i + 1)
        parts.push(...commandParts(command.slice(i + 2, end)))
        cur += '$(...)'
        i = end + 1
        continue
      } else if (c === '`') {
        const end = command.indexOf('`', i + 1)
        const stop = end < 0 ? n : end
        parts.push(...commandParts(command.slice(i + 1, stop)))
        cur += '`...`'
        i = stop + 1
        continue
      }
      cur += c
      i++
      continue
    }
    if (c === "'" || c === '"') {
      quote = c
      cur += c
      i++
      continue
    }
    if (c === '$' && command[i + 1] === '(') {
      const end = matchParen(command, i + 1)
      parts.push(...commandParts(command.slice(i + 2, end)))
      cur += '$(...)'
      i = end + 1
      continue
    }
    if (c === '`') {
      const end = command.indexOf('`', i + 1)
      const stop = end < 0 ? n : end
      parts.push(...commandParts(command.slice(i + 1, stop)))
      cur += '`...`'
      i = stop + 1
      continue
    }
    if (c === '<' && command[i + 1] === '<' && command[i + 2] !== '<') {
      const m = /^<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/.exec(command.slice(i))
      if (m) {
        heredocs.push((m[1] ? 'Q' : 'U') + m[2])
        cur += m[0]
        i += m[0].length
        continue
      }
    }
    if (c === '\n') {
      push()
      i++
      // Skip heredoc bodies that start after this newline.
      while (heredocs.length) {
        const tag = heredocs.shift()!
        const delim = tag.slice(1)
        const lines = command.slice(i).split('\n')
        let consumed = 0
        let found = false
        const body: string[] = []
        for (const line of lines) {
          consumed += line.length + 1
          if (line.replace(/^\t+/, '') === delim) {
            found = true
            break
          }
          body.push(line)
        }
        // An unquoted heredoc body still expands $(...), backticks and ${...}: those run, so they are commands.
        if (tag[0] === 'U' && /\$\(|`|\$\{/.test(body.join('\n'))) parts.push('<heredoc with expansion>')
        i += found ? consumed : n - i
      }
      continue
    }
    if (c === ';' || c === '|' || c === '&') {
      // Redirections like 2>&1 and &> are not separators.
      const prev = command[i - 1]
      if (c === '&' && (prev === '>' || prev === '<' || command[i + 1] === '>')) {
        cur += c
        i++
        continue
      }
      push()
      i += command[i + 1] === c ? 2 : 1
      continue
    }
    cur += c
    i++
  }
  push()
  return parts
}

function matchParen(s: string, open: number): number {
  let depth = 0
  for (let i = open; i < s.length; i++) {
    if (s[i] === '(') depth++
    else if (s[i] === ')') {
      depth--
      if (depth === 0) return i
    }
  }
  return s.length
}

function toolMatches(ruleTool: string, tool: string): boolean {
  if (ruleTool === tool) return true
  if (ruleTool.endsWith('*')) return tool.startsWith(ruleTool.slice(0, -1))
  return false
}

// bake subcommands an unattended run may call. Approvals, answers, promotions and installs are the
// person's (D10): an unattended run must not approve its own changes or answer its own gates.
export const HEADLESS_BAKE = ['stage', 'route', 'ask', 'verify', 'handoff', 'doctor', 'paths', 'push-gate', 'help']

// Commands with a second word an unattended run may call: `gates check`, `task files` (D76), which
// only appends a line to the task's record, and the `spec` subcommands that read a spec or write only its
// index and evidence lines, or its HTML skeleton when no spec file is there yet (main:D119), and `spike start`/`drop`, which touch only the worktree (D138). Other `task` subcommands stay the person's (D38), and `spec new`, `mark` and
// `list` stay blocked as before.
export const HEADLESS_BAKE_SUB: Record<string, string[]> = { gates: ['check'], task: ['files'], spec: ['show', 'check', 'impact', 'index', 'evidence', 'text', 'skeleton'], spike: ['start', 'drop'] }

// Whether an unattended run may call `bake <sub> <next> ...`. Used by headless.guard and bin/bake.
export function headlessBakeAllowed(sub: string, next: string | undefined): boolean {
  if (HEADLESS_BAKE.includes(sub)) return true
  return next !== undefined && (HEADLESS_BAKE_SUB[sub] ?? []).includes(next)
}

const READ_GIT = new Set(['status', 'diff', 'log', 'show', 'ls-files', 'ls-tree', 'rev-parse', 'branch', 'merge-base', 'blame', 'grep', 'cat-file'])

// Options that make a reading git command write a file or run another program.
const UNSAFE_GIT_OPTS = /(?:^|\s)(?:--output(?:=|\s|$)|--ext-diff\b|--textconv\b|-O\S*|--open-files-in-pager\b|--exec\b|--upload-pack\b|--receive-pack\b)/

// Branches no automatic commit or push may touch unless the adapter names others (D19 (1)).
export const DEFAULT_PROTECTED = ['main', 'master', 'develop', 'production', 'release/*']

export function protectedBranches(git: { base?: string; protected?: string[] } | undefined): string[] {
  return [...new Set([...(git?.protected ?? DEFAULT_PROTECTED), ...(git?.base ? [git.base] : [])])]
}

export interface PolicyContext {
  // Branches no unattended push may target (D19 (1)): the base and git.protected.
  protected: string[]
  // The task worktree, when known; `inside` resolves a path and says whether it is in it.
  worktree?: string
  inside: (p: string) => boolean
}

const NO_WORKTREE: PolicyContext = { protected: [], inside: () => true }

export interface Verdict {
  ok: boolean
  reason?: string
}

function words(part: string): string[] {
  return (part.match(/'[^']*'|"[^"]*"|\S+/g) ?? []).map((w) => w.replace(/^['"]|['"]$/g, ''))
}

function globMatch(pattern: string, value: string): boolean {
  return new RegExp('^' + pattern.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$').test(value)
}

// Redirections that write: anything but `2>&1`-style stream merges and `> /dev/null`; and any
// process substitution. Quoted text is ignored.
export function writesByRedirect(part: string): boolean {
  const bare = part.replace(/'[^']*'|"[^"]*"/g, "''")
  if (/[<>]\(/.test(bare)) return true
  const re = /(\d*)(>>?|&>>?)\s*(\S*)/g
  for (const m of bare.matchAll(re)) {
    const target = m[3]
    if (m[2] === '>' && /^&\d+$/.test(target)) continue
    if (target === '/dev/null') continue
    return true
  }
  return false
}

// Splits one simple command into words the way a POSIX shell would for quoting (no expansion):
// single quotes are literal, double quotes keep backslash-escaped ", \\, $ and `, and a bare backslash
// escapes the next character. Returns null when the command uses expansion or is unbalanced.
export function shellWords(cmd: string): string[] | null {
  const out: string[] = []
  let cur = ''
  let has = false
  let i = 0
  while (i < cmd.length) {
    const c = cmd[i]
    if (c === "'") {
      const end = cmd.indexOf("'", i + 1)
      if (end < 0) return null
      cur += cmd.slice(i + 1, end)
      has = true
      i = end + 1
    } else if (c === '"') {
      i++
      has = true
      for (;;) {
        if (i >= cmd.length) return null
        const d = cmd[i]
        if (d === '"') {
          i++
          break
        }
        if (d === '\\' && i + 1 < cmd.length && '"\\$`\n'.includes(cmd[i + 1])) {
          if (cmd[i + 1] !== '\n') cur += cmd[i + 1]
          i += 2
          continue
        }
        if (d === '$' || d === '`') return null
        cur += d
        i++
      }
    } else if (c === '\\') {
      if (i + 1 < cmd.length && cmd[i + 1] !== '\n') cur += cmd[i + 1]
      has = true
      i += 2
    } else if (/\s/.test(c)) {
      if (has) out.push(cur)
      cur = ''
      has = false
      i++
    } else {
      if ('$`;|&<>(){}*?[]#~'.includes(c)) return null
      cur += c
      has = true
      i++
    }
  }
  if (has) out.push(cur)
  return out
}

// A bake command the guard runs itself, outside the sandbox (D41): exactly `bake ask ...`,
// `bake handoff ...`, or `bake spec evidence <spec>` (it reads the review record the sandbox hides, D8),
// alone, with plain quoting.
export function privilegedBake(command: string): { sub: 'ask' | 'handoff' | 'spec-evidence'; args: string[] } | null {
  const words = shellWords(command.trim())
  if (!words || words[0] !== 'bake') return null
  if (words[1] === 'spec' && words[2] === 'evidence' && words.length === 4) return { sub: 'spec-evidence', args: [words[3]] }
  if (words[1] !== 'ask' && words[1] !== 'handoff') return null
  return { sub: words[1], args: words.slice(2) }
}

// Checks one simple command beyond its prefix rule: environment prefixes, redirections, git global
// options and unsafe options, branch changes, the shape of a push, and which bake subcommands run.
export function checkPart(part: string, ctx: PolicyContext): Verdict {
  if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(part)) return { ok: false, reason: 'environment assignment before a command' }
  if (writesByRedirect(part)) return { ok: false, reason: 'output redirection or process substitution' }
  const w = words(part)
  if (w[0] === 'rg' && w.some((x) => /^--pre(-glob)?(=|$)/.test(x))) return { ok: false, reason: 'rg --pre runs a program' }
  if (w[0] === 'sort' && w.slice(1).some((x) => /^-[A-Za-z]*o|^--output|^--compress-program/.test(x))) return { ok: false, reason: 'sort that writes a file or runs a program' }
  // uniq [options] [input [output]]: a second operand is a file it writes.
  if (w[0] === 'uniq' && w.slice(1).filter((x) => !x.startsWith('-')).length > 1) return { ok: false, reason: 'uniq with an output file' }
  if (w[0] === 'cd' && ctx.worktree) {
    const target = w[1] ?? ''
    if (!target || !ctx.inside(target)) return { ok: false, reason: 'cd outside the task worktree' }
  }
  if (/(^|\s|\/)\.\.(\/|\s|$)/.test(part) && /^(bash|sh|python3?|node|ruby|perl)\b/.test(w[0] ?? '')) return { ok: false, reason: '.. in a script path' }
  if (w[0] === 'bake' || /\/bake(\.ts)?$/.test(w[0] ?? '')) {
    const sub = w[1] ?? 'help'
    if (!headlessBakeAllowed(sub, w[2])) return { ok: false, reason: `bake ${sub} is for the person, not an unattended run (D10)` }
    if (w.some((x) => /^--(command|base|project|remote)(=|$)/.test(x))) return { ok: false, reason: `bake ${sub} with an override flag` }
    return { ok: true }
  }
  if (w[0] !== 'git') return { ok: true }
  let i = 1
  let hasC = false
  while (i < w.length && w[i].startsWith('-')) {
    const o = w[i]
    if (o === '-C') {
      hasC = true
      i += 2
      continue
    }
    if (o === '--no-pager' || o === '--no-optional-locks') {
      i++
      continue
    }
    return { ok: false, reason: `git global option ${o}` }
  }
  const sub = w[i] ?? ''
  if (hasC && !READ_GIT.has(sub)) return { ok: false, reason: 'git -C is only for reading' }
  if (UNSAFE_GIT_OPTS.test(part)) return { ok: false, reason: 'unsafe git option' }
  if (sub === 'branch' && w.slice(i + 1).some((x) => /^-[dDmMcCf]$|^--(delete|move|copy|force)/.test(x))) return { ok: false, reason: 'git branch that changes branches' }
  if (sub === 'push') {
    const args = w.slice(i + 1)
    if (args.some((x) => /^(-f|--force.*|--mirror|--delete|-d|--all|--tags|--prune)$/.test(x))) return { ok: false, reason: 'forced, mirror, delete or bulk push' }
    // Read the raw words: quotes, $, backslashes or a leading ':' could rename or delete the target.
    const raw = part.match(/\S+/g) ?? []
    if (raw.slice(1).some((x) => /[$`'"\\]/.test(x))) return { ok: false, reason: 'push arguments with quoting or expansion' }
    const refs = args.filter((x) => !x.startsWith('-')).slice(1)
    if (!refs.length) return { ok: false, reason: 'push without an explicit branch' }
    if (refs.some((r) => r.startsWith(':'))) return { ok: false, reason: 'push that deletes a branch' }
    for (const r of refs) {
      if (r.startsWith('+')) return { ok: false, reason: 'forced refspec' }
      const dst = (r.includes(':') ? r.split(':')[1] : r).replace(/^refs\/heads\//, '')
      if (!dst || dst === 'HEAD' || ctx.protected.some((pat) => globMatch(pat, dst))) return { ok: false, reason: `push to ${dst || 'an empty ref'}` }
    }
  }
  return { ok: true }
}

// `git -C <dir> diff ...` fits a `git diff` rule; checkPart then limits -C to reading.
function fitsPrefix(part: string, prefix: string): boolean {
  if (part === prefix || part.startsWith(prefix + ' ') || (prefix.endsWith('/') && part.startsWith(prefix))) return true
  if (!prefix.startsWith('git ')) return false
  const stripped = part.replace(/^git\s+(?:-C\s+(?:"[^"]*"|'[^']*'|\S+)\s+|--no-pager\s+|--no-optional-locks\s+)+/, 'git ')
  return stripped !== part && (stripped === prefix || stripped.startsWith(prefix + ' '))
}

export function explain(allowed: string[], tool: string, input: Record<string, unknown>, ctx: PolicyContext = NO_WORKTREE): Verdict {
  const rules = allowed.map(parse).filter((r) => toolMatches(r.tool, tool))
  if (!rules.length) return { ok: false, reason: `${tool} is not in headless.allowed_tools` }
  if (tool !== 'Bash') return rules.some((r) => r.prefix === null) ? { ok: true } : { ok: false, reason: `${tool} is only allowed with a prefix` }
  const command = typeof input.command === 'string' ? input.command : ''
  const parts = commandParts(command)
  if (!parts.length) return { ok: false, reason: 'empty command' }
  for (const part of parts) {
    // A bare `<tool> --version` (a name on PATH, no path) only reports a version; the sandbox contains it (D41).
    const versionOnly = /^[A-Za-z0-9._+-]+ (--version|-V|version)$/.test(part)
    if (!versionOnly && !rules.some((r) => r.prefix === null || fitsPrefix(part, r.prefix))) return { ok: false, reason: `${part.slice(0, 100)} is not allowed` }
    const v = checkPart(part, ctx)
    if (!v.ok) return v
  }
  return { ok: true }
}

export function isAllowed(allowed: string[], tool: string, input: Record<string, unknown>, ctx: PolicyContext = NO_WORKTREE): boolean {
  return explain(allowed, tool, input, ctx).ok
}

// Tools for `claude --allowedTools`, the same list the guard enforces.
export function allowedToolsArg(allowed: string[]): string {
  return allowed.join(',')
}
