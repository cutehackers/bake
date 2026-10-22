// One launchd user agent per project (D7): WatchPaths on queue/, answers/ and $BAKE_HOME/.wake, a
// 15-minute StartInterval safety net. tasks/ and inbox/ are not watched, so tick never wakes itself.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { bakeHome, projectDirs, wakeFile } from '../home.ts'
import { ensureDir } from '../fsx.ts'
import { run } from '../git.ts'
import { CliError, out, flag } from '../cli.ts'
import type { Args } from '../cli.ts'
import { rememberProject, resolveProject } from '../project.ts'
import { ensureLauncher } from './setup.ts'

export function agentLabel(project: string): string {
  return `com.bake.${project.replace(/[^A-Za-z0-9.-]/g, '-')}`
}

export function agentsDir(): string {
  return process.env.BAKE_LAUNCH_AGENTS_DIR ?? path.join(os.homedir(), 'Library', 'LaunchAgents')
}

export function plistPath(project: string): string {
  return path.join(agentsDir(), `${agentLabel(project)}.plist`)
}

function xml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// launchd runs the fixed launcher, so a plugin update does not leave the agent pointing at an old folder (D42).
export function plistXml(project: string, env: { path: string; home: string; bakeHome: string; launcher: string; extra?: Record<string, string> }): string {
  const dirs = projectDirs(project, env.bakeHome)
  const args = [env.launcher, 'tick', '--project', project]
  const watch = [dirs.queue, dirs.answers, path.join(env.bakeHome, '.wake')]
  const log = path.join(dirs.root, 'tick.log')
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${xml(agentLabel(project))}</string>
  <key>ProgramArguments</key>
  <array>
${args.map((a) => `    <string>${xml(a)}</string>`).join('\n')}
  </array>
  <key>WatchPaths</key>
  <array>
${watch.map((w) => `    <string>${xml(w)}</string>`).join('\n')}
  </array>
  <key>StartInterval</key><integer>900</integer>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>${xml(env.path)}</string>
    <key>HOME</key><string>${xml(env.home)}</string>
    <key>BAKE_HOME</key><string>${xml(env.bakeHome)}</string>
${Object.entries(env.extra ?? {}).map(([k, v]) => `    <key>${xml(k)}</key><string>${xml(v)}</string>`).join('\n')}
  </dict>
  <key>StandardOutPath</key><string>${xml(log)}</string>
  <key>StandardErrorPath</key><string>${xml(log)}</string>
  <key>ProcessType</key><string>Background</string>
</dict>
</plist>
`
}

function domain(): string {
  return `gui/${process.getuid?.() ?? 501}`
}

export function agentStatus(project: string): { loaded: boolean; plist: boolean } {
  const plist = fs.existsSync(plistPath(project))
  if (process.env.BAKE_NO_LAUNCHCTL === '1') return { loaded: plist, plist }
  const r = run('launchctl', ['print', `${domain()}/${agentLabel(project)}`], { timeoutMs: 10_000 })
  return { loaded: r.code === 0, plist }
}

export function installAgent(project: string): string {
  const dirs = projectDirs(project)
  for (const d of [dirs.queue, dirs.answers, dirs.root]) ensureDir(d)
  const wake = wakeFile()
  if (!fs.existsSync(wake)) fs.writeFileSync(wake, '')
  const launcher = ensureLauncher()
  const file = plistPath(project)
  ensureDir(path.dirname(file))
  // Settings that change where bake looks travel with the agent.
  const extra: Record<string, string> = {}
  for (const k of ['BAKE_ADAPTERS_DIR', 'BAKE_CONCURRENT', 'BAKE_NO_NOTIFY']) if (process.env[k]) extra[k] = process.env[k]!
  fs.writeFileSync(file, plistXml(project, { path: process.env.PATH ?? '/usr/bin:/bin', home: os.homedir(), bakeHome: bakeHome(), launcher, extra }))
  if (process.env.BAKE_NO_LAUNCHCTL !== '1') {
    run('launchctl', ['bootout', `${domain()}/${agentLabel(project)}`], { timeoutMs: 10_000 })
    const r = run('launchctl', ['bootstrap', domain(), file], { timeoutMs: 10_000 })
    if (r.code !== 0) throw new CliError(`bake agent: launchctl bootstrap failed: ${r.stderr.trim()}`)
  }
  return file
}

export function uninstallAgent(project: string): void {
  uninstallAgentFile(plistPath(project))
}

export function uninstallAgentFile(file: string): void {
  const label = path.basename(file, '.plist')
  if (process.env.BAKE_NO_LAUNCHCTL !== '1') run('launchctl', ['bootout', `${domain()}/${label}`], { timeoutMs: 10_000 })
  fs.rmSync(file, { force: true })
}

export function agentCmd(a: Args): number {
  const sub = a._[0] ?? 'status'
  const here = resolveProject(process.cwd())
  const project = flag(a, 'project') ?? here.key
  if (sub === 'install') {
    // tick under launchd finds the repository by this record.
    if (project === here.key) rememberProject(here)
    out(`installed ${installAgent(project)}`)
    return 0
  }
  if (sub === 'uninstall') {
    uninstallAgent(project)
    out(`removed ${agentLabel(project)}`)
    return 0
  }
  const s = agentStatus(project)
  out(`${agentLabel(project)}: ${s.loaded ? 'loaded' : 'not loaded'}${s.plist ? '' : ' (no plist)'}`)
  return s.loaded ? 0 : 1
}
