// headless.guard (PreToolUse, only in sessions run-task starts: BAKE_HEADLESS=1, BAKE_TASK_ID set).
// D26, D31: AskUserQuestion and tools outside headless.allowed_tools never run unattended. The guard writes
// an inbox item, appends `asked` (a /bake gate) or `needs_interactive` (the project skill asked, or a tool
// is outside the list) to the task's events, and stops the session (continue: false). After that event,
// every later tool call in the session is denied until the next `started`.

import path from 'node:path'
import { parseInput, readStdin } from '../lib/node/hookio.ts'
import type { HookInput } from '../lib/node/hookio.ts'
import { resolveProjectByKey, resolveProject } from '../lib/node/project.ts'
import { appendEvent, readEvents } from '../lib/node/tasks.ts'
import { createItem } from '../lib/node/inbox.ts'
import { BAKE_ROOT, bakeHome, homeWritable } from '../lib/node/home.ts'
import { effectiveAllowed, explain, protectedBranches } from '../lib/headless.ts'
import type { TaskEvent } from '../lib/status.ts'

function stop(reason: string): string {
  return JSON.stringify({
    continue: false,
    stopReason: reason,
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
  })
}

function stoppedSinceStart(events: TaskEvent[]): boolean {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    if (e.type === 'started') return false
    if (e.type === 'asked' || e.type === 'needs_interactive') return true
  }
  return false
}

// Unlike the other hooks, the guard fails closed: any error stops the session (D26, D31).
async function main(): Promise<void> {
  if (process.env.BAKE_HEADLESS !== '1') process.exit(0)
  let out: string | void
  try {
    const input = parseInput(readStdin())
    if (!input) out = stop('bake: unreadable hook input; stopping the unattended session')
    else if (!homeWritable()) out = stop(`bake: ${bakeHome()} is not writable; stopping the unattended session`)
    else out = guard(input)
  } catch (e) {
    out = stop(`bake: headless.guard failed (${String((e as Error).message).slice(0, 200)}); stopping the unattended session`)
  }
  if (out) process.stdout.write(out)
  process.exit(0)
}

// Writes into bake's own data or code by an unattended run (it could answer its own gate, D10).
function touchesBake(tool: string, ti: Record<string, unknown>): boolean {
  if (!/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) return false
  const f = String(ti.file_path ?? ti.notebook_path ?? '')
  if (!f) return false
  const abs = path.resolve(f)
  return abs.startsWith(bakeHome() + path.sep) || abs.startsWith(BAKE_ROOT + path.sep)
}

function guard(input: HookInput): string | void {
  const taskId = process.env.BAKE_TASK_ID
  const projectKey = process.env.BAKE_PROJECT
  if (!taskId || !projectKey) return stop('bake: headless session without a task id; stopping')
  const p = resolveProjectByKey(projectKey) ?? resolveProject(input.cwd ?? process.cwd())
  const tool = String(input.tool_name ?? '')
  const ti = (input.tool_input ?? {}) as Record<string, unknown>
  const { events } = readEvents(projectKey, taskId)
  if (stoppedSinceStart(events)) return stop('bake: this task is waiting for a person; no more tool calls in this session')

  const now = Date.now()
  if (tool === 'AskUserQuestion') {
    const questions = Array.isArray(ti.questions)
      ? (ti.questions as { question?: string; header?: string; multiSelect?: boolean; options?: { label?: string }[] }[]).map((q) => ({
          question: String(q.question ?? ''),
          header: q.header,
          multiSelect: q.multiSelect,
          options: (q.options ?? []).map((o) => String(o.label ?? '')),
        }))
      : []
    const title = questions[0]?.question || 'A question is waiting'
    if (!p.adapter.skill) {
      // /bake gate: answered through `bake answer`, then the same session resumes.
      const item = createItem(projectKey, { kind: 'gate', task_id: taskId, title, body: questions.map((q) => `${q.question}\n  - ${q.options.join('\n  - ')}`).join('\n\n'), questions, created_by: 'headless.guard' })
      appendEvent(projectKey, taskId, { type: 'asked', at: now, item_id: item?.id ?? `gate-${now}` })
      return stop('bake: gate question sent to the inbox; the session ends here and resumes with the answer')
    }
    // The project's own skill asked: hand the task over to an interactive session.
    const item = createItem(projectKey, { kind: 'interactive', task_id: taskId, title: `${p.adapter.skill} asked: ${title}`, body: `Continue with: bake open ${taskId}`, questions, created_by: 'headless.guard' })
    appendEvent(projectKey, taskId, { type: 'needs_interactive', at: now, item_id: item?.id ?? `interactive-${now}`, tool })
    return stop(`bake: ${p.adapter.skill} needs a person; handed over as an interactive task`)
  }

  const allowed = effectiveAllowed(p.adapter.headless?.allowed_tools)
  const verdict = touchesBake(tool, ti) ? { ok: false, reason: 'writes into bake data or code' } : explain(allowed, tool, ti, { protected: protectedBranches(p.adapter.git) })
  if (!verdict.ok) {
    const what = (tool === 'Bash' ? `Bash: ${String(ti.command ?? '').slice(0, 120)}` : tool) + ` (${verdict.reason})`
    const item = createItem(projectKey, { kind: 'interactive', task_id: taskId, title: `needs a tool outside headless.allowed_tools: ${what}`, body: `Continue with: bake open ${taskId}`, created_by: 'headless.guard' })
    appendEvent(projectKey, taskId, { type: 'needs_interactive', at: now, item_id: item?.id ?? `interactive-${now}`, tool })
    return stop(`bake: ${what} is not allowed unattended (D31); handed over as an interactive task`)
  }
}

await main()
