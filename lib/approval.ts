// D111: the bake command an interactive approval gate answer stands for. Pure: no node built-ins.

interface AskQuestion {
  question?: string
  header?: string
  options?: { label?: string }[]
}

const starts = (answer: string | undefined, word: string) => typeof answer === 'string' && answer.trim().toLowerCase().startsWith(word.toLowerCase())

// Each result is one `bake` argument list. `specId` is the spec of the task the session holds.
export function gateApprovals(input: { questions?: AskQuestion[]; answers?: Record<string, string> }, ctx: { specId: string | null }): string[][] {
  const qs = Array.isArray(input.questions) ? input.questions : []
  const answerOf = (header: string) => {
    const q = qs.find((x) => (x.header ?? '').trim().toLowerCase() === header.toLowerCase())
    return q ? { q, a: input.answers?.[String(q.question ?? '')] } : null
  }
  const out: string[][] = []
  const spec = answerOf('Spec gate')
  if (spec && ctx.specId && starts(spec.a, 'Approve')) out.push(['spec', 'mark', ctx.specId, 'approved'])
  const verify = answerOf('Verify command')
  const location = answerOf('Spec location')
  const unattended = answerOf('Unattended runs')
  if (verify || location || unattended) {
    const args = ['adapter', 'approve']
    if (verify && typeof verify.a === 'string') {
      const labels = (verify.q.options ?? []).map((o) => String(o.label ?? ''))
      if (starts(verify.a, 'Yes')) args.push('--verify')
      else if (!labels.includes(verify.a) && verify.a.trim()) args.push('--verify-command', verify.a.trim())
    }
    if (location && starts(location.a, 'User')) args.push('--specs', 'user')
    else if (location && starts(location.a, 'Project')) args.push('--specs', 'project')
    if (unattended && starts(unattended.a, 'Turn on')) args.push('--unattended')
    out.push(args)
  }
  return out
}
