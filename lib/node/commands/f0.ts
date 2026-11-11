// F0 commands: /bake-note writer, stage/route announcements, the A7 core check, and doctor.
// Install, setup and removal are in setup.ts (D42).

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BAKE_ROOT, bakeHome, homeWritable } from '../home.ts'
import { resolveProject, loadAdapters, rememberProject } from '../project.ts'
import type { Project } from '../project.ts'
import { appendJsonl } from '../fsx.ts'
import { SPEC_STATUSES, isSpecId, isSpecStatus, specSlug, specStatus } from '../../spec.ts'
import type { SpecStatusLine } from '../../spec.ts'
import { writeCorrection } from '../corrections.ts'
import { buildCorrection, serializeCorrection } from '../../correction.ts'
import type { DraftInput } from '../../correction.ts'
import { STAGE_IDS } from '../../types.ts'
import { CliError, flag, has, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import { agentStatus } from './launchd.ts'
import { launcherPath } from './setup.ts'
import { openTask } from './task.ts'
import { appendEvent } from '../tasks.ts'
import { pluginEnabled } from '../../plugins.ts'
import type { PluginEnabled } from '../../plugins.ts'
import { readPluginLayers, worktreeIncludeMissing } from '../plugins.ts'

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

// The plugin's own name from its manifest, or null when the manifest is missing or broken.
function pluginName(): string | null {
  try {
    const name = JSON.parse(fs.readFileSync(path.join(BAKE_ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).name
    return typeof name === 'string' && name ? name : null
  } catch {
    return null
  }
}

// A7: core code and prompts name no project, team skill, or project path.
// D50: bake's own adapter (project = manifest name) is skipped whole; without a manifest nothing is skipped.
export function forbiddenNames(): string[] {
  const names = new Set<string>()
  const self = pluginName()
  for (const { adapter } of loadAdapters()) {
    if (self !== null && adapter.project === self) continue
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

function specsRoot(p: Project): string {
  return p.adapter.specs_dir ? path.resolve(p.repoRoot ?? p.cwd, p.adapter.specs_dir) : p.dirs.specs
}

// Paths the skills need, as JSON. spec_status is where status.jsonl lives, always in $BAKE_HOME (D44).
export function paths(): number {
  const p = resolveProject(process.cwd())
  out(JSON.stringify({ bake_root: BAKE_ROOT, bake_home: bakeHome(), project: p.key, project_dir: p.dirs.root, specs: specsRoot(p), spec_status: p.dirs.specs, corrections: p.dirs.corrections, retro: path.join(p.dirs.root, 'retro'), holdout: p.dirs.holdout }, null, 2))
  return 0
}

// `bake spec new <slug> [--task <task-id>]`: makes specs/<YYYY-MM-DD>-<slug>/ (-2, -3 when taken) with research/ and
// tasks/, and prints its paths. `brief` is always $BAKE_HOME/<project>/specs/<spec-id>/brief.md, even with specs_dir;
// the /bake skill writes it, this command does not make it (D46).
// With --task it appends a `spec` line to that task's record (D45).
// `bake spec mark <spec-id> <status> [--branch b] [--pr url]`: the only writer of status.jsonl (D44).
// `bake spec list`: each spec with its status; files from before D44 show "-".
export function spec(a: Args): number {
  const sub = a._[0]
  const p = resolveProject(process.cwd())
  const root = specsRoot(p)
  if (sub === 'new') {
    const slug = specSlug(a._.slice(1).join(' '))
    if (!slug) throw new CliError('bake spec new <slug> [--task <task-id>]')
    // --task links the spec to an open task record (D45); checked before the folder is made.
    const taskId = flag(a, 'task')
    if (has(a, 'task') && !taskId) throw new CliError('bake spec new <slug> --task <task-id>')
    if (taskId) openTask(p.key, taskId, 'bake spec new')
    const base = `${new Date().toISOString().slice(0, 10)}-${slug}`
    fs.mkdirSync(root, { recursive: true })
    for (let n = 1; ; n++) {
      const id = n === 1 ? base : `${base}-${n}`
      const dir = path.join(root, id)
      try {
        fs.mkdirSync(dir)
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'EEXIST') continue
        throw e
      }
      // Sub-folders first: on failure the command fails with no `spec` line and no JSON; the spec folder stays.
      const research = path.join(dir, 'research')
      const tasks = path.join(dir, 'tasks')
      fs.mkdirSync(research)
      fs.mkdirSync(tasks)
      if (taskId) appendEvent(p.key, taskId, { type: 'spec', at: Date.now(), spec_id: id })
      out(JSON.stringify({ id, dir, spec: path.join(dir, 'spec.md'), research, tasks, brief: path.join(p.dirs.specs, id, 'brief.md'), status: path.join(p.dirs.specs, id, 'status.jsonl') }, null, 2))
      return 0
    }
  }
  if (sub === 'mark') {
    const [id, status] = [a._[1] ?? '', a._[2] ?? '']
    if (!isSpecStatus(status)) throw new CliError(`bake spec mark <spec-id> <${SPEC_STATUSES.join('|')}> [--branch b] [--pr url]`)
    if (!isSpecId(id) || !fs.existsSync(path.join(root, id))) throw new CliError(`bake spec mark: no spec folder ${path.join(root, id)}`)
    const branch = flag(a, 'branch')
    const pr = flag(a, 'pr')
    const line: SpecStatusLine = { at: new Date().toISOString(), status, ...(branch ? { branch } : {}), ...(pr ? { pr } : {}) }
    appendJsonl(path.join(p.dirs.specs, id, 'status.jsonl'), line)
    out(`${id}: ${status}`)
    return 0
  }
  if (sub === 'list' || sub === undefined) {
    let names: fs.Dirent[] = []
    try {
      names = fs.readdirSync(root, { withFileTypes: true })
    } catch {
      // no specs yet
    }
    for (const e of names.sort((x, y) => x.name.localeCompare(y.name))) {
      if (e.isDirectory() && isSpecId(e.name)) {
        let text = ''
        try {
          text = fs.readFileSync(path.join(p.dirs.specs, e.name, 'status.jsonl'), 'utf8')
        } catch {
          // draft
        }
        out(`${e.name}  ${specStatus(text)}`)
      } else if (e.isFile() && e.name.endsWith('.md')) out(`${e.name}  -`)
    }
    return 0
  }
  throw new CliError('bake spec new <slug> | mark <spec-id> <status> [--branch b] [--pr url] | list')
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
  remote: string | null
  launchd: string
  specs: string
  // D77: left out, the lines are not drawn.
  enable?: PluginEnabled
  worktreeIncludeMissing?: boolean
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

export function doctorText(d: DoctorInfo, userHome: string): string {
  const short = (p: string) => (p === userHome || p.startsWith(userHome + '/') ? '~' + p.slice(userHome.length) : p)
  const row = (label: string, value: string) => `  ${label.padEnd(11)}${value}`
  const delegate = d.skill && d.skill !== 'bake' ? [`→ 이 저장소는 /${d.skill} 흐름으로 진행한다. bake 절차를 쓰지 않는다.`] : []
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
      remote: p.remote,
      launchd: process.platform === 'darwin' ? (agentStatus(p.key).loaded ? 'loaded' : 'not loaded') : 'n/a',
      specs: specsRoot(p),
      enable: pluginEnabled(readPluginLayers(p.repoRoot)),
      worktreeIncludeMissing: p.repoRoot ? worktreeIncludeMissing(p.repoRoot) : false,
    },
    os.homedir(),
  )
  out(text)
  return 0
}
