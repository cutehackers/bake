// Headless permission rules (D31). Pure: does a tool call fit an allowed-tools list?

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
  'Bash(git status:*)',
  'Bash(git diff:*)',
  'Bash(git log:*)',
  'Bash(git show:*)',
  'Bash(git add:*)',
  'Bash(git commit:*)',
  'Bash(ls:*)',
  'Bash(cat:*)',
  'Bash(rg:*)',
  'Bash(bake:*)',
]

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

// Splits a shell command on control operators so each part must be allowed on its own.
export function commandParts(command: string): string[] {
  return command
    .split(/&&|\|\||;|\||\n|`|\$\(/)
    .map((s) => s.trim())
    .filter(Boolean)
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
    const bare = part.replace(/^(?:[A-Z_][A-Z0-9_]*=\S*\s+)+/, '')
    return rules.some((r) => r.prefix !== null && (bare === r.prefix || bare.startsWith(r.prefix + ' ') || (r.prefix.endsWith('/') && bare.startsWith(r.prefix))))
  })
}

// Tools for `claude --allowedTools`, the same list the guard enforces.
export function allowedToolsArg(allowed: string[]): string {
  return allowed.join(',')
}
