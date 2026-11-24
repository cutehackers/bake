// stage.detect (PreToolUse, PostToolUse, PostToolUseFailure): tool event -> stage, written to state/<session-id>.json.
// The end of an AskUserQuestion clears the waiting mark. A write to an adapter `artifacts` path adds an
// `artifact` line to the session's task (D68); a mixed flow adds a non-blocking `mixed-flow` inbox item (D69, D70).

import { runHook, toEvent } from '../lib/node/hookio.ts'
import { resolveProject } from '../lib/node/project.ts'
import { applyEvent } from '../lib/node/stagefile.ts'
import { recordApprovals } from '../lib/node/approvals.ts'

await runHook(async (input) => {
  const ev = toEvent(input)
  if (!ev || ev.kind !== 'tool' || !input.session_id) return
  const p = resolveProject(input.cwd ?? process.cwd())
  await applyEvent(p, input.session_id, ev, Date.now(), input.tool_use_id, input.transcript_path)
  // D111: an approval gate answer is recorded here; the model is told so it does not record it again.
  const told = await recordApprovals(p, input.session_id, ev, input.cwd ?? process.cwd())
  if (told) return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: told } })
})
