// F0 commands: launcher, Desktop install and sync (D6), /bake-note writer, stage/route announcements,
// the A7 core check, and doctor.

import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { BAKE_ROOT, bakeHome, homeWritable } from '../home.ts'
import { resolveProject, loadAdapters, rememberProject } from '../project.ts'
import { git, run } from '../git.ts'
import { readJson, writeJsonAtomic } from '../fsx.ts'
import { writeCorrection } from '../corrections.ts'
import { buildCorrection, serializeCorrection } from '../../correction.ts'
import type { DraftInput } from '../../correction.ts'
import { STAGE_IDS } from '../../types.ts'
import { CliError, flag, has, out, err } from '../cli.ts'
import type { Args } from '../cli.ts'
import { agentStatus } from './launchd.ts'

export const MARKETPLACE = 'bake-local'
export const PLUGIN_ID = `bake@${MARKETPLACE}`

function installsFile(): string {
  return path.join(bakeHome(), 'installs.json')
}

function readInstalls(): string[] {
  return readJson<string[]>(installsFile()) ?? []
}

// `bake [claude args...]`: opens Claude Code with the plugin for this session only (D6).
export function launch(argv: string[]): number {
  const cwd = process.cwd()
  if (!homeWritable()) err(`bake: ${bakeHome()} is not writable; hooks will end quietly and record nothing.`)
  const p = resolveProject(cwd)
  if (p.mainWorktree) {
    rememberProject(p)
    if (process.platform === 'darwin' && !agentStatus(p.key).loaded) {
      err(`bake: no launchd agent for ${p.key}; unattended tasks will not run. Install with: bake agent install`)
    }
  }
  const r = spawnSync('claude', ['--plugin-dir', BAKE_ROOT, ...argv], { stdio: 'inherit', env: process.env })
  if (r.error) throw new CliError(`bake: could not start claude: ${String(r.error)}`, 127)
  return r.status ?? 1
}

function repoRootOf(dir: string): string {
  const top = git(dir, 'rev-parse', '--show-toplevel')
  if (!top) throw new CliError(`bake install: ${dir} is not a git repository`)
  return top
}

// Desktop: local-scope install into one project (D6). Refuses when the project does not ignore
// .claude/settings.local.json, so the team repo's git status never shows bake.
export function install(a: Args): number {
  const dir = path.resolve(a._[0] ?? process.cwd())
  const top = repoRootOf(dir)
  const ignored = run('git', ['check-ignore', '-q', '.claude/settings.local.json'], { cwd: top }).code === 0
  if (!ignored) throw new CliError(`bake install: ${top} does not gitignore .claude/settings.local.json; not installing (D6)`)
  const m = run('claude', ['plugin', 'marketplace', 'add', BAKE_ROOT, '--scope', 'local'], { cwd: top, timeoutMs: 120_000 })
  if (m.code !== 0 && !/already/i.test(m.stdout + m.stderr)) throw new CliError(`bake install: marketplace add failed: ${m.stderr || m.stdout}`)
  const i = run('claude', ['plugin', 'install', PLUGIN_ID, '--scope', 'local'], { cwd: top, timeoutMs: 120_000 })
  if (i.code !== 0 && !/already/i.test(i.stdout + i.stderr)) throw new CliError(`bake install: install failed: ${i.stderr || i.stdout}`)
  const list = new Set(readInstalls())
  list.add(top)
  writeJsonAtomic(installsFile(), [...list].sort())
  const p = resolveProject(top)
  rememberProject(p)
  out(`bake: installed for ${p.key} at ${top} (local scope). New Desktop sessions in this project load bake.`)
  return 0
}

export function uninstall(a: Args): number {
  const dir = path.resolve(a._[0] ?? process.cwd())
  const top = repoRootOf(dir)
  run('claude', ['plugin', 'uninstall', PLUGIN_ID, '--scope', 'local'], { cwd: top, timeoutMs: 120_000 })
  run('claude', ['plugin', 'marketplace', 'remove', MARKETPLACE, '--scope', 'local'], { cwd: top, timeoutMs: 120_000 })
  writeJsonAtomic(installsFile(), readInstalls().filter((d) => d !== top))
  out(`bake: removed from ${top}`)
  return 0
}

export function nextVersion(current: string, commits: number): string {
  const m = /^(\d+)\.(\d+)\./.exec(current)
  const major = m ? m[1] : '0'
  const minor = m ? m[2] : '1'
  return `${major}.${minor}.${commits}`
}

// Installed copies are cached by version: give the plugin the commit count as its patch version,
// commit that, and update every local install.
export function sync(): number {
  const manifest = path.join(BAKE_ROOT, '.claude-plugin', 'plugin.json')
  const m = JSON.parse(fs.readFileSync(manifest, 'utf8')) as { version?: string }
  const count = Number(git(BAKE_ROOT, 'rev-list', '--count', 'HEAD') ?? '0') + 1
  const version = nextVersion(m.version ?? '0.1.0', count)
  if (m.version !== version) {
    m.version = version
    fs.writeFileSync(manifest, JSON.stringify(m, null, 2) + '\n')
    run('git', ['add', '.claude-plugin/plugin.json'], { cwd: BAKE_ROOT })
    run('git', ['commit', '-q', '-m', `chore(release): bake ${version}`, '--', '.claude-plugin/plugin.json'], { cwd: BAKE_ROOT })
  }
  const installs = readInstalls().filter((d) => fs.existsSync(d))
  for (const dir of installs) {
    run('claude', ['plugin', 'marketplace', 'update', MARKETPLACE], { cwd: dir, timeoutMs: 120_000 })
    const u = run('claude', ['plugin', 'update', PLUGIN_ID, '--scope', 'local'], { cwd: dir, timeoutMs: 120_000 })
    out(`${dir}: ${u.code === 0 ? 'updated' : 'update failed: ' + (u.stderr || u.stdout).trim()}`)
  }
  out(`bake: version ${version}; ${installs.length} install(s). Open sessions pick it up after /reload-plugins or a restart.`)
  return 0
}

function readDraft(a: Args): DraftInput & { project?: string } {
  const file = flag(a, 'json')
  const text = file && file !== '-' ? fs.readFileSync(file, 'utf8') : fs.readFileSync(0, 'utf8')
  try {
    return JSON.parse(text) as DraftInput
  } catch {
    throw new CliError('bake note: the draft must be JSON')
  }
}

// /bake-note writes through this, so masking and code removal (D32) are code, not prompt.
// --dry-run prints the record as it would be written, for the confirmation step (D35).
export function note(a: Args): number {
  const draft = readDraft(a)
  const p = resolveProject(process.cwd())
  const input: DraftInput = {
    ...draft,
    project: draft.project || p.key,
    session_id: draft.session_id ?? process.env.CLAUDE_SESSION_ID,
  }
  if (has(a, 'dry-run')) {
    const b = buildCorrection(input, new Date())
    if (b.errors.length) throw new CliError('bake note: ' + b.errors.join('; '))
    out(serializeCorrection(b.correction))
    if (b.secrets.length) out(`masked secrets: ${b.secrets.join(', ')}`)
    if (b.codeBlocks) out(`code blocks replaced by refs: ${b.codeBlocks}`)
    return 0
  }
  if (!homeWritable()) throw new CliError(`bake note: ${bakeHome()} is not writable; nothing was recorded`)
  const r = writeCorrection(input)
  if (!r.file) throw new CliError('bake note: ' + r.errors.join('; '))
  rememberProject(p)
  out(`recorded ${r.correction.id}\n${r.file}`)
  if (r.secrets.length) out(`masked secrets: ${r.secrets.join(', ')}`)
  if (r.codeBlocks) out(`code blocks replaced by refs: ${r.codeBlocks}`)
  return 0
}

// `bake stage <id>` and `bake route <id>`: the /bake skill announces its stage; the hook and the mod read
// the command itself. The command only checks the id.
export function stage(a: Args): number {
  const id = a._[0]
  if (!id || !(STAGE_IDS as readonly string[]).includes(id)) throw new CliError(`bake stage: unknown stage id "${id ?? ''}"; one of ${STAGE_IDS.join(', ')}`)
  out(`stage: ${id}`)
  return 0
}

export function route(a: Args): number {
  const id = a._[0]
  if (!['direct', 'design-first', 'research-first'].includes(id ?? '')) throw new CliError('bake route: direct | design-first | research-first')
  out(`route: ${id}`)
  return 0
}

const CORE_DIRS = ['skills', 'agents', 'hooks', 'lib', 'mod', 'bin', 'evals']

// A7: core code and prompts name no project, team skill, or project path.
export function forbiddenNames(): string[] {
  const names = new Set<string>()
  for (const { adapter } of loadAdapters()) {
    names.add(adapter.project)
    if (adapter.skill) names.add(adapter.skill)
    // A project's own base branch name is a project fact; common names are not.
    const base = adapter.git?.base
    if (base && !['main', 'master', 'develop', 'trunk'].includes(base)) names.add(base)
    const remote = adapter.match?.remote
    if (remote) {
      const parts = remote.split('/').filter((x) => x && !x.includes('*'))
      if (parts.length >= 2) names.add(parts.slice(-2).join('/'))
    }
  }
  return [...names].filter((n) => n.length >= 3)
}

function walk(dir: string, outFiles: string[]): void {
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name === 'types' || e.name.startsWith('.')) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, outFiles)
    else if (/\.(ts|md|json|pl|sh)$/.test(e.name) || !e.name.includes('.')) outFiles.push(p)
  }
}

export interface CoreHit {
  file: string
  line: number
  name: string
}

export function scanCore(root = BAKE_ROOT, names = forbiddenNames()): CoreHit[] {
  const files: string[] = []
  for (const d of CORE_DIRS) walk(path.join(root, d), files)
  const hits: CoreHit[] = []
  for (const f of files) {
    const lines = fs.readFileSync(f, 'utf8').split('\n')
    lines.forEach((text, i) => {
      for (const n of names) {
        const re = new RegExp(`(^|[^A-Za-z0-9_-])${n.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}($|[^A-Za-z0-9_-])`)
        if (re.test(text)) hits.push({ file: path.relative(root, f), line: i + 1, name: n })
      }
      if (/\/workspace\/[A-Za-z0-9._-]+/.test(text) && !/\/workspace\/bake\b/.test(text)) hits.push({ file: path.relative(root, f), line: i + 1, name: 'project path' })
    })
  }
  return hits
}

export function checkCore(): number {
  const hits = scanCore()
  if (!hits.length) {
    out(`check-core: ok (${forbiddenNames().length} names checked in ${CORE_DIRS.join(', ')})`)
    return 0
  }
  for (const h of hits) out(`${h.file}:${h.line}: names "${h.name}"`)
  return 1
}

// Paths the skills need, as JSON.
export function paths(): number {
  const p = resolveProject(process.cwd())
  const specs = p.adapter.specs_dir ? path.resolve(p.repoRoot ?? p.cwd, p.adapter.specs_dir) : p.dirs.specs
  out(JSON.stringify({ bake_root: BAKE_ROOT, bake_home: bakeHome(), project: p.key, project_dir: p.dirs.root, specs, corrections: p.dirs.corrections, retro: path.join(p.dirs.root, 'retro'), holdout: p.dirs.holdout }, null, 2))
  return 0
}

export function doctor(): number {
  const p = resolveProject(process.cwd())
  const lines = [
    `bake root: ${BAKE_ROOT}`,
    `BAKE_HOME: ${bakeHome()} (${homeWritable() ? 'writable' : 'NOT writable'})`,
    `node: ${process.version}`,
    `project: ${p.key} (${p.selectedFile ? 'adapter ' + path.basename(p.selectedFile) : 'no adapter: /bake'})`,
    `skill: ${p.adapter.skill ?? 'bake'}`,
    `remote: ${p.remote ?? 'none'}`,
    `launchd agent: ${process.platform === 'darwin' ? (agentStatus(p.key).loaded ? 'loaded' : 'not loaded') : 'n/a'}`,
    `specs: ${p.adapter.specs_dir ?? p.dirs.specs}`,
    `installs: ${readInstalls().join(', ') || 'none'}`,
  ]
  out(lines.join('\n'))
  return 0
}
