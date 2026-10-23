// Event -> stage rules (SPEC D15, D18). The only place that turns tool events into stage ids.
// Pure: the hooks and the mod both import it.

import type { Adapter, BakeEvent, StageRule, StageState } from './types.ts'
import { commandParts } from './headless.ts'

// A typed slash command and a model-invoked Skill call for the same entry within this window count once.
export const ENTRY_MERGE_MS = 60_000

export interface DetectResult {
  state: StageState
  changed: boolean
  rule: StageRule | null
}

// Calls made inside a subagent carry an agent id; they never move the main session's stage
// (spike S3: otherwise `verify.sh` inside an implementer reads as verify).
export function isSubagentCall(ev: BakeEvent): boolean {
  return ev.kind === 'tool' && typeof ev.agentId === 'string' && ev.agentId.length > 0
}

export function fieldValue(ev: BakeEvent, field: string | undefined): string {
  if (ev.kind === 'prompt') return ev.text
  if (ev.kind === 'subagent_stop') return ev.agentType
  if (!field) return ''
  let cur: unknown = ev.input
  for (const part of field.split('.')) {
    if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part]
    } else {
      return ''
    }
  }
  if (typeof cur === 'string') return cur
  if (cur === undefined || cur === null) return ''
  return JSON.stringify(cur)
}

function phaseOf(ev: BakeEvent): StageRule['on'] {
  if (ev.kind === 'prompt') return 'prompt'
  if (ev.kind === 'subagent_stop') return 'subagent_stop'
  return ev.phase
}

const regexCache = new Map<string, RegExp | null>()

function compile(source: string, flags = ''): RegExp | null {
  const key = flags + '\u0000' + source
  if (!regexCache.has(key)) {
    try {
      regexCache.set(key, new RegExp(source, flags))
    } catch {
      regexCache.set(key, null)
    }
  }
  return regexCache.get(key) ?? null
}

// Returns the regex match (or an empty match when the rule has no `match`), or null.
export function ruleMatches(rule: StageRule, ev: BakeEvent, state: StageState): RegExpExecArray | string[] | null {
  if (rule.on !== phaseOf(ev)) return null
  if (rule.when && !rule.when.includes(state.stage ?? 'none')) return null
  if (rule.tool !== undefined) {
    if (ev.kind !== 'tool') return null
    const re = compile(`^(?:${rule.tool})$`)
    if (!re || !re.test(ev.tool)) return null
  }
  if (rule.match !== undefined) {
    const re = compile(rule.match, rule.flags)
    if (!re) return null
    re.lastIndex = 0
    return re.exec(fieldValue(ev, rule.field))
  }
  return []
}

export function findRule(
  adapter: Adapter,
  ev: BakeEvent,
  state: StageState,
): { rule: StageRule; m: RegExpExecArray | string[] } | null {
  for (const rule of adapter.stage_map) {
    const m = ruleMatches(rule, ev, state)
    if (m) return { rule, m }
  }
  return null
}

// "$1" in a rule's route takes the first capture group of its match.
function routeOf(rule: StageRule, m: RegExpExecArray | string[]): string | undefined {
  if (!rule.route) return undefined
  return rule.route.replace(/\$(\d)/g, (_, d: string) => m[Number(d)] ?? '')
}

function sameState(a: StageState, b: StageState): boolean {
  return (
    a.stage === b.stage &&
    a.route === b.route &&
    a.waiting === b.waiting &&
    a.uncertain === b.uncertain &&
    a.actor === b.actor &&
    a.done.length === b.done.length &&
    a.done.every((d, i) => d === b.done[i])
  )
}

// A pull request opened when `gh pr create` or `bake handoff` printed its URL. The result is read after the
// call, so a failed push or a URL from another command (gh pr view) is not an opening.
const PR_COMMAND = /(?:^|[\s;&|(])(?:gh\s+pr\s+create|(?:\S*\/)?bake(?:\.ts)?\s+handoff)(?:\s|$)/
const PR_URL = /https?:\/\/[^\s"'\\]+\/pull\/\d+/

// `bake task new|bind|unbind` prints `task: <id>` or `task: none` as its first line (D45). Only a command part
// that is itself `bake task ...` counts, so quoted text inside another command never binds. The result is read,
// so a failed bind (no task line) does not bind. `bake task end` prints `task: <id> ended <reason>`, not a binding.
const TASK_COMMAND = /^(?:\w+=\S*\s+)*(?:node\s+)?(?:\S*\/)?bake(?:\.ts)?\s+task\s+(?:new|bind|unbind)(?:\s|$)/
// A line start is a real newline, an escaped one (a JSON-encoded result) or the start of a JSON string.
const TASK_LINE = /(?:^|\n|\\n|")task: ([A-Za-z0-9][A-Za-z0-9._-]*)(?=\r|\n|\\r|\\n|"|$)/g

function responseText(response: unknown): string {
  return typeof response === 'string' ? response : JSON.stringify(response ?? '')
}

export function postInput(input: Record<string, unknown>, response: unknown): Record<string, unknown> {
  const command = typeof input.command === 'string' ? input.command : ''
  let out = input
  if (PR_COMMAND.test(command)) {
    const url = PR_URL.exec(responseText(response))?.[0]
    if (url) out = { ...out, _pr_opened: url }
  }
  if (command && commandParts(command).some((p) => TASK_COMMAND.test(p))) {
    // The first task line: the bake task command prints it first, and later output of a chained command
    // (`bake task new t && cat notes.md`) must not override it.
    const id = new RegExp(TASK_LINE.source).exec(responseText(response))?.[1]
    if (id) out = { ...out, _task: id }
  }
  return out
}

// What a post-call Bash event does to the session's task pointer (D45): an id binds, null unbinds,
// undefined leaves it. Calls inside a subagent leave it, like the stage (isSubagentCall).
export function taskBinding(ev: BakeEvent): string | null | undefined {
  if (ev.kind !== 'tool' || ev.phase !== 'post' || ev.tool !== 'Bash' || isSubagentCall(ev)) return undefined
  const task = ev.input._task
  if (typeof task !== 'string' || !task) return undefined
  return task === 'none' ? null : task
}

// Applies one event. Returns the same state object when nothing changed. A Bash command chained with
// &&, ; or | is applied part by part, in order: `... && bake stage triage && bake route direct` announces both.
export function detect(adapter: Adapter, state: StageState, ev: BakeEvent, now: number): DetectResult {
  if (isSubagentCall(ev)) return { state, changed: false, rule: null }
  const command = ev.kind === 'tool' && ev.tool === 'Bash' ? fieldValue(ev, 'command') : ''
  const parts = command ? commandParts(command) : []
  if (parts.length > 1 && ev.kind === 'tool') {
    let cur: DetectResult = { state, changed: false, rule: null }
    for (const part of parts) {
      const r = detectOne(adapter, cur.state, { ...ev, input: { ...ev.input, command: part } }, now)
      if (r.rule) cur = { state: r.state, changed: cur.changed || r.changed, rule: r.rule }
    }
    return cur
  }
  return detectOne(adapter, state, ev, now)
}

function detectOne(adapter: Adapter, state: StageState, ev: BakeEvent, now: number): DetectResult {
  const found = findRule(adapter, ev, state)
  if (!found) return { state, changed: false, rule: null }
  const { rule, m } = found

  let next: StageState = { ...state, done: [...state.done] }

  if (rule.reset) {
    const recent = state.entered_at !== null && now - state.entered_at < ENTRY_MERGE_MS
    if (recent && state.stage === (rule.stage ?? 'intake')) {
      return { state, changed: false, rule }
    }
    next = { ...next, stage: null, route: null, done: [], waiting: false, uncertain: false, actor: null, entered_at: now }
  }

  if (rule.stage && rule.stage !== next.stage) {
    if (next.stage && !next.done.includes(next.stage)) next.done.push(next.stage)
    for (const ps of rule.passes ?? []) if (ps !== rule.stage && !next.done.includes(ps)) next.done.push(ps)
    next.stage = rule.stage
    next.waiting = false
    next.uncertain = false
    next.actor = rule.actor ?? null
  } else if (rule.actor !== undefined) {
    next.actor = rule.actor
  }

  const route = routeOf(rule, m)
  if (route && (rule.force_route || next.route === null)) next.route = route
  if (rule.wait === 'start') next.waiting = true
  if (rule.wait === 'end') next.waiting = false
  if (rule.uncertain) next.uncertain = true

  if (sameState(state, next) && !rule.reset) return { state, changed: false, rule }
  next.updated_at = now
  return { state: next, changed: true, rule }
}
