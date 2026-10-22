// stage.prompt (UserPromptSubmit): a typed slash command (the project skill or /bake) records the intake entry.
// Spike S1: a typed slash command makes no Skill event, so this is its only signal.

import { runHook, toEvent } from '../lib/node/hookio.ts'
import { resolveProject } from '../lib/node/project.ts'
import { applyEvent } from '../lib/node/stagefile.ts'

await runHook((input) => {
  const ev = toEvent(input)
  if (!ev || ev.kind !== 'prompt' || !input.session_id) return
  if (!ev.text.trimStart().startsWith('/')) return
  const p = resolveProject(input.cwd ?? process.cwd())
  applyEvent(p, input.session_id, ev)
})
