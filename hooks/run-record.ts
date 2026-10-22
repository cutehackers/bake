// run.record (SubagentStop): one line per finished subagent run in runs.jsonl (A2).
// A SubagentStop with an empty agent_type is Claude Code's own side agent (prompt suggestions,
// spike finding 2) and is not a run.

import { runHook } from '../lib/node/hookio.ts'
import { resolveProject } from '../lib/node/project.ts'
import { appendJsonl } from '../lib/node/fsx.ts'
import { currentBranch } from '../lib/node/git.ts'

await runHook((input) => {
  const agentType = String(input.agent_type ?? '')
  if (!agentType) return
  const cwd = input.cwd ?? process.cwd()
  const p = resolveProject(cwd)
  appendJsonl(p.dirs.runs, {
    at: Date.now(),
    project: p.key,
    session_id: input.session_id ?? null,
    agent_type: agentType,
    agent_id: input.agent_id ?? null,
    branch: currentBranch(cwd),
    task_id: process.env.BAKE_TASK_ID ?? null,
  })
})
