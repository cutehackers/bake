// bake-reviewer verdict lines (D19 (3)). Pure.

export interface Verdict {
  verdict: string
  ready: boolean
  sensitive: string | null
  lines: string[]
}

const LINE = /^[\s`>*_-]*(판정|민감 변경|수용 근거)\s*:\s*(.+?)[\s`*_]*$/

export function parseVerdict(message: string | null | undefined): Verdict | null {
  if (!message) return null
  let verdict: string | null = null
  let sensitive: string | null = null
  let evidence: string | null = null
  const lines: string[] = []
  for (const raw of message.split('\n')) {
    const m = LINE.exec(raw)
    if (!m) continue
    lines.push(`${m[1]}: ${m[2]}`)
    if (m[1] === '판정') verdict = m[2]
    else if (m[1] === '민감 변경') sensitive = m[2]
    else evidence = m[2]
  }
  if (verdict === null) return null
  // Only the exact value counts: a copied template line ("Ready to merge | Changes required") is not ready.
  // 수용 근거 (D49): no line or 해당 없음 keeps today's result (direct path, A13). k/n counts only when k == n.
  // Anything else (k < n, k > n, no numbers) is not ready.
  const counts = evidence === null ? null : /^(\d+)\s*\/\s*(\d+)$/.exec(evidence.trim())
  const evidenced = evidence === null || evidence.trim() === '해당 없음' || (counts !== null && Number(counts[1]) === Number(counts[2]))
  return { verdict, ready: evidenced && /^ready to merge[.!]?$/i.test(verdict.trim()), sensitive, lines }
}

export function isReviewerAgent(agentType: string | undefined): boolean {
  // Only bake's own reviewer: a project agent with the same bare name does not count (D19 (3)).
  return agentType === 'bake:bake-reviewer'
}
