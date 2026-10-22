// read.log (PreToolUse, observer runs only): logs every read path of the observer to reads.jsonl and
// denies any read under holdout/ (D24, A18). The hooks.json command only starts node when the input
// mentions "observer", so normal sessions pay nothing.

import { runHook } from '../lib/node/hookio.ts'
import { resolveProject } from '../lib/node/project.ts'
import { appendJsonl } from '../lib/node/fsx.ts'

const OBSERVER = /^(?:[\w-]+:)?observer$/

await runHook((input) => {
  if (!OBSERVER.test(String(input.agent_type ?? ''))) return
  const p = resolveProject(input.cwd ?? process.cwd())
  const ti = (input.tool_input ?? {}) as Record<string, unknown>
  const target = String(ti.file_path ?? ti.path ?? ti.pattern ?? ti.command ?? '')
  appendJsonl(p.dirs.reads, { at: Date.now(), agent_type: input.agent_type, agent_id: input.agent_id ?? null, tool: input.tool_name, path: target })
  if (target.includes(p.dirs.holdout) || /(^|\/)holdout(\/|$)/.test(target)) {
    return JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'bake: holdout cases are for the evaluation runner only (D24)' },
    })
  }
})
