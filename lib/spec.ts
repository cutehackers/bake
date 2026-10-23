// D44 spec folders: one /bake spec is specs/<spec-id>/, <spec-id> = YYYY-MM-DD-<slug>. Its status is the
// last readable line of status.jsonl, which only `bake spec mark` appends.

export const SPEC_STATUSES = ['draft', 'approved', 'implemented', 'abandoned'] as const
export type SpecStatus = (typeof SPEC_STATUSES)[number]

export interface SpecStatusLine {
  at: string
  status: SpecStatus
  branch?: string
  pr?: string
}

export function isSpecStatus(s: string): s is SpecStatus {
  return (SPEC_STATUSES as readonly string[]).includes(s)
}

export function specSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '')
}

export function isSpecId(id: string): boolean {
  return /^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*$/.test(id)
}

// No status file or no readable line: draft. Broken lines are skipped, as in task events (§8).
export function specStatus(text: string): SpecStatus {
  let cur: SpecStatus = 'draft'
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      const s = (JSON.parse(line) as { status?: string }).status
      if (s && isSpecStatus(s)) cur = s
    } catch {
      // skipped
    }
  }
  return cur
}
