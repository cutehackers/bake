// retro.remind (Stop): when open corrections pile up, say it is time for /bake-retro. Once a day per project.

import path from 'node:path'
import { runHook } from '../lib/node/hookio.ts'
import { resolveProject } from '../lib/node/project.ts'
import { readJson, writeJsonAtomic } from '../lib/node/fsx.ts'
import { loadCorrections } from '../lib/node/corrections.ts'

await runHook((input) => {
  if (process.env.BAKE_HEADLESS === '1' || input.stop_hook_active) return
  const p = resolveProject(input.cwd ?? process.cwd())
  const threshold = p.adapter.retro?.remind_after ?? 5
  const open = loadCorrections(p.key).filter((c) => c.status === 'open')
  if (open.length < threshold) return
  const marker = path.join(p.dirs.root, 'retro-remind.json')
  const today = new Date().toISOString().slice(0, 10)
  if (readJson<{ day: string }>(marker)?.day === today) return
  writeJsonAtomic(marker, { day: today, open: open.length })
  return JSON.stringify({ systemMessage: `bake: ${open.length} open corrections in ${p.key}. Time for /bake-retro.` })
})
