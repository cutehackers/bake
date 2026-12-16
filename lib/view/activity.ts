// spec 2026-12-16-pane-activity D2–D5: what the pane's Activity says, as a model. A row per stay in a stage, with how
// long it took and one line of what happened; the running stage is open with its latest lines. Pure; lib/draw and
// mod/view.ts only draw it.

import { maskSecrets } from '../mask.ts'
import type { BakeEvent } from '../types.ts'
import type { StageSpan } from '../record/timeline.ts'

// One thing the session did, kept in memory by the mod (never written): an edit, a command, an agent, a question.
export interface LiveLine {
  at: number
  task: string | null
  stage: string | null
  kind: 'edit' | 'run' | 'agent' | 'ask'
  text: string
  // edit: the file, to count distinct files.
  path?: string
}

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const BAKE_CMD = /^\s*(?:\.?\/?(?:bin\/)?bake)(?:\s|$)/
const TEXT_MAX = 80

const tail = (path: string, n = 3): string => path.split('/').filter(Boolean).slice(-n).join('/')

// The live line of a tool call that is about to run, or null when it is not worth a line: reads, searches, bake's own
// commands (the stage rows already say them) and the call's result.
export function liveLine(ev: BakeEvent, now: number, stage: string | null, task: string | null): LiveLine | null {
  const base = { at: now, task, stage }
  if (ev.kind === 'subagent_stop') return { ...base, kind: 'agent', text: `${ev.agentType.replace(/^[\w-]+:/, '')} finished` }
  if (ev.kind !== 'tool' || ev.phase !== 'pre') return null
  const input = ev.input ?? {}
  if (EDIT_TOOLS.has(ev.tool)) {
    const p = input.file_path ?? input.notebook_path
    if (typeof p !== 'string' || !p) return null
    return { ...base, kind: 'edit', text: `${ev.tool === 'Write' ? 'Write' : 'Edit'} → ${tail(p)}`, path: p }
  }
  if (ev.tool === 'Bash') {
    const cmd = typeof input.command === 'string' ? input.command.split('\n')[0].trim() : ''
    if (!cmd || BAKE_CMD.test(cmd)) return null
    const text = maskSecrets(cmd).text
    return { ...base, kind: 'run', text: 'Run ' + (text.length > TEXT_MAX ? text.slice(0, TEXT_MAX - 1) + '…' : text) }
  }
  if (ev.tool === 'Agent' || ev.tool === 'Task') {
    const d = input.description ?? input.subagent_type
    return { ...base, kind: 'agent', text: 'Agent → ' + (typeof d === 'string' && d ? maskSecrets(d).text.slice(0, TEXT_MAX) : 'subagent') }
  }
  if (ev.tool === 'AskUserQuestion') return { ...base, kind: 'ask', text: 'Asked you a question' }
  return null
}

export type RowMark = 'done' | 'current' | 'waiting' | 'failed'

export interface ActivityDetail {
  at: number
  // dot: something done. fail: a check failed or the stage stopped. ok: a check passed, a push or a pull request.
  mark: 'dot' | 'fail' | 'ok'
  text: string
}

export interface ActivityRow {
  key: string
  label: string
  mark: RowMark
  // `5m` for a finished stay; empty for the running one, which has `since`.
  dur: string
  // When the running stay began (the pane has no timer, so it says `since 15:38`, not a growing count); else null.
  since: number | null
  note: string
  open: boolean
  // A finished row with lines can be opened or closed by a press; the running row is always open.
  expandable: boolean
  detail: ActivityDetail[]
  // Lines left out above the shown ones.
  hidden: number
}

export interface ActivityModel {
  rows: ActivityRow[]
  // Earlier stays left out above the rows.
  hiddenRows: number
}

export const MAX_ROWS = 8
const RUNNING_LINES = 5
const OPEN_LINES = 12
const WAIT_NOTE_MS = 30_000

export function fmtDur(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h}h ${m % 60}m` : `${h}h`
}

function ordinal(n: number): string {
  const tl = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${tl}`
}

export interface ActivityInput {
  spans: StageSpan[]
  label: (stage: string) => string
  live: LiveLine[]
  // Only the lines of this task are counted.
  taskId: string | null
  // Keys of finished rows the person opened.
  open: string[]
  ended: boolean
}

export function activityModel(o: ActivityInput): ActivityModel | null {
  if (!o.spans.length) return null
  const mine = o.live.filter((l) => l.task === o.taskId)
  const all = o.spans.map((sp, i): ActivityRow => {
    const key = String(i)
    const running = i === o.spans.length - 1 && sp.end === null && !o.ended
    const lines = mine.filter((l) => l.at >= sp.start && (sp.end === null || l.at < sp.end))
    const lastVerify = [...sp.notes].reverse().find((n) => n.kind === 'verify')
    const abandoned = !running && sp.endedAs === 'abandoned'
    const mark: RowMark = running ? (sp.waiting ? 'waiting' : 'current') : abandoned || (lastVerify && lastVerify.ok === false) ? 'failed' : 'done'
    const files = new Set(lines.filter((l) => l.kind === 'edit').map((l) => l.path ?? l.text)).size
    const parts: string[] = []
    if (sp.backFrom) parts.push(`again after ${o.label(sp.backFrom)}`)
    if (files) parts.push(`${files} file${files === 1 ? '' : 's'} edited`)
    if (lastVerify && !running) parts.push(lastVerify.text)
    if (abandoned) parts.push('abandoned')
    if (running && sp.waiting) parts.push('waiting for you')
    else if (sp.waitedMs >= WAIT_NOTE_MS) parts.push(`waited ${fmtDur(sp.waitedMs)} for you`)
    const merged: ActivityDetail[] = [
      ...sp.notes.map((n): ActivityDetail => ({ at: n.at, mark: n.kind === 'blocked' || n.ok === false ? 'fail' : 'ok', text: n.text })),
      ...lines.map((l): ActivityDetail => ({ at: l.at, mark: 'dot', text: l.text })),
    ].sort((a, b) => a.at - b.at)
    const open = running || o.open.includes(key)
    const cap = running ? RUNNING_LINES : OPEN_LINES
    const shown = open ? merged.slice(-cap) : []
    return {
      key,
      label: o.label(sp.stage) + (sp.pass > 1 ? ` · ${ordinal(sp.pass)} pass` : ''),
      mark,
      dur: running || sp.end === null ? '' : fmtDur(sp.end - sp.start),
      since: running ? sp.start : null,
      note: parts.join(' · '),
      open,
      expandable: !running && merged.length > 0,
      detail: shown,
      hidden: open ? merged.length - shown.length : 0,
    }
  })
  const rows = all.slice(-MAX_ROWS)
  return { rows, hiddenRows: all.length - rows.length }
}
