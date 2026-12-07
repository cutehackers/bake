// spec 2026-11-24-arch-restructure D13: diagnostics. `bake check-core` (A7), `bake paths` (JSON for the skills)
// and `bake doctor`.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BAKE_ROOT, bakeHome, homeWritable } from '../home.ts'
import { loadAdapters, resolveProject } from '../project.ts'
import { rejectedAdapters, specRoot } from '../specs.ts'
import { ignoredLocationFields } from '../../speclayout.ts'
import type { Adapter } from '../../types.ts'
import { out } from '../cli.ts'
import { agentStatus } from './launchd.ts'
import { CORE_DIRS, forbiddenNames, scanCore } from '../corescan.ts'
import { launcherPath } from '../launcher.ts'
import { pluginEnabled } from '../../plugins.ts'
import type { PluginEnabled } from '../../plugins.ts'
import { readPluginLayers, worktreeIncludeMissing } from '../plugins.ts'
import type { Command } from './types.ts'

export function checkCore(): number {
  const hits = scanCore()
  if (!hits.length) {
    out(`check-core: ok (${forbiddenNames().length} names checked in ${CORE_DIRS.join(', ')})`)
    return 0
  }
  for (const h of hits) out(`${h.file}:${h.line}: names "${h.name}"`)
  return 1
}

// Paths the skills need, as JSON. spec_status is where status.jsonl lives, always in $BAKE_HOME (D44).
// `specs` is the folder that holds the specs the layout finds (spec 2026-11-12 D9).
export function paths(): number {
  const p = resolveProject(process.cwd())
  out(JSON.stringify({ bake_root: BAKE_ROOT, bake_home: bakeHome(), project: p.key, project_dir: p.dirs.root, specs: specRoot(p), spec_status: p.dirs.specs, corrections: p.dirs.corrections, retro: path.join(p.dirs.root, 'retro'), holdout: p.dirs.holdout }, null, 2))
  return 0
}

export interface DoctorInfo {
  version: string
  root: string
  home: string
  writable: boolean
  node: string
  launcher: string | null
  project: string
  adapter: string | null
  skill: string
  // D114: the project skill file, relative to the repository root, when the repository has one.
  skillFile?: string | null
  remote: string | null
  launchd: string
  specs: string
  // D77: left out, the lines are not drawn.
  enable?: PluginEnabled
  worktreeIncludeMissing?: boolean
  // F10 warning and F7 errors: whole lines, after the rows.
  adapterNotes?: string[]
  // D123: $BAKE_HOME folders with no adapter that hold only candidates.jsonl.
  leftovers?: string[]
}

// D123: folders that candidate.record left before it skipped folders without an adapter. bake does not delete them.
export function candidateOnlyDirs(home: string, projects: string[]): string[] {
  const known = new Set(projects)
  let names: string[] = []
  try {
    names = fs.readdirSync(home, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
  } catch {
    return []
  }
  return names
    .filter((n) => !known.has(n))
    .filter((n) => {
      try {
        const files = fs.readdirSync(path.join(home, n))
        return files.length === 1 && files[0] === 'candidates.jsonl'
      } catch {
        return false
      }
    })
    .sort()
}

// Version first, then this machine and this project. The skills read `no adapter: /bake`, so that text stays.
// With a project skill the last line tells /bake to hand the request to that skill (D66, SKILL.md section 0).
function enableRows(d: DoctorInfo): string[] {
  const row = (label: string, value: string) => `  ${label.padEnd(11)}${value}`
  const e = d.enable
  if (!e) return []
  const rows: string[] = []
  if (e.enabled === false) {
    rows.push(row('enabled', `NO: ${e.layer} settings turn off bake@bake`))
    rows.push(row('fix', 'claude plugin enable bake@bake --scope local'))
  } else if (e.enabled === true) rows.push(row('enabled', `yes (${e.layer})`))
  else rows.push(row('enabled', 'unset (no settings file lists bake@bake)'))
  if (d.worktreeIncludeMissing) rows.push(row('worktrees', '.worktreeinclude does not list .claude/settings.local.json: new worktrees start without bake'))
  return rows
}

// D114: a Claude Code built-in can take a project skill's bare name (Skill then never reaches the project skill),
// so /bake reads the file instead when the repository has one.
export function projectSkillFile(repoRoot: string | null, skill: string): string | null {
  if (!repoRoot || !/^[\w-]+$/.test(skill)) return null
  const rel = `.claude/skills/${skill}/SKILL.md`
  return fs.existsSync(path.join(repoRoot, rel)) ? rel : null
}

// D8 (spec 2026-11-24): a skill adapter with neither `layout` nor `artifacts` gives the pane no spec documents.
// One adapter line says so and points to `bake adapter infer`. It names no skill (D14).
export function layoutMissingNote(a: Pick<Adapter, 'skill' | 'layout' | 'artifacts'> | null | undefined): string[] {
  if (!a?.skill || a.layout || a.artifacts) return []
  return ['adapter: skill adapter에 layout과 artifacts가 없어 pane에 spec 문서가 나오지 않는다. bake adapter infer로 layout을 찾는다']
}

export function doctorText(d: DoctorInfo, userHome: string): string {
  const short = (p: string) => (p === userHome || p.startsWith(userHome + '/') ? '~' + p.slice(userHome.length) : p)
  const row = (label: string, value: string) => `  ${label.padEnd(11)}${value}`
  const readFile = d.skillFile ? ` Skill 도구로 부르지 말고 ${d.skillFile}를 읽고 따른다.` : ''
  const delegate = d.skill && d.skill !== 'bake' ? [`→ 이 저장소는 /${d.skill} 흐름으로 진행한다. bake 절차를 쓰지 않는다.${readFile}`] : []
  return [
    `bake ${d.version}`,
    '',
    row('plugin', short(d.root)),
    row('data', `${short(d.home)} (${d.writable ? 'writable' : 'NOT writable'})`),
    row('node', d.node),
    row('setup', d.launcher ? `done (${short(d.launcher)})` : 'not yet: run /bake-setup or bake setup'),
    '',
    row('project', `${d.project} (${d.adapter ? 'adapter ' + d.adapter : 'no adapter: /bake'})`),
    row('skill', d.skill),
    ...enableRows(d),
    row('remote', d.remote ?? 'none'),
    row('launchd', d.launchd),
    row('specs', short(d.specs)),
    ...(d.leftovers?.length ? [`data: adapter 없이 후보만 쌓인 폴더 ${d.leftovers.length}개: ${d.leftovers.join(', ')} (bake는 지우지 않는다)`] : []),
    ...(d.adapterNotes ?? []),
    ...delegate,
  ].join('\n')
}

export function doctor(): number {
  const p = resolveProject(process.cwd())
  const manifest = path.join(BAKE_ROOT, '.claude-plugin', 'plugin.json')
  let version = 'unknown'
  try {
    version = String(JSON.parse(fs.readFileSync(manifest, 'utf8')).version ?? 'unknown')
  } catch {
    // keep unknown
  }
  const text = doctorText(
    {
      version,
      root: BAKE_ROOT,
      home: bakeHome(),
      writable: homeWritable(),
      node: process.version,
      launcher: fs.existsSync(launcherPath()) ? launcherPath() : null,
      project: p.key,
      adapter: p.selectedFile ? path.basename(p.selectedFile) : null,
      skill: p.adapter.skill ?? 'bake',
      skillFile: p.adapter.skill ? projectSkillFile(p.repoRoot, p.adapter.skill) : null,
      remote: p.remote,
      launchd: process.platform === 'darwin' ? (agentStatus(p.key).loaded ? 'loaded' : 'not loaded') : 'n/a',
      specs: specRoot(p),
      adapterNotes: [
        ...(ignoredLocationFields(p.selected).length ? [`adapter: layout이 있어 무시함: ${ignoredLocationFields(p.selected).join(', ')}`] : []),
        ...layoutMissingNote(p.selected),
        ...rejectedAdapters().flatMap((r) => r.errors.map((e) => `adapter: ${path.basename(r.file)}: ${e}`)),
      ],
      leftovers: candidateOnlyDirs(bakeHome(), loadAdapters().map((a) => a.adapter.project)),
      enable: pluginEnabled(readPluginLayers(p.repoRoot)),
      worktreeIncludeMissing: p.repoRoot ? worktreeIncludeMissing(p.repoRoot) : false,
    },
    os.homedir(),
  )
  out(text)
  return 0
}

// `bake doctor | paths` is one help line; it stays on doctor so the help text is unchanged.
export const commands: Command[] = [
  { name: 'check-core', usage: 'bake check-core               A7: core names no project', booleans: [], run: () => checkCore() },
  { name: 'doctor', usage: 'bake doctor | paths           show what bake sees here (paths: JSON for skills)', booleans: [], run: () => doctor() },
  { name: 'paths', usage: '', booleans: [], run: () => paths() },
]
