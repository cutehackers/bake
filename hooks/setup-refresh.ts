// setup.refresh (SessionStart): after `bake setup`, keep $BAKE_HOME/plugin-root on the plugin this session
// loaded, so the terminal command and launchd run the current version (D42). It also moves adapters' spec
// location into `layout` (spec 2026-11-12 D13).

import fs from 'node:fs'
import { runHook } from '../lib/node/hookio.ts'
import { isPluginRoot, launcherPath, pluginRootFile, writePluginRoot } from '../lib/node/commands/setup.ts'
import { migrateAdapterFiles } from '../lib/node/project.ts'

await runHook(() => {
  // spec 2026-11-12 D13: a new version moves adapters' specs_dir into layout, even before bake setup. Not in a
  // `bake dev` session: an older installed version that does not know `layout` may still run for this person.
  try {
    if (process.env.BAKE_DEV !== '1') migrateAdapterFiles()
  } catch {
    // never blocks the session (§8)
  }
  const root = process.env.CLAUDE_PLUGIN_ROOT
  if (!root || !fs.existsSync(launcherPath()) || !isPluginRoot(root)) return
  let current = ''
  try {
    current = fs.readFileSync(pluginRootFile(), 'utf8').trim()
  } catch {
    // no file yet
  }
  if (current !== root) writePluginRoot(root)
})
