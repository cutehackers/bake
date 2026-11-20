// Which open inbox items bake closes by itself (D99, D101) and which items a person's command answers (D100).
// Pure: no node built-ins. The caller reads the items, asks gh for PR states, and writes the answers.

export const STATUS_KINDS = ['pr-ready', 'push-gate', 'failed', 'verify-weak'] as const
export const PROPOSAL_KINDS = ['improvement', 'promotion', 'gate-reduction', 'rollback', 'project-proposal', 'mixed-flow'] as const

export type CloseReason = 'pr-merged' | 'pr-closed' | 'superseded' | 'branch-gone' | 'handed-off'
export type PrStateName = 'open' | 'merged' | 'closed' | 'none' | 'error'

export interface ClosableItem {
  id: string
  kind: string
  title: string
  created_at: string
  branch?: string | null
  cause?: string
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

// D104 (1): the sha a title names when it names no branch (a review record for a commit).
const TITLE_SHA = /^no bake-reviewer Ready record for ([0-9a-f]{7,40})$/

// What gh is asked about for this item: its branch, else a pr-ready item's PR address, else `sha:<sha>`
// for a title that names only a commit.
export function prRef(it: ClosableItem): string | null {
  const branch = itemBranch(it)
  if (branch) return branch
  const url = it.details?.url
  if (it.kind === 'pr-ready' && typeof url === 'string' && url) return url
  const sha = TITLE_SHA.exec(it.title)
  return sha ? `sha:${sha[1]}` : null
}

// D103: what failed. A failed item's title without its branch, shas and numbers; for the other status kinds
// the kind, since each run judges the whole branch again. An item's own `cause` wins.
export function itemCause(it: ClosableItem): string {
  if (typeof it.cause === 'string' && it.cause) return it.cause
  if (it.kind !== 'failed') return it.kind
  let t = it.title
  const branch = itemBranch(it)
  if (branch) t = t.split(branch).join('{branch}')
  return t.replace(/\b[0-9a-f]{7,40}\b/g, '{sha}').replace(/\d+/g, '#').trim()
}

const sameKey = (a: ClosableItem, b: ClosableItem): boolean => {
  const ba = itemBranch(a)
  return Boolean(ba) && a.kind === b.kind && ba === itemBranch(b) && itemCause(a) === itemCause(b)
}

// D103: the open items a just-written status item replaces: same kind, branch and cause, and older.
export function supersededBy(open: ClosableItem[], fresh: ClosableItem): string[] {
  if (!isStatusKind(fresh.kind) || !itemBranch(fresh)) return []
  return open.filter((it) => it.id !== fresh.id && sameKey(it, fresh) && !newer(it, fresh)).map((it) => it.id).sort()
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

// D104 (2): the branches to look for on the remote and in the main checkout: those of open status items
// whose ref gh answered `none` (no pull request).
export function branchesToCheck(items: ClosableItem[], prStates: Record<string, PrStateName>): string[] {
  const out = new Set<string>()
  for (const it of items) {
    if (!isStatusKind(it.kind)) continue
    const branch = itemBranch(it)
    if (branch && prStates[branch] === 'none') out.add(branch)
  }
  return [...out].sort()
}

// D99, D103, D104: open status items to close. (2) An item with a newer item of the same kind, branch and
// cause is superseded. (1) Every other item whose PR was merged or closed is closed for that; one with no PR
// whose branch is gone everywhere (`gone`) is branch-gone. An item whose branch stays unknown is handed-off
// once a newer pr-ready item exists in `all` (every item of the project, answered or not). Items that are not
// status items are never in the result. `items` are the open items only.
export function closeDecisions(
  items: ClosableItem[],
  prStates: Record<string, PrStateName>,
  opts: { gone?: Set<string>; all?: ClosableItem[] } = {},
): CloseDecision[] {
  const status = items.filter((it) => isStatusKind(it.kind))
  const out: CloseDecision[] = []
  const handedOff = (opts.all ?? items).filter((it) => it.kind === 'pr-ready')
  for (const it of status) {
    const branch = itemBranch(it)
    if (branch && status.some((o) => o !== it && sameKey(o, it) && newer(o, it))) {
      out.push({ id: it.id, reason: 'superseded' })
      continue
    }
    const ref = prRef(it)
    const st = ref ? prStates[ref] : undefined
    if (st === 'merged') out.push({ id: it.id, reason: 'pr-merged' })
    else if (st === 'closed') out.push({ id: it.id, reason: 'pr-closed' })
    else if (st === 'none' && branch && opts.gone?.has(branch)) out.push({ id: it.id, reason: 'branch-gone' })
    else if (!ref && handedOff.some((p) => p !== it && newer(p, it))) out.push({ id: it.id, reason: 'handed-off' })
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
