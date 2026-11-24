// F0 commands: /bake-note writer, stage/route announcements, the A7 core check, and doctor.
// Install, setup and removal are in setup.ts (D42).

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BAKE_ROOT, bakeHome, homeWritable } from '../home.ts'
import { resolveProject, loadAdapters, rememberProject } from '../project.ts'
import type { Project } from '../project.ts'
import { appendJsonl, writeTextAtomic } from '../fsx.ts'
import { layoutOf, readSpecs, rejectedAdapters, specFiles, specIdPath, specPaths, specRepo, specRoot, specTemplate, taskFileTemplate } from '../specs.ts'
import type { LoadedSpecs } from '../specs.ts'
import { checkSpec, closure, dependents, parseRef, renderFragment, renderImpact, renderIndex, replaceIndex, setEvidence } from '../../specblocks.ts'
import type { ParsedSpec, TaskFile as ParsedTask } from '../../specblocks.ts'
import { ignoredLocationFields, isFolderLayout } from '../../speclayout.ts'
import { SPEC_STATUSES, isSpecStatus, specSlug, specStatus } from '../../spec.ts'
import type { SpecStatusLine } from '../../spec.ts'
import { writeCorrection } from '../corrections.ts'
import { buildCorrection, serializeCorrection } from '../../correction.ts'
import type { DraftInput } from '../../correction.ts'
import { STAGE_IDS } from '../../types.ts'
import type { Adapter } from '../../types.ts'
import { CliError, flag, has, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import { agentStatus } from './launchd.ts'
import { launcherPath } from './setup.ts'
import { openTask } from './task.ts'
import { specLine } from '../../record/lines.ts'
import { readReview } from '../reviews.ts'
import { headSha } from '../git.ts'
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

// Paths the skills need, as JSON. spec_status is where status.jsonl lives, always in $BAKE_HOME (D44).
// `specs` is the folder that holds the specs the layout finds (spec 2026-11-12 D9).
export function paths(): number {
  const p = resolveProject(process.cwd())
  out(JSON.stringify({ bake_root: BAKE_ROOT, bake_home: bakeHome(), project: p.key, project_dir: p.dirs.root, specs: specRoot(p), spec_status: p.dirs.specs, corrections: p.dirs.corrections, retro: path.join(p.dirs.root, 'retro'), holdout: p.dirs.holdout }, null, 2))
  return 0
}

const SPEC_USAGE =
  'bake spec new <slug> [--task <task-id>] | mark <spec-id> <status> [--branch b] [--pr url] | list | show <spec> <ref>... | check <spec> | impact [<spec>] <ref>... | index <spec> | evidence <spec> [<A-id> <text>]'

// F1: the layout found no such spec. Nothing is written; the template and the adapter files that were not
// read (validation failed) are printed one per line.
function specNotFound(p: Project, id: string): number {
  out(`${id}: spec not found`)
  out(`searched: ${specTemplate(p)}`)
  for (const r of rejectedAdapters()) out(`adapter not read (invalid): ${r.file}`)
  return 1
}

// The spec `id` among the parsed specs, its absolute file, and its task files (only with a task template).
async function findSpec(p: Project, id: string): Promise<{ loaded: LoadedSpecs; spec: ParsedSpec; file: string; tasks: ParsedTask[] | undefined } | null> {
  const loaded = await readSpecs(p)
  const spec = loaded.specs.find((s) => s.id === id)
  if (!spec) return null
  const file = loaded.entries.find((e) => e.id === id)?.spec ?? path.resolve(loaded.base, spec.file)
  const tasks = loaded.tasks && id in loaded.tasks ? loaded.tasks[id] : undefined
  return { loaded, spec, file, tasks }
}

// `bake spec new <slug> [--task <task-id>]`: makes the folders the layout names for <YYYY-MM-DD>-<slug> (-2, -3
// when the spec file, spec folder, tasks or research folder is taken) and prints its paths; keys whose template
// the layout lacks are left out (F6). The spec file itself is the specifier's. `brief` is always
// $BAKE_HOME/<project>/specs/<spec-id>/brief.md; the /bake skill writes it, this command does not (D46).
// With --task it appends a `spec` line to that task's record (D45).
async function specNew(p: Project, a: Args): Promise<number> {
  const slug = specSlug(a._.slice(1).join(' '))
  if (!slug) throw new CliError('bake spec new <slug> [--task <task-id>]')
  // --task links the spec to an open task record (D45); checked before any folder is made.
  const taskId = flag(a, 'task')
  if (has(a, 'task') && !taskId) throw new CliError('bake spec new <slug> --task <task-id>')
  if (taskId) await openTask(p.key, taskId, 'bake spec new')
  // spec 2026-11-24-arch-restructure D5 (repoFor): a new spec has no recorded repo, so the calling toplevel, else
  // the main checkout. That root goes into the `spec` line.
  const repo = specRepo(p)
  p = { ...p, repoRoot: repo }
  const base = `${new Date().toISOString().slice(0, 10)}-${slug}`
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`
    const sp = specPaths(p, id)
    const idPath = specIdPath(p, id)
    if ([sp.spec, sp.tasksDir, sp.researchDir, idPath].some((x) => x !== undefined && fs.existsSync(x))) continue
    const dir = path.dirname(sp.spec)
    if (idPath !== sp.spec) {
      // Folder layout: making the spec's own folder claims the id.
      fs.mkdirSync(path.dirname(idPath), { recursive: true })
      try {
        fs.mkdirSync(idPath)
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'EEXIST') continue
        throw e
      }
    }
    // Sub-folders first: on failure the command fails with no `spec` line and no JSON.
    fs.mkdirSync(dir, { recursive: true })
    if (sp.researchDir) fs.mkdirSync(sp.researchDir, { recursive: true })
    if (sp.tasksDir) fs.mkdirSync(sp.tasksDir, { recursive: true })
    if (taskId) appendEvent(p.key, taskId, specLine(Date.now(), id, repo))
    const taskFile = sp.tasksDir ? taskFileTemplate(p) : undefined
    out(
      JSON.stringify(
        {
          id,
          dir,
          spec: sp.spec,
          ...(sp.researchDir ? { research: sp.researchDir } : {}),
          ...(sp.tasksDir ? { tasks: sp.tasksDir } : {}),
          ...(taskFile ? { task_file: taskFile } : {}),
          brief: path.join(p.dirs.specs, id, 'brief.md'),
          status: path.join(p.dirs.specs, id, 'status.jsonl'),
        },
        null,
        2,
      ),
    )
    return 0
  }
}

// `bake spec list`: each spec the layout finds with its status. Without adapter `layout`, flat `.md` files in
// the specs folder (from before D44) show "-".
function specList(p: Project): number {
  const rows: [string, string][] = []
  for (const e of specFiles(p)) {
    let text = ''
    try {
      text = fs.readFileSync(path.join(p.dirs.specs, e.id, 'status.jsonl'), 'utf8')
    } catch {
      // draft
    }
    rows.push([e.id, specStatus(text)])
  }
  // Loose .md files beside spec folders are specs from before D44; in a flat layout the files are the specs.
  if (isFolderLayout(layoutOf(p))) {
    let names: fs.Dirent[] = []
    try {
      names = fs.readdirSync(specRoot(p), { withFileTypes: true })
    } catch {
      // no specs yet
    }
    for (const e of names) if (e.isFile() && e.name.endsWith('.md')) rows.push([e.name, '-'])
  }
  for (const [name, status] of rows.sort((x, y) => x[0].localeCompare(y[0]))) out(`${name}  ${status}`)
  return 0
}

// `bake spec show|check|impact|index|evidence` (spec 2026-11-12 D4–D6, D8, F1, F2, F4): read the specs the layout
// finds and call the pure functions in lib/specblocks.ts. Only index and evidence write, and only the spec file.
async function specRead(p: Project, sub: string, a: Args): Promise<number> {
  const [id, ...rest] = a._.slice(1)
  if (sub === 'impact') {
    if (!id) throw new CliError('bake spec impact [<spec>] <ref>...')
    const home = parseRef(id) ? null : id
    const refs = home ? rest : [id, ...rest]
    if (!refs.length) throw new CliError('bake spec impact [<spec>] <ref>...')
    const loaded = await readSpecs(p)
    if (!loaded.specs.length || (home && !loaded.specs.some((s) => s.id === home))) return specNotFound(p, home ?? id)
    const imp = dependents(loaded.specs, home, refs, loaded.tasks ?? {})
    out(renderImpact(imp))
    return imp.notFound.length ? 1 : 0
  }
  if (!id) throw new CliError(`bake spec ${sub} <spec>${sub === 'show' ? ' <ref>...' : sub === 'evidence' ? ' [<A-id> <text>]' : ''}`)
  if (sub === 'show' && !rest.length) throw new CliError('bake spec show <spec> <ref>...')
  if (sub === 'evidence' && rest.length && (rest.length < 2 || !rest.slice(1).join(' ').trim())) throw new CliError('bake spec evidence <spec> [<A-id> <text>]')
  const found = await findSpec(p, id)
  if (!found) return specNotFound(p, id)
  const { loaded, spec, file, tasks } = found
  if (sub === 'show') {
    const f = closure(loaded.specs, id, rest)
    out(renderFragment(f))
    return f.notFound.length ? 1 : 0
  }
  if (sub === 'check') {
    const r = checkSpec(spec, { others: loaded.specs, tasks, exists: (rel) => fs.existsSync(path.resolve(loaded.base, rel)) })
    if (r.lines.length) out(r.lines.join('\n'))
    return r.exitCode
  }
  const text = fs.readFileSync(file, 'utf8')
  if (sub === 'index') {
    if (spec.format === 'sections') {
      out('format: sections')
      return 0
    }
    const next = replaceIndex(text, renderIndex(spec, tasks))
    if (next === null) throw new CliError(`bake spec index: no index markers in ${spec.file}`)
    if (next !== text) writeTextAtomic(file, next)
    out(`${spec.file}: index ${next === text ? 'unchanged' : 'written'}`)
    return 0
  }
  if (!rest.length) return evidenceFromReview(p, spec, file, text)
  // evidence <spec> <A-id> <text>: one line by hand.
  const [aId, ...words] = rest
  const next = setEvidence(text, aId, words.join(' '))
  if (next === null) {
    out(`${aId}: no acceptance criterion with an evidence line in ${spec.file}`)
    return 1
  }
  if (next !== text) writeTextAtomic(file, next)
  out(`${spec.file}: ${aId} evidence written`)
  return 0
}

// `bake spec evidence <spec>` (D8): every acceptance criterion's `evidence` line from the review record of HEAD
// (the reviewer's per-criterion lines). Only those lines change. No record with evidence: nothing is written,
// exit 1. Criteria the record lacks are named and left as they are, exit 1.
function evidenceFromReview(p: Project, spec: ParsedSpec, file: string, text: string): number {
  if (spec.format === 'sections') {
    out('format: sections')
    return 0
  }
  const sha = headSha(p.cwd)
  const rec = sha ? readReview(p.dirs, sha) : null
  const evidence = rec?.evidence ?? {}
  if (!sha || !Object.keys(evidence).length) {
    out(`no review record with evidence for ${sha ? sha.slice(0, 8) : 'HEAD'}; dispatch bake-reviewer on the committed HEAD first`)
    return 1
  }
  let next = text
  const missing: string[] = []
  let written = 0
  for (const b of spec.blocks) {
    if (b.kind !== 'A' || b.file !== spec.file || !b.fields.some((f) => f.name === 'evidence')) continue
    const value = evidence[b.id]
    const changed = value === undefined ? null : setEvidence(next, b.id, value)
    if (changed === null) {
      missing.push(b.id)
      continue
    }
    next = changed
    written++
  }
  if (next !== text) writeTextAtomic(file, next)
  out(`${spec.file}: evidence written for ${written} criteria from the review of ${sha.slice(0, 8)}`)
  for (const m of missing) out(`${m}: no evidence in the review record`)
  return missing.length ? 1 : 0
}

// `bake spec mark <spec-id> <status> [--branch b] [--pr url]`: the only writer of status.jsonl (D44).
export async function spec(a: Args): Promise<number> {
  const sub = a._[0]
  const p = resolveProject(process.cwd())
  if (sub === 'new') return specNew(p, a)
  if (sub === 'mark') {
    const [id, status] = [a._[1] ?? '', a._[2] ?? '']
    if (!isSpecStatus(status)) throw new CliError(`bake spec mark <spec-id> <${SPEC_STATUSES.join('|')}> [--branch b] [--pr url]`)
    if (!specFiles(p, id).length) throw new CliError(`bake spec mark: no spec ${id} at ${specTemplate(p)}`)
    const branch = flag(a, 'branch')
    const pr = flag(a, 'pr')
    const line: SpecStatusLine = { at: new Date().toISOString(), status, ...(branch ? { branch } : {}), ...(pr ? { pr } : {}) }
    appendJsonl(path.join(p.dirs.specs, id, 'status.jsonl'), line)
    out(`${id}: ${status}`)
    return 0
  }
  if (sub === 'list' || sub === undefined) return specList(p)
  if (sub === 'show' || sub === 'check' || sub === 'impact' || sub === 'index' || sub === 'evidence') return specRead(p, sub, a)
  throw new CliError(SPEC_USAGE)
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
      enable: pluginEnabled(readPluginLayers(p.repoRoot)),
      worktreeIncludeMissing: p.repoRoot ? worktreeIncludeMissing(p.repoRoot) : false,
    },
    os.homedir(),
  )
  out(text)
  return 0
}
