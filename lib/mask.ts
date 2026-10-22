// Secret patterns (D19, taken from the team push gate's pattern list) and code removal (D32). Pure.

export interface SecretPattern {
  name: string
  // "all": any file; "code": skip test fixtures when scanning diffs.
  where: 'all' | 'code'
  re: RegExp
}

const Q = `["']`
const NQ = `[^"'\\s]`

export const SECRET_PATTERNS: SecretPattern[] = [
  { name: 'private key', where: 'all', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'AWS access key', where: 'all', re: /AKIA[0-9A-Z]{16}/ },
  { name: 'GitHub token', where: 'all', re: /(?:ghp|gho|ghs|ghu)_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{20,}/ },
  { name: 'Slack token', where: 'all', re: /xox[abprs]-[A-Za-z0-9-]{10,}/ },
  { name: 'Google API key', where: 'all', re: /AIza[0-9A-Za-z_-]{35}/ },
  { name: 'API secret key', where: 'all', re: /sk-[A-Za-z0-9_-]{20,}/ },
  {
    name: 'quoted credential',
    where: 'code',
    re: new RegExp(
      `(?:api[_-]?key|secret|passw(?:or)?d|access[_-]?token|client[_-]?secret)${Q}?\\s*[:=]\\s*${Q}${NQ}{8,}${Q}`,
      'i',
    ),
  },
]

export interface MaskResult {
  text: string
  // Names of the patterns that were masked, one per hit.
  hits: string[]
}

export function maskSecrets(text: string): MaskResult {
  const hits: string[] = []
  let out = text
  for (const p of SECRET_PATTERNS) {
    const g = new RegExp(p.re.source, p.re.flags.includes('g') ? p.re.flags : p.re.flags + 'g')
    out = out.replace(g, () => {
      hits.push(p.name)
      return `[REDACTED:${p.name}]`
    })
  }
  return { text: out, hits }
}

export function findSecrets(text: string): string[] {
  return SECRET_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.name)
}

export const CODE_OMITTED = '[code omitted: see refs]'

export interface CodeStripResult {
  text: string
  blocks: number
}

// Removes fenced code blocks and indented code blocks; inline `identifiers` stay.
export function stripCode(text: string): CodeStripResult {
  let blocks = 0
  let out = text.replace(/(^|\n)[ \t]*(```|~~~)[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$)/g, (_m, lead: string) => {
    blocks += 1
    return `${lead}${CODE_OMITTED}`
  })
  // An unterminated fence: drop everything after it.
  out = out.replace(/(^|\n)[ \t]*(```|~~~)[^\n]*(\n[\s\S]*)?$/, (_m, lead: string) => {
    blocks += 1
    return `${lead}${CODE_OMITTED}`
  })
  // Long inline code spans look like pasted code, not identifiers.
  out = out.replace(/`([^`\n]{120,})`/g, () => {
    blocks += 1
    return CODE_OMITTED
  })
  return { text: out, blocks }
}

// Both steps, for any free text that goes into $BAKE_HOME.
export function sanitize(text: string): { text: string; secrets: string[]; codeBlocks: number } {
  const code = stripCode(text)
  const masked = maskSecrets(code.text)
  return { text: masked.text, secrets: masked.hits, codeBlocks: code.blocks }
}
