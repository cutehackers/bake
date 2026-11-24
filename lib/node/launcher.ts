// The fixed launcher $BAKE_HOME/bin/bake and the plugin-root file it reads (D42). setup, the launchd agent, doctor
// and the setup.refresh hook use it, so it is not a command file.

import fs from 'node:fs'
import path from 'node:path'
import { BAKE_ROOT, bakeHome } from './home.ts'
import { ensureDir } from './fsx.ts'

export function launcherPath(): string {
  return path.join(bakeHome(), 'bin', 'bake')
}

export function pluginRootFile(): string {
  return path.join(bakeHome(), 'plugin-root')
}

function sh(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`
}

// Installed copies live in a folder per version, so the terminal command and launchd go through this
// fixed script, which runs the copy that plugin-root names (setup.refresh keeps it current).
function launcherScript(): string {
  return `#!/bin/sh
# bake launcher (D42). Runs the installed bake that ${pluginRootFile()} names.
root="$(cat ${sh(pluginRootFile())} 2>/dev/null)"
if [ -z "$root" ] || [ ! -f "$root/bin/bake.ts" ]; then
  echo "bake: the installed plugin was not found. Open a Claude Code session once, or reinstall: claude plugin install bake --marketplace cutehackers/bake" >&2
  exit 127
fi
exec "$root/bin/bake" "$@"
`
}

export function isPluginRoot(dir: string): boolean {
  return fs.existsSync(path.join(dir, 'bin', 'bake.ts'))
}

export function writePluginRoot(dir: string): void {
  const file = pluginRootFile()
  ensureDir(path.dirname(file))
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, dir + '\n')
  fs.renameSync(tmp, file)
}

export function ensureLauncher(): string {
  const file = launcherPath()
  ensureDir(path.dirname(file))
  const body = launcherScript()
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== body) fs.writeFileSync(file, body)
  fs.chmodSync(file, 0o755)
  writePluginRoot(BAKE_ROOT)
  return file
}
