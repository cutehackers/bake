// bake-reviewer verdict lines (D19 (3)). Pure.

export interface Verdict {
  verdict: string
  ready: boolean
  sensitive: string | null
  lines: string[]
}

const LINE = /^[\s`>*_-]*(판정|민감 변경)\s*:\s*(.+?)[\s`*_]*$/

export function parseVerdict(message: string | null | undefined): Verdict | null {
  if (!message) return null
  let verdict: string | null = null
  let sensitive: string | null = null
  const lines: string[] = []
  for (const raw of message.split('\n')) {
    const m = LINE.exec(raw)
    if (!m) continue
    lines.push(`${m[1]}: ${m[2]}`)
    if (m[1] === '판정') verdict = m[2]
    else sensitive = m[2]
  }
  if (verdict === null) return null
  // Only the exact value counts: a copied template line ("Ready to merge | Changes required") is not ready.
  return { verdict, ready: /^ready to merge[.!]?$/i.test(verdict.trim()), sensitive, lines }
}

export function isReviewerAgent(agentType: string | undefined): boolean {
  // Only bake's own reviewer: a project agent with the same bare name does not count (D19 (3)).
  return agentType === 'bake:bake-reviewer'
}
