// F0 commands: /bake-note writer, stage/route announcements, the A7 core check, and doctor.
// Install, setup and removal are in setup.ts (D42).

import fs from 'node:fs'
import path from 'node:path'
import { BAKE_ROOT, bakeHome, homeWritable } from '../home.ts'
import { resolveProject, loadAdapters, rememberProject } from '../project.ts'
import { writeCorrection } from '../corrections.ts'
import { buildCorrection, serializeCorrection } from '../../correction.ts'
import type { DraftInput } from '../../correction.ts'
import { STAGE_IDS } from '../../types.ts'
import { CliError, flag, has, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import { agentStatus } from './launchd.ts'
import { launcherPath } from './setup.ts'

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
    `setup: ${fs.existsSync(launcherPath()) ? 'done (launcher ' + launcherPath() + ')' : 'not yet: run /bake-setup or bake setup'}`,
  ]
  out(lines.join('\n'))
  return 0
}
