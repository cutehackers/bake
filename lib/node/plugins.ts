// D77: reads the Claude Code settings files that decide whether bake is on. Read only (D6, D42).

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { SettingsLayer } from '../plugins.ts'

function readSettings(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

export function claudeConfigDir(): string {
  const d = process.env.CLAUDE_CONFIG_DIR
  return d && d.trim() ? path.resolve(d) : path.join(os.homedir(), '.claude')
}

export function readPluginLayers(repoRoot: string | null, configDir = claudeConfigDir()): Record<SettingsLayer, unknown> {
  return {
    local: repoRoot ? readSettings(path.join(repoRoot, '.claude', 'settings.local.json')) : null,
    project: repoRoot ? readSettings(path.join(repoRoot, '.claude', 'settings.json')) : null,
    user: readSettings(path.join(configDir, 'settings.json')),
  }
}

// True when the repository has a .worktreeinclude that does not copy the local settings file.
export function worktreeIncludeMissing(repoRoot: string): boolean {
  let text: string
  try {
    text = fs.readFileSync(path.join(repoRoot, '.worktreeinclude'), 'utf8')
  } catch {
    return false
  }
  return !text.split('\n').some((l) => l.trim() === '.claude/settings.local.json')
}
