// Distribution (D42): `bake setup` once after the marketplace install, `bake remove` to take back
// everything bake made outside the plugin folder, `bake dev` to load a checkout. Claude Code has no
// install or uninstall hook, so these commands own the files bake puts on the machine.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { BAKE_ROOT, bakeHome } from '../home.ts'
import { ensureDir } from '../fsx.ts'
import { git, run } from '../git.ts'
import { CliError, err, has, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import { migrateAdapterFiles, rememberProject, resolveProject } from '../project.ts'
import { agentsDir, installAgent, uninstallAgentFile } from './launchd.ts'
import { buildNotifier } from '../notifier.ts'

export const MARKETPLACE = 'bake'
export const PLUGIN_ID = `bake@${MARKETPLACE}`

export function launcherPath(): string {
  return path.join(bakeHome(), 'bin', 'bake')
}

export function pluginRootFile(): string {
  return path.join(bakeHome(), 'plugin-root')
}

function linkPath(): string {
  return path.join(os.homedir(), '.local', 'bin', 'bake')
}

function claudeBin(): string {
  return process.env.BAKE_CLAUDE_BIN ?? 'claude'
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

function ownLink(file: string): boolean {
  try {
    return fs.lstatSync(file).isSymbolicLink() && fs.readlinkSync(file) === launcherPath()
  } catch {
    return false
  }
}

export function setup(a: Args): number {
  const launcher = ensureLauncher()
  for (const m of migrateAdapterFiles()) out(`adapter ${path.basename(m.file)}: ${m.changes.join(', ')}`)
  const link = linkPath()
  if (ownLink(link)) {
    out(`terminal command: ${link} (already set up)`)
  } else if (fs.existsSync(link) || isBrokenLink(link)) {
    err(`bake setup: ${link} is not bake's; left as it is. Run ${launcher} instead, or link it yourself.`)
  } else {
    ensureDir(path.dirname(link))
    fs.symlinkSync(launcher, link)
    out(`terminal command: ${link}`)
  }
  const onPath = (process.env.PATH ?? '').split(':').includes(path.dirname(link))
  if (!onPath) out(`add ${path.dirname(link)} to PATH to run bake from a terminal`)
  if (process.platform === 'darwin' && !has(a, 'no-agent')) {
    const p = resolveProject(process.cwd())
    if (p.mainWorktree && git(process.cwd(), 'rev-parse', '--show-toplevel')) {
      rememberProject(p)
      out(`unattended runs for ${p.key}: ${installAgent(p.key)}`)
    }
    else out('not in a git repository: run `bake agent install` in a project to run its tasks unattended')
  }
  // D113: the notifier applet, so a click on a notification reaches its item.
  const n = buildNotifier(process.execPath, launcher)
  out(n.applet ? `notifications: ${n.applet} (macOS asks once to allow its notifications)` : `notifications: osascript (${n.reason})`)
  out('bake is set up. Remove everything with: bake remove')
  return 0
}

function isBrokenLink(file: string): boolean {
  try {
    return fs.lstatSync(file).isSymbolicLink()
  } catch {
    return false
  }
}

function countFiles(p: string): number {
  let st: fs.Stats
  try {
    st = fs.lstatSync(p)
  } catch {
    return 0
  }
  if (!st.isDirectory()) return 1
  let n = 0
  for (const f of fs.readdirSync(p)) n += countFiles(path.join(p, f))
  return n
}

// The person's own files and decisions (§4.4.1), which --purge deletes with the rest (D44).
const HOME_HUMAN = ['adapters', 'docs']
const PROJECT_HUMAN = ['corrections', 'queue', 'answers', 'specs', 'proposals', 'holdout', 'gates-enabled.json', 'gates.jsonl', path.join('improve', 'releases.jsonl')]

export function humanFiles(home: string): { path: string; files: number }[] {
  const found: { path: string; files: number }[] = []
  const add = (p: string) => {
    const files = countFiles(p)
    if (files) found.push({ path: p, files })
  }
  for (const d of HOME_HUMAN) add(path.join(home, d))
  let projects: fs.Dirent[] = []
  try {
    projects = fs.readdirSync(home, { withFileTypes: true })
  } catch {
    // nothing there
  }
  for (const e of projects) {
    if (!e.isDirectory() || e.name.startsWith('.') || ['bin', ...HOME_HUMAN].includes(e.name)) continue
    for (const d of PROJECT_HUMAN) add(path.join(home, e.name, d))
  }
  return found
}

function printHumanFiles(home: string): void {
  const human = humanFiles(home)
  if (human.length) out([`your files in ${home} (deleted with --purge):`, ...human.map((h) => `  ${h.path}  ${h.files} file(s)`)].join('\n'))
  else out(`no files of yours in ${home}`)
}

export function remove(a: Args): number {
  const home = bakeHome()
  const purge = has(a, 'purge')
  if (purge && (home === path.resolve(os.homedir()) || home === path.parse(home).root)) throw new CliError(`bake remove: will not delete ${home}`)
  // --dry-run deletes nothing: it lists the person's files, so they can decide before anything goes.
  if (has(a, 'dry-run')) {
    printHumanFiles(home)
    return 0
  }
  const dir = agentsDir()
  const plists = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^com\.bake\..+\.plist$/.test(f)) : []
  for (const f of plists) uninstallAgentFile(path.join(dir, f))
  out(`launchd agents removed: ${plists.length}`)
  const link = linkPath()
  if (ownLink(link)) {
    fs.rmSync(link)
    out(`removed ${link}`)
  }
  fs.rmSync(path.join(home, 'bin'), { recursive: true, force: true })
  fs.rmSync(pluginRootFile(), { force: true })
  if (purge) {
    printHumanFiles(home)
    fs.rmSync(home, { recursive: true, force: true })
    out(`removed ${home}`)
  } else {
    out(`kept data in ${home} (bake remove --purge deletes it)`)
  }
  const u = run(claudeBin(), ['plugin', 'uninstall', PLUGIN_ID], { timeoutMs: 120_000 })
  out(u.code === 0 ? `uninstalled ${PLUGIN_ID}` : `${PLUGIN_ID}: ${(u.stderr || u.stdout).trim() || 'not installed at user scope'}`)
  // Removing the marketplace from every scope also uninstalls a project or local install of the plugin.
  const m = run(claudeBin(), ['plugin', 'marketplace', 'remove', MARKETPLACE], { timeoutMs: 120_000 })
  out(m.code === 0 ? `removed marketplace ${MARKETPLACE}` : `marketplace ${MARKETPLACE}: ${(m.stderr || m.stdout).trim() || 'not added'}`)
  return 0
}

// `bake dev [claude args...]`: Claude Code with this checkout loaded. It replaces an installed bake for
// that session (D6).
export function dev(argv: string[]): number {
  // BAKE_DEV: hooks of this checkout leave the person's adapters for the installed version to move (spec 2026-11-12 D13).
  const r = spawnSync(claudeBin(), ['--plugin-dir', BAKE_ROOT, ...argv], { stdio: 'inherit', env: { ...process.env, BAKE_DEV: '1' } })
  if (r.error) throw new CliError(`bake dev: could not start claude: ${String(r.error)}`, 127)
  return r.status ?? 1
}
