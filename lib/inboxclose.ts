// Which open inbox items bake closes by itself (D99, D101) and which items a person's command answers (D100).
// Pure: no node built-ins. The caller reads the items, asks gh for PR states, and writes the answers.

export const STATUS_KINDS = ['pr-ready', 'push-gate', 'failed', 'verify-weak'] as const
export const PROPOSAL_KINDS = ['improvement', 'promotion', 'gate-reduction', 'rollback', 'project-proposal', 'mixed-flow'] as const

export type CloseReason = 'pr-merged' | 'pr-closed' | 'superseded'
export type PrStateName = 'open' | 'merged' | 'closed' | 'none' | 'error'

export interface ClosableItem {
  id: string
  kind: string
  title: string
  created_at: string
  branch?: string | null
  body?: string
  details?: Record<string, unknown>
}

export interface CloseDecision {
  id: string
  reason: CloseReason
}

export function isStatusKind(kind: string): boolean {
  return (STATUS_KINDS as readonly string[]).includes(kind)
}

export function isProposalKind(kind: string): boolean {
  return (PROPOSAL_KINDS as readonly string[]).includes(kind)
}

// Branch names in the titles bake wrote before items carried `branch` (D101). Titles that name no branch
// (a review record for a sha, a dirty tree) give null and the item stays.
const TITLE_BRANCH: RegExp[] = [
  /push gate found \d+ finding\(s\) on (\S+)$/,
  /^not pushing (\S+?):/,
  /^gh pr create failed for (\S+)$/,
  /^push of (\S+) failed$/,
  /still requires changes on (\S+) after \d+ rounds$/,
  /^(\S+) is waiting for a person after/,
]

export function itemBranch(it: ClosableItem): string | null {
  if (typeof it.branch === 'string' && it.branch) return it.branch
  for (const re of TITLE_BRANCH) {
    const m = re.exec(it.title)
    if (m) return m[1]
  }
  return null
}

// What gh is asked about for this item: its branch, else a pr-ready item's PR address.
export function prRef(it: ClosableItem): string | null {
  const branch = itemBranch(it)
  if (branch) return branch
  const url = it.details?.url
  return it.kind === 'pr-ready' && typeof url === 'string' && url ? url : null
}

// The refs to ask gh about: one per ref of an open status item.
export function refsToCheck(items: ClosableItem[]): string[] {
  const refs = new Set<string>()
  for (const it of items) {
    if (!isStatusKind(it.kind)) continue
    const ref = prRef(it)
    if (ref) refs.add(ref)
  }
  return [...refs].sort()
}

const newer = (a: ClosableItem, b: ClosableItem) => a.created_at > b.created_at || (a.created_at === b.created_at && a.id > b.id)

// D99: open status items to close. (2) An item with a newer item of the same kind and branch is superseded.
// (1) Every other item whose PR was merged or closed is closed for that. Items that are not status items,
// or whose branch is unknown, are never in the result. `items` are the open items only.
export function closeDecisions(items: ClosableItem[], prStates: Record<string, PrStateName>): CloseDecision[] {
  const status = items.filter((it) => isStatusKind(it.kind))
  const latest = new Map<string, ClosableItem>()
  for (const it of status) {
    const branch = itemBranch(it)
    if (!branch) continue
    const key = `${it.kind}\u0000${branch}`
    const cur = latest.get(key)
    if (!cur || newer(it, cur)) latest.set(key, it)
  }
  const out: CloseDecision[] = []
  for (const it of status) {
    const branch = itemBranch(it)
    if (branch && latest.get(`${it.kind}\u0000${branch}`) !== it) {
      out.push({ id: it.id, reason: 'superseded' })
      continue
    }
    const ref = prRef(it)
    const st = ref ? prStates[ref] : undefined
    if (st === 'merged') out.push({ id: it.id, reason: 'pr-merged' })
    else if (st === 'closed') out.push({ id: it.id, reason: 'pr-closed' })
  }
  return out.sort((a, b) => a.id.localeCompare(b.id))
}

// D100: the open proposal items a person's command decides. `gates accept|revert <kind>` answers the
// gate-reduction items that name that command; `improve accept|reject|rollback <id>` the improvement or
// rollback items that name that candidate.
export type PersonCommand = { cmd: 'gates'; action: 'accept' | 'revert'; kind: string } | { cmd: 'improve'; action: 'accept' | 'reject' | 'rollback'; id: string }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function itemsDecidedBy(items: ClosableItem[], c: PersonCommand): string[] {
  return items
    .filter((it) => {
      const body = it.body ?? ''
      if (c.cmd === 'gates') return it.kind === 'gate-reduction' && new RegExp(`bake gates ${c.action} ${esc(c.kind)}(?:\\s|$)`).test(body)
      if (c.action === 'rollback') return it.kind === 'rollback' && (it.id === `rollback-${c.id}` || new RegExp(`bake improve rollback ${esc(c.id)}(?:\\s|$)`).test(body))
      if (it.kind !== 'improvement') return false
      if (it.details?.candidate === c.id) return true
      if (new RegExp(`^evaluation of ${esc(c.id)} stopped`).test(it.title)) return true
      return new RegExp(`bake improve (?:accept|reject) ${esc(c.id)}(?:\\s|$)`).test(body)
    })
    .map((it) => it.id)
}
