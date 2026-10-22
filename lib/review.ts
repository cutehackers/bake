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
  return { verdict, ready: /^ready\b/i.test(verdict), sensitive, lines }
}

export function isReviewerAgent(agentType: string | undefined): boolean {
  return /^(?:[\w-]+:)?bake-reviewer$/.test(agentType ?? '')
}
