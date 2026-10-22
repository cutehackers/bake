// setup.refresh (SessionStart): after `bake setup`, keep $BAKE_HOME/plugin-root on the plugin this session
// loaded, so the terminal command and launchd run the current version (D42). Before setup it writes nothing.

import fs from 'node:fs'
import { runHook } from '../lib/node/hookio.ts'
import { isPluginRoot, launcherPath, pluginRootFile, writePluginRoot } from '../lib/node/commands/setup.ts'

await runHook(() => {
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
