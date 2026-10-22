// review.record (SubagentStop, PreToolUse): when bake-reviewer finishes, write HEAD sha and its verdict
// to reviews/<sha> (D19 (3)). Spike finding 4: the verdict can arrive in the SubagentHandback tool input
// with last_assistant_message null, so both are read. Any other tool call that names the reviews
// directory is denied, so only this hook writes the record (workflow guard, not a security boundary).

import { runHook } from '../lib/node/hookio.ts'
import { resolveProject } from '../lib/node/project.ts'
import { recordReview } from '../lib/node/reviews.ts'
import { isReviewerAgent } from '../lib/review.ts'

const REASON = 'Blocked by bake: review records are written only by the review.record hook when bake-reviewer finishes (D19). Dispatch bake-reviewer instead.'

await runHook((input) => {
  const cwd = input.cwd ?? process.cwd()
  const p = resolveProject(cwd)
  if (input.hook_event_name === 'SubagentStop') {
    if (isReviewerAgent(input.agent_type)) recordReview(p.dirs, cwd, input.last_assistant_message, input.agent_id ?? null)
    return
  }
  if (input.hook_event_name !== 'PreToolUse') return
  if (input.tool_name === 'SubagentHandback') {
    if (isReviewerAgent(input.agent_type)) {
      const msg = (input.tool_input as { message?: string } | undefined)?.message
      recordReview(p.dirs, cwd, msg, input.agent_id ?? null)
    }
    return
  }
  const ti = (input.tool_input ?? {}) as Record<string, unknown>
  const text = [ti.command, ti.file_path, ti.notebook_path].filter((x) => typeof x === 'string').join('\n')
  if (text.includes(p.dirs.reviews) || /\.bake\/[^/\s]+\/reviews(\/|\b)/.test(text)) {
    return JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: REASON },
    })
  }
})
