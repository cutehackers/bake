// review.record (SubagentStop, PreToolUse): when bake-reviewer finishes, write HEAD sha and its verdict
// to reviews/<sha> (D19 (3)). It also denies tool writes into bake's data directories. Spike finding 4: the verdict can arrive in the SubagentHandback tool input
// with last_assistant_message null, so both are read. Any other tool call that names the reviews
// directory is denied, so only this hook writes the record (workflow guard, not a security boundary).

import path from 'node:path'
import { runHook } from '../lib/node/hookio.ts'
import { unattendedKey } from '../lib/context.ts'
import { envFacts } from '../lib/node/probe.ts'
import { resolveProject } from '../lib/node/project.ts'
import { recordReview } from '../lib/node/reviews.ts'
import { gitOps, readTrusted } from '../lib/node/trusted.ts'
import { isReviewerAgent } from '../lib/review.ts'

const REASON = 'Blocked by bake: bake data (reviews, verify records, answers, inbox, tasks, queue) is written only by bake commands and hooks (D19, D20). Use the bake command for it, e.g. dispatch bake-reviewer or run bake verify.'

const GUARDED = ['reviews', 'verify', 'answers', 'inbox', 'tasks', 'queue']

await runHook((input) => {
  const cwd = input.cwd ?? process.cwd()
  const p = resolveProject(cwd)
  // In an unattended run, git is read through the task's record made outside the sandbox (D41).
  const key = unattendedKey(envFacts())
  const t = process.env.BAKE_TASK_ID && key ? readTrusted(key, process.env.BAKE_TASK_ID) : null
  const g = gitOps(cwd, t)
  if (input.hook_event_name === 'SubagentStop') {
    if (isReviewerAgent(input.agent_type)) recordReview(p.dirs, cwd, input.last_assistant_message, input.agent_id ?? null, g)
    return
  }
  if (input.hook_event_name !== 'PreToolUse') return
  if (input.tool_name === 'SubagentHandback') {
    if (isReviewerAgent(input.agent_type)) {
      const msg = (input.tool_input as { message?: string } | undefined)?.message
      recordReview(p.dirs, cwd, msg, input.agent_id ?? null, g)
    }
    return
  }
  const ti = (input.tool_input ?? {}) as Record<string, unknown>
  const text = [ti.command, ti.file_path, ti.notebook_path].filter((x) => typeof x === 'string').join('\n')
  const home = path.dirname(p.dirs.root)
  const named = GUARDED.some((d) => text.includes(`${p.dirs.root}/${d}`)) || new RegExp(`(${home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|\\.bake)/[^/\\s]+/(${GUARDED.join('|')})(/|\\b)`).test(text)
  if (named) {
    return JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: REASON },
    })
  }
})
