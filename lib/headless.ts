// Headless permission rules (D31). Pure: does a tool call fit an allowed-tools list?

// Read-only commands every unattended run may use, on top of the adapter's list (D31). None of them
// writes files, changes git state, or reaches the network.
export const READ_ONLY_BASH = [
  'git status', 'git diff', 'git log', 'git show', 'git ls-files', 'git ls-tree', 'git rev-parse',
  'git branch --show-current', 'git merge-base', 'git blame', 'git grep', 'git cat-file',
  'cat', 'head', 'tail', 'wc', 'sort', 'uniq', 'cut', 'tr', 'ls', 'pwd', 'echo', 'printf', 'grep', 'rg',
  'diff', 'basename', 'dirname', 'realpath', 'which', 'date', 'stat', 'file', 'true', 'cd',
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
  'Bash(bake:*)',
]

// What an unattended run of this adapter may use: the read-only set plus the adapter's list.
export function effectiveAllowed(adapterList: string[] | undefined): string[] {
  return [...new Set([...META_TOOLS, ...READ_ONLY_BASH, ...(adapterList ?? DEFAULT_ALLOWED_TOOLS)])]
}

// `git -C <dir> diff` is `git diff` for permission purposes; leading VAR=value pairs are dropped.
export function normalizeCommand(part: string): string {
  let bare = part.replace(/^(?:[A-Z_][A-Z0-9_]*=\S*\s+)+/, '')
  bare = bare.replace(/^git\s+(?:-C\s+(?:"[^"]*"|'[^']*'|\S+)\s+|-c\s+\S+\s+|--no-pager\s+)+/, 'git ')
  return bare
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
        heredocs.push(m[2])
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
        const delim = heredocs.shift()!
        const lines = command.slice(i).split('\n')
        let consumed = 0
        let found = false
        for (const line of lines) {
          consumed += line.length + 1
          if (line.replace(/^\t+/, '') === delim) {
            found = true
            break
          }
        }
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

export function isAllowed(allowed: string[], tool: string, input: Record<string, unknown>): boolean {
  const rules = allowed.map(parse).filter((r) => toolMatches(r.tool, tool))
  if (!rules.length) return false
  if (rules.some((r) => r.prefix === null)) return true
  if (tool !== 'Bash') return false
  const command = typeof input.command === 'string' ? input.command : ''
  const parts = commandParts(command)
  if (!parts.length) return false
  return parts.every((part) => {
    const bare = normalizeCommand(part)
    return rules.some((r) => r.prefix !== null && (bare === r.prefix || bare.startsWith(r.prefix + ' ') || (r.prefix.endsWith('/') && bare.startsWith(r.prefix))))
  })
}

// Tools for `claude --allowedTools`, the same list the guard enforces.
export function allowedToolsArg(allowed: string[]): string {
  return allowed.join(',')
}
