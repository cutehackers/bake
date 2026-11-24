// stage.prompt (UserPromptSubmit): a typed slash command (the project skill or /bake) records the intake entry.
// Spike S1: a typed slash command makes no Skill event, so this is its only signal.

import { runHook, toEvent } from '../lib/node/hookio.ts'
import { resolveProject } from '../lib/node/project.ts'
import { applyEvent } from '../lib/node/stagefile.ts'

await runHook(async (input) => {
  const ev = toEvent(input)
  if (!ev || ev.kind !== 'prompt' || !input.session_id) return
  // A resumed unattended run starts with the person's answer, which clears the waiting mark.
  const resumed = process.env.BAKE_HEADLESS === '1' && ev.text.startsWith('Answer to your question')
  if (!ev.text.trimStart().startsWith('/') && !resumed) return
  const p = resolveProject(input.cwd ?? process.cwd())
  await applyEvent(p, input.session_id, ev, Date.now(), undefined, input.transcript_path)
})
