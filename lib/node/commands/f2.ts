// F2 commands: adapter inference and approval (§4.7 intake), the retro pipeline (D3, D9, D10, D33), and the
// failure collector (D8).

import fs from 'node:fs'
import path from 'node:path'
import { BAKE_ROOT, projectDirs } from '../home.ts'
import { adaptersDir, resolveProject, resolveProjectByKey, rememberProject } from '../project.ts'
import type { Project } from '../project.ts'
import { ensureDir, readJson, writeJsonAtomic } from '../fsx.ts'
import { loadCorrections, updateCorrection, writeCorrection } from '../corrections.ts'
import { changedFiles, defaultBranch, git, headSha, run } from '../git.ts'
import { createWorktree } from '../worktree.ts'
import { validateAdapter, normalizeRemote, BAKE_GRAPH, withSkill } from '../../adapter.ts'
import type { Adapter, Correction, SpecLayout } from '../../types.ts'
import { effectiveLayout, ignoredLocationFields, matchLayout, validateLayout } from '../../speclayout.ts'
import { DEFAULT_ALLOWED_TOOLS } from '../../headless.ts'
import { validateProposals, PERSONAL_PATHS, RUNG_ORDER } from '../../retro.ts'
import type { Proposal } from '../../retro.ts'
import { matchesAny, parseDiff, scan, formatFindings } from '../../pushgate.ts'
import { sanitize } from '../../mask.ts'
import { CliError, flag, has, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import { forbiddenNames, projectSkillFile, scanCore } from './f0.ts'
import { installAgent } from './launchd.ts'
import { createItem } from '../inbox.ts'
import { appendTriage, readCandidates, readTriage } from '../candidates.ts'
import { improvementChain, openCandidates } from '../../candidate.ts'
import type { TriageLine } from '../../candidate.ts'

// `remember` false: a read-only command (retro candidates) must not write project.json either.
function projectFor(a: Args, remember = true): Project {
  const key = flag(a, 'project')
  const p = key ? resolveProjectByKey(key) : resolveProject(process.cwd())
  if (!p) throw new CliError(`unknown project ${key}`)
  if (remember && p.mainWorktree) rememberProject(p)
  return p
}

// ---------- adapter ----------

interface Toolchain {
  file: string
  verify: string
  tool: string
  // The language runtime the project's code runs on, allowed in unattended runs (D41).
  runtime?: string
}

export function detectToolchain(dir: string): Toolchain | null {
  const has = (f: string) => fs.existsSync(path.join(dir, f))
  if (has('package.json')) {
    const pkg = readJson<{ scripts?: Record<string, string> }>(path.join(dir, 'package.json'))
    const pm = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lockb') || has('bun.lock') ? 'bun' : 'npm'
    return { file: 'package.json', verify: `${pm} test`, tool: pm, runtime: pm === 'bun' ? 'bun' : 'node' }
  }
  if (has('pubspec.yaml')) {
    const flutter = /\bflutter\s*:/.test(fs.readFileSync(path.join(dir, 'pubspec.yaml'), 'utf8'))
    return { file: 'pubspec.yaml', verify: flutter ? 'flutter test' : 'dart test', tool: flutter ? 'flutter' : 'dart', runtime: 'dart' }
  }
  if (has('Cargo.toml')) return { file: 'Cargo.toml', verify: 'cargo test', tool: 'cargo' }
  if (has('pyproject.toml')) return { file: 'pyproject.toml', verify: 'pytest', tool: 'pytest', runtime: 'python3' }
  if (has('go.mod')) return { file: 'go.mod', verify: 'go test ./...', tool: 'go', runtime: 'go' }
  if (has('Makefile') && /^test:/m.test(fs.readFileSync(path.join(dir, 'Makefile'), 'utf8'))) return { file: 'Makefile', verify: 'make test', tool: 'make' }
  return null
}

// ---------- layout inference (spec 2026-11-12 D12, F11) ----------

const DATED = /^\d{4}-\d{2}-\d{2}/
const SPEC_FILE = 'spec.md'
// `<letter prefix><number>-<rest>.md`; the prefix may end in `-` or `_`.
const TASK_FILE = /^([A-Za-z]+[-_]?)?(\d+)-([^/]+)\.md$/

export interface InferredLayout {
  layout?: SpecLayout
  // What was found and why a template was not chosen, one line each.
  notes: string[]
}

const files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`

function countBy(keys: string[]): [string, number][] {
  const m = new Map<string, number>()
  for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

// D12: only the shape of tracked markdown paths (repo-relative, slash separated) counts.
export function inferLayout(paths: string[]): InferredLayout {
  const md = paths.filter((f) => f.endsWith('.md') && !/[{}]/.test(f))
  const specKeys: string[] = []
  for (const f of md) {
    const segs = f.split('/')
    const name = segs[segs.length - 1]
    if (DATED.test(name)) specKeys.push([...segs.slice(0, -1), '{id}.md'].join('/'))
    else if (name === SPEC_FILE && segs.length >= 2 && DATED.test(segs[segs.length - 2])) specKeys.push([...segs.slice(0, -2), '{id}', SPEC_FILE].join('/'))
  }
  const specs = countBy(specKeys).filter(([t]) => validateLayout({ spec: t }).length === 0)
  if (!specs.length) return { notes: ['layout: not written: no markdown file or spec.md folder starts with a date'] }
  const [top, n] = specs[0]
  const tied = specs.filter(([, c]) => c === n)
  if (tied.length > 1) {
    return {
      notes: [
        `layout: not written: ${tied.length} templates match ${files(n)} each`,
        ...specs.map(([t, c]) => `layout.spec candidate ${t}: ${files(c)}, not chosen: ${c === n ? 'tie' : `fewer than ${files(n)}`}`),
      ],
    }
  }
  const notes = [`layout.spec: ${top} (${files(n)})`, ...specs.slice(1).map(([t, c]) => `layout.spec candidate ${t}: ${files(c)}, not chosen: fewer than ${top}`)]
  const layout: SpecLayout = { spec: top }
  const ids = new Set(md.map((f) => matchLayout(top, f)?.id).filter((v): v is string => Boolean(v)))
  const taskKeys: string[] = []
  for (const f of md) {
    const segs = f.split('/')
    const m = TASK_FILE.exec(segs[segs.length - 1])
    const at = segs.findIndex((s, i) => i < segs.length - 1 && ids.has(s))
    if (!m || at < 0) continue
    taskKeys.push([...segs.slice(0, at), '{id}', ...segs.slice(at + 1, -1), `${m[1] ?? ''}{n}-{slug}.md`].join('/'))
  }
  const tasks = countBy(taskKeys).filter(([t]) => validateLayout({ spec: top, tasks: t }).length === 0)
  const fallback = effectiveLayout({ layout: { spec: top } }, '').tasks
  if (tasks.length === 1) {
    const [t, c] = tasks[0]
    if (t === fallback) notes.push(`layout.tasks: default ${t} (${files(c)})`)
    else {
      layout.tasks = t
      notes.push(`layout.tasks: ${t} (${files(c)})`)
    }
  } else if (tasks.length > 1) {
    notes.push(`layout.tasks: not written: task files differ in path or prefix: ${tasks.map(([t, c]) => `${t}: ${files(c)}`).join(', ')}`)
  } else notes.push(fallback ? `layout.tasks: default ${fallback} (no task files)` : 'layout.tasks: not written: no task files in folders named after a spec id')
  return { layout, notes }
}

function trackedFiles(dir: string): string[] {
  const r = run('git', ['ls-files', '-z'], { cwd: dir })
  return r.code === 0 ? r.stdout.split('\0').filter(Boolean) : []
}

// D92: origin when there is one, else the main worktree, so the repository selects the adapter it wrote.
function matchFor(p: Project): Pick<Adapter, 'match'> {
  if (p.remote) return { match: { remote: normalizeRemote(p.remote) } }
  return p.mainWorktree ? { match: { path: p.mainWorktree } } : {}
}

export function inferAdapter(p: Project, inferred: InferredLayout = inferLayout(trackedFiles(p.repoRoot ?? p.cwd))): Adapter {
  const dir = p.repoRoot ?? p.cwd
  const tc = detectToolchain(dir)
  const verifyCmd = tc?.verify ?? ''
  const first = verifyCmd.split(' ').slice(0, 2).join(' ')
  return {
    project: p.key,
    ...matchFor(p),
    status: 'inferred',
    stage_map: [],
    graph: BAKE_GRAPH,
    verify: { command: verifyCmd, approved: false },
    git: {
      base: defaultBranch(dir) ?? 'main',
      allowed_remotes: ['origin'],
      sensitive_paths: ['.github/**', '.claude/**', 'CLAUDE.md', 'AGENTS.md', '.env*', '*.pem', '*.p12', '*.key', '*.keystore', '*.jks'],
    },
    // The verify command and the project's own runtime; the sandbox (D41) is the boundary for what they run.
    headless: { allowed_tools: [...DEFAULT_ALLOWED_TOOLS, ...(first ? [`Bash(${first}:*)`] : []), ...(tc?.runtime ? [`Bash(${tc.runtime}:*)`] : [])] },
    limits: { concurrent: 2, task_minutes: 60, daily_tasks: 5 },
    project_layer: { proposal_paths: ['CLAUDE.md', 'AGENTS.md', 'docs/**', '.eslintrc*', 'eslint.config.*', 'analysis_options.yaml', '.claude/skills/**', '.claude/agents/**'] },
    retro: { remind_after: 5 },
    ...(inferred.layout ? { layout: inferred.layout } : {}),
  }
}

const DEFAULT_PROJECT_SPECS = 'docs/specs'

// The answers of the adapter gate (D44): the verify command (--verify: the detected one is right;
// --verify-command: the person's own), where specs go, and unattended runs (installed by the caller).
// spec 2026-11-12 D12: project scope is written as `layout`; with `layout` the old location fields are removed
// and returned as `removed` lines.
// `--named <alias>=<path>` (D12): the alias is what a reference writes before `:` and the path a file inside the
// repository, relative to its root.
function namedDocs(a: Args, repoRoot: string): Record<string, string> {
  const named: Record<string, string> = {}
  const usage = 'bake adapter approve: --named <alias>=<path>, a file inside the repository relative to its root'
  const root = fs.realpathSync(repoRoot)
  for (const v of a.multi.named ?? []) {
    const eq = v.indexOf('=')
    const alias = eq > 0 ? v.slice(0, eq).trim() : ''
    const rel = eq > 0 ? v.slice(eq + 1).trim() : ''
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(alias) || !rel || path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) throw new CliError(`${usage}: ${v}`)
    let real: string
    try {
      real = fs.realpathSync(path.join(repoRoot, rel))
    } catch {
      throw new CliError(`bake adapter approve: --named ${alias}: no file ${rel} in the repository`)
    }
    const inside = path.relative(root, real)
    if (inside.startsWith('..') || path.isAbsolute(inside) || !fs.statSync(real).isFile()) throw new CliError(`bake adapter approve: --named ${alias}: ${rel} is not a file inside the repository`)
    named[alias] = rel.replace(/\/+/g, '/').replace(/^\.\//, '')
  }
  if (has(a, 'named') && !Object.keys(named).length) throw new CliError(usage)
  return named
}

function approvedAdapter(cur: Adapter, a: Args, p: Project): { next: Adapter; removed: string[] } {
  const repoRoot = p.repoRoot ?? p.cwd
  // D92: an adapter written without match (older bake, no origin) gets one, or no repository would select it.
  const next: Adapter = { ...cur, ...(cur.match ? {} : matchFor(p)), status: 'approved' }
  const command = flag(a, 'verify-command')?.trim()
  if (command) {
    next.verify = { ...cur.verify, command, approved: true }
    const first = command.split(/\s+/).slice(0, 2).join(' ')
    const tool = `Bash(${first}:*)`
    const allowed = cur.headless?.allowed_tools
    if (allowed && !allowed.includes(tool)) next.headless = { ...cur.headless, allowed_tools: [...allowed, tool] }
  } else if (has(a, 'verify')) {
    if (!cur.verify?.command) throw new CliError('bake adapter approve: no verify command was detected; pass --verify-command <cmd>')
    next.verify = { ...cur.verify, approved: true }
  }
  const skill = flag(a, 'skill')
  if (has(a, 'skill')) {
    try {
      Object.assign(next, withSkill(next, skill ?? ''))
    } catch (e) {
      throw new CliError(`bake adapter approve: --skill: ${(e as Error).message}`)
    }
  }
  const scope = flag(a, 'specs')
  const dir = flag(a, 'specs-dir')
  if (scope !== undefined && scope !== 'user' && scope !== 'project') throw new CliError('bake adapter approve: --specs user|project')
  if (scope === 'user' && dir !== undefined) throw new CliError('bake adapter approve: --specs-dir is for project scope; leave it out with --specs user')
  if (dir !== undefined && (path.isAbsolute(dir) || path.normalize(dir).split(path.sep).includes('..') || ['', '.'].includes(path.normalize(dir.trim()).replace(/\/+$/, '')))) {
    throw new CliError('bake adapter approve: --specs-dir is a path inside the repository, relative to its root')
  }
  if (scope === 'user') {
    delete next.specs_dir
    delete next.layout
  } else if (dir !== undefined || (scope === 'project' && !cur.layout)) {
    const base = (dir ?? cur.specs_dir ?? DEFAULT_PROJECT_SPECS).trim().replace(/\/+$/, '')
    next.layout = { ...(cur.layout?.named ? { named: cur.layout.named } : {}), spec: `${base}/{id}/spec.md` }
  }
  const named = namedDocs(a, repoRoot)
  if (Object.keys(named).length) {
    if (scope === 'user') throw new CliError('bake adapter approve: --named is for project scope; leave out --specs user')
    // No layout yet: layout.spec keeps the current place (specs_dir); user-scope specs have no repository place.
    if (!next.layout && cur.specs_dir === undefined) throw new CliError('bake adapter approve: --named needs specs in the repository; add --specs project or --specs-dir <path>')
    const layout = next.layout ?? { spec: `${cur.specs_dir!.trim().replace(/\/+$/, '')}/{id}/spec.md` }
    next.layout = { ...layout, named: { ...layout.named, ...named } }
  }
  const removed: string[] = []
  if (next.layout) {
    if (next.specs_dir !== undefined) removed.push(`removed specs_dir: ${next.specs_dir}`)
    delete next.specs_dir
    if (next.artifacts) {
      const art = { ...next.artifacts }
      for (const k of ['spec', 'tasks'] as const) {
        if (art[k] !== undefined) removed.push(`removed artifacts.${k}: ${art[k]}`)
        delete art[k]
      }
      if (Object.keys(art).length) next.artifacts = art
      else delete next.artifacts
    }
  }
  return { next, removed }
}

// spec 2026-11-24 D9, F11: `approve --layout` infers the layout again and adds only that field. Every other
// field (skill, stage_map, status, old location fields) stays as the person wrote it. Nothing is written
// when the layout cannot be inferred or is already there.
function approveLayout(cur: Adapter, a: Args, p: Project, file: string): number {
  const other = Object.keys(a.flags).filter((k) => k !== 'layout' && k !== 'project')
  if (other.length || flag(a, 'layout') !== undefined) throw new CliError('bake adapter approve --layout: takes no value and no other flags')
  if (cur.layout) throw new CliError(`bake adapter approve --layout: ${file} already has layout (${cur.layout.spec}); not changed`)
  const inferred = inferLayout(trackedFiles(p.repoRoot ?? p.cwd))
  if (!inferred.layout) throw new CliError(`${inferred.notes.join('\n')}\nbake adapter approve --layout: ${file} not changed`)
  const next: Adapter = { ...cur, layout: inferred.layout }
  const errs = validateAdapter(next)
  if (errs.length) throw new CliError(errs.map((e) => `${e.path}: ${e.message}`).join('\n'))
  fs.writeFileSync(file, JSON.stringify(next, null, 2) + '\n')
  out(`added layout to ${file}`)
  out(JSON.stringify({ layout: next.layout }, null, 2))
  out(inferred.notes.join('\n'))
  const ignored = ignoredLocationFields(next)
  if (ignored.length) out(`adapter: layout이 있어 무시함: ${ignored.join(', ')}`)
  return 0
}

function adapterFile(key: string): string {
  return path.join(adaptersDir(), `${key}.json`)
}

export function adapterCmd(a: Args): number {
  const sub = a._[0] ?? 'show'
  const p = projectFor(a)
  const file = p.selectedFile ?? adapterFile(p.key)
  if (sub === 'show') {
    out(p.selected ? JSON.stringify(p.selected, null, 2) : `no adapter for ${p.key}; /bake uses its built-in graph`)
    return 0
  }
  if (sub === 'validate') {
    const v = readJson<Adapter>(flag(a, 'file') ?? file)
    const errs = validateAdapter(v)
    out(errs.length ? errs.map((e) => `${e.path}: ${e.message}`).join('\n') : 'adapter: valid')
    // F10: not an error; the ignored fields are named so a person does not edit them for nothing (R9).
    const ignored = ignoredLocationFields(v)
    if (ignored.length) out(`adapter: layout이 있어 무시함: ${ignored.join(', ')}`)
    return errs.length ? 1 : 0
  }
  if (sub === 'infer') {
    if (fs.existsSync(file) && !has(a, 'force')) {
      const cur = readJson<Adapter>(file)
      // spec 2026-11-24 D9: an adapter without layout gets only a draft; approve --layout writes it (main:D10).
      if (cur && !cur.layout) {
        const inferred = inferLayout(trackedFiles(p.repoRoot ?? p.cwd))
        out(`${file} exists (status ${cur.status}); not changed`)
        if (inferred.layout) out(JSON.stringify({ layout: inferred.layout }, null, 2))
        out(inferred.notes.join('\n'))
        if (inferred.layout) out('to add this layout and keep the other fields: bake adapter approve --layout')
        return 0
      }
      out(`${file} exists (status ${cur?.status}); pass --force to infer again`)
      return 0
    }
    const inferred = inferLayout(trackedFiles(p.repoRoot ?? p.cwd))
    const draft = inferAdapter(p, inferred)
    ensureDir(path.dirname(file))
    fs.writeFileSync(file, JSON.stringify(draft, null, 2) + '\n')
    out(`${file}\n${JSON.stringify(draft, null, 2)}`)
    out(inferred.notes.join('\n'))
    return 0
  }
  if (sub === 'approve') {
    const cur = readJson<Adapter>(file)
    if (!cur) throw new CliError(`no adapter at ${file}`)
    if (has(a, 'layout')) return approveLayout(cur, a, p, file)
    const { next, removed } = approvedAdapter(cur, a, p)
    const errs = validateAdapter(next)
    if (errs.length) throw new CliError(errs.map((e) => `${e.path}: ${e.message}`).join('\n'))
    fs.writeFileSync(file, JSON.stringify(next, null, 2) + '\n')
    // D10: only the person runs approve. The adapter is their data in $BAKE_HOME/adapters (D43), not a bake commit.
    out(`approved ${file}`)
    out(`verify: ${next.verify?.command || 'none'}${next.verify?.approved ? ' (approved)' : ' (not approved: unattended runs stop at the commit)'}`)
    if (next.layout) out(`specs: project (${next.layout.spec}, in the repository and its pull requests)`)
    else out(next.specs_dir ? `specs: project (${next.specs_dir}, in the repository and its pull requests)` : `specs: user (${p.dirs.specs})`)
    if (has(a, 'skill') && next.skill) {
      const skillFile = projectSkillFile(p.repoRoot, next.skill)
      out(`skill: ${next.skill} (${skillFile ?? `no .claude/skills/${next.skill}/SKILL.md: /bake calls Skill(${next.skill})`})`)
    }
    if (removed.length) out(removed.join('\n'))
    if (has(a, 'unattended')) {
      if (process.platform !== 'darwin' && process.env.BAKE_NO_LAUNCHCTL !== '1') out('unattended runs: launchd is macOS only; not installed')
      else {
        rememberProject(p)
        out(`unattended runs: ${installAgent(p.key)}`)
      }
    }
    return 0
  }
  throw new CliError('bake adapter show|infer|validate|approve [--layout] [--verify | --verify-command <cmd>] [--specs user|project] [--specs-dir <path>] [--named <alias>=<path>]... [--skill <name>] [--unattended]')
}

// ---------- retro ----------

function retroDir(p: Project): string {
  return path.join(p.dirs.root, 'retro')
}

// §8: a correction whose basis rule changed since its commit is marked for review.
export function basisChanged(p: Project, c: Correction): boolean {
  if (!c.basis || !p.mainWorktree) return false
  const m = /^(\S+).*?\bat ([0-9a-f]{7,40})\b/.exec(c.basis)
  if (!m) return false
  const changed = git(p.mainWorktree, 'log', '--format=%H', `${m[2]}..HEAD`, '--', m[1])
  return Boolean(changed)
}

export function retroPrepare(p: Project, nominated: string[]): Record<string, unknown> {
  const all = loadCorrections(p.key)
  const open = all.filter((c) => c.status === 'open')
  const promoted = all.filter((c) => c.status === 'promoted')
  const packet = {
    project: p.key,
    prepared_at: new Date().toISOString(),
    nominated,
    ladder: RUNG_ORDER,
    personal_paths: PERSONAL_PATHS,
    project_proposal_paths: p.adapter.project_layer?.proposal_paths ?? [],
    personal_files: ['skills', 'agents', 'hooks', 'lib', 'mod'].flatMap((d) => listRel(path.join(BAKE_ROOT, d))),
    open_corrections: open,
    review_again: promoted.filter((c) => basisChanged(p, c)).map((c) => ({ id: c.id, basis: c.basis, promoted_to: c.promoted_to })),
    rules: [
      'Propose only for 2+ corrections with the same pattern, a blocker, or a nominated correction (D9).',
      'Pick the most mechanical rung first: check (lint/hook/CI) > rule (repo rules) > decision (ADR) > prompt.',
      'A rule that names a project goes to the project (layer "project"); the personal layer is project-agnostic (D3).',
      'Cite correction ids in every proposal. Propose deleting rules nothing uses.',
    ],
  }
  ensureDir(retroDir(p))
  writeJsonAtomic(path.join(retroDir(p), 'packet.json'), packet)
  return packet
}

function listRel(dir: string): string[] {
  const out: string[] = []
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue
      const f = path.join(d, e.name)
      if (e.isDirectory()) walk(f)
      else out.push(path.relative(BAKE_ROOT, f))
    }
  }
  try {
    walk(dir)
  } catch {
    // missing dir
  }
  return out
}

function readProposals(a: Args, p: Project): Proposal[] {
  const file = flag(a, 'file') ?? path.join(retroDir(p), 'proposals.json')
  const text = file === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(file, 'utf8')
  const m = /\[[\s\S]*\]/.exec(text)
  if (!m) throw new CliError('no JSON array of proposals found')
  // Observer text is stored in $BAKE_HOME: no code, no secrets (D32).
  const list = (JSON.parse(m[0]) as Proposal[]).map((x) => ({ ...x, summary: sanitize(String(x.summary ?? '')).text, change: sanitize(String(x.change ?? '')).text }))
  if (file === '-' || flag(a, 'file')) writeJsonAtomic(path.join(retroDir(p), 'proposals.json'), list)
  return list
}

function retroContext(p: Project, nominated: string[]) {
  return {
    corrections: loadCorrections(p.key),
    nominated: new Set(nominated),
    projectProposalPaths: p.adapter.project_layer?.proposal_paths ?? [],
    forbiddenNames: forbiddenNames(),
  }
}

function packetNominated(p: Project): string[] {
  return readJson<{ nominated: string[] }>(path.join(retroDir(p), 'packet.json'))?.nominated ?? []
}

function findProposal(a: Args, p: Project): Proposal {
  const id = flag(a, 'proposal')
  const list = readJson<Proposal[]>(path.join(retroDir(p), 'proposals.json')) ?? []
  const pr = list.find((x) => x.id === id)
  if (!pr) throw new CliError(`no proposal ${id}; run bake retro validate --file <observer output> first`)
  const v = validateProposals([pr], retroContext(p, packetNominated(p)))
  if (!v.accepted.length) throw new CliError(`proposal ${id} is rejected: ${v.rejected[0]?.reason}`)
  return pr
}

function markPromoted(p: Project, ids: string[], to: string): void {
  for (const c of loadCorrections(p.key)) {
    if (ids.includes(c.id)) updateCorrection(p.key, { ...c, status: 'promoted', promoted_to: to })
  }
}

// 결정14: at most this many open candidates are shown per retro; the rest wait for the next one.
const CANDIDATES_SHOWN = 30

// `bake retro candidates`: reads candidates, triage lines and corrections; writes nothing (결정10, 17).
export function retroCandidates(p: Project): { open: number; shown: unknown[]; recent: unknown[] } {
  const c = readCandidates(p.key)
  const t = readTriage(p.key)
  const open = openCandidates(c, t)
  return { open: open.length, shown: open.slice(0, CANDIDATES_SHOWN), recent: improvementChain(c, t, loadCorrections(p.key)) }
}

// `bake retro triage`: checks every id first and appends only when all pass (결정10).
export function retroTriage(p: Project, ids: string[], noted: string | undefined, drop: boolean): TriageLine[] {
  if (!ids.length) throw new CliError('bake retro triage <candidate-id>... --noted <correction-id> | --drop')
  if (drop === (noted !== undefined)) throw new CliError('bake retro triage needs exactly one of --noted <correction-id> and --drop')
  const c = readCandidates(p.key)
  const t = readTriage(p.key)
  const known = new Set(c.map((x) => x.id))
  const open = new Set(openCandidates(c, t).map((x) => x.id))
  const errors: string[] = []
  for (const id of new Set(ids)) {
    if (!known.has(id)) errors.push(`no candidate ${id}`)
    else if (!open.has(id)) errors.push(`candidate ${id} is already closed`)
  }
  if (noted !== undefined && !loadCorrections(p.key).some((x) => x.id === noted)) errors.push(`no correction ${noted}`)
  if (errors.length) throw new CliError(errors.join('; '))
  const at = new Date().toISOString()
  const lines: TriageLine[] = [...new Set(ids)].map((id) => (noted !== undefined ? { at, candidate_id: id, outcome: 'noted', correction_id: noted } : { at, candidate_id: id, outcome: 'dropped' }))
  appendTriage(p.key, lines)
  return lines
}

export function retro(a: Args): number {
  const sub = a._[0]
  const p = projectFor(a, sub !== 'candidates')
  if (sub === 'prepare') {
    const nominated = a.multi.nominate ?? []
    const packet = retroPrepare(p, nominated)
    out(JSON.stringify(packet, null, 2))
    return 0
  }
  if (sub === 'validate') {
    const list = readProposals(a, p)
    const r = validateProposals(list, retroContext(p, packetNominated(p)))
    out(JSON.stringify(r, null, 2))
    return 0
  }
  if (sub === 'apply') {
    // Personal layer: the skill already edited target_path in the bake repo after the person approved (D10).
    const pr = findProposal(a, p)
    if (pr.layer !== 'personal') throw new CliError('apply is for personal-layer proposals; use propose-start/propose-finish')
    const changed = changedFiles(BAKE_ROOT)
    if (!changed.length) throw new CliError('no change in the bake repo to apply')
    const outside = changed.filter((f) => f !== pr.target_path && !f.startsWith('evals/'))
    if (outside.length) throw new CliError(`changes outside ${pr.target_path}: ${outside.join(', ')}`)
    const hits = scanCore()
    if (hits.length) throw new CliError(`check-core failed (A7): ${hits.map((h) => `${h.file}:${h.line} ${h.name}`).join('; ')}`)
    run('git', ['add', '--', ...changed], { cwd: BAKE_ROOT })
    const msg = `promote: ${pr.summary}\n\nCorrections: ${pr.correction_ids.join(', ')}\nRung: ${pr.rung}`
    const c = run('git', ['commit', '-q', '-m', msg], { cwd: BAKE_ROOT })
    if (c.code !== 0) throw new CliError(`commit failed: ${c.stderr}`)
    const sha = headSha(BAKE_ROOT) ?? ''
    markPromoted(p, pr.correction_ids, `${pr.target_path}@${sha.slice(0, 12)}`)
    writeJsonAtomic(path.join(p.dirs.proposals, `${pr.id}.json`), { id: pr.id, layer: 'personal', correction_ids: pr.correction_ids, target: pr.target_path, commit: sha, status: 'applied', at: new Date().toISOString() })
    out(`applied ${pr.id} as ${sha.slice(0, 12)}; corrections ${pr.correction_ids.join(', ')} promoted`)
    return 0
  }
  if (sub === 'propose-start') {
    const pr = findProposal(a, p)
    if (pr.layer !== 'project') throw new CliError('propose-start is for project-layer proposals')
    if (!p.mainWorktree) throw new CliError('project repository unknown')
    const wt = createWorktree(p.adapter, p.mainWorktree, `proposal-${pr.id}`, flag(a, 'branch') ?? `bake/proposal-${pr.id}`)
    writeJsonAtomic(path.join(p.dirs.proposals, `${pr.id}.json`), { id: pr.id, layer: 'project', correction_ids: pr.correction_ids, target: pr.target_path, branch: wt.branch, worktree: wt.path, status: 'editing', at: new Date().toISOString() })
    out(wt.path)
    return 0
  }
  if (sub === 'propose-finish') {
    const pr = findProposal(a, p)
    const rec = readJson<{ branch: string; worktree: string }>(path.join(p.dirs.proposals, `${pr.id}.json`))
    if (!rec) throw new CliError('run propose-start first')
    const wt = rec.worktree
    const changed = changedFiles(wt)
    if (!changed.length) throw new CliError('no change in the proposal worktree')
    const allowed = p.adapter.project_layer?.proposal_paths ?? []
    const outside = changed.filter((f) => !matchesAny(f, allowed))
    if (outside.length) throw new CliError(`changes outside project_layer.proposal_paths: ${outside.join(', ')}`)
    run('git', ['add', '--', ...changed], { cwd: wt })
    const subject = sanitize(flag(a, 'title') ?? `docs: ${pr.summary}`).text
    const body = sanitize(`${pr.summary}\n\n${pr.change}\n\nbake corrections: ${pr.correction_ids.join(', ')}`).text
    const c = run('git', ['commit', '-q', '-m', subject, '-m', body], { cwd: wt })
    if (c.code !== 0) throw new CliError(`commit failed: ${c.stderr}`)
    const remote = 'origin'
    if (!(p.adapter.git?.allowed_remotes ?? ['origin']).includes(remote)) throw new CliError('origin is not an allowed remote')
    // The push gate's secret scan covers proposals too; their paths are expected to be policy files (D19 (2)).
    const baseName = p.adapter.git?.base ?? defaultBranch(wt) ?? 'main'
    const baseRefName = git(wt, 'rev-parse', '--verify', '--quiet', `origin/${baseName}`) ? `origin/${baseName}` : baseName
    const secrets = scan(parseDiff(run('git', ['log', '-p', '--text', '--no-textconv', '--no-ext-diff', '--format=', '--no-color', `${baseRefName}..HEAD`], { cwd: wt }).stdout), []).filter((f) => f.category === 'secret')
    if (secrets.length) throw new CliError(`push gate: ${formatFindings(secrets)}; not pushing`)
    const push = run('git', ['push', '-u', remote, `${rec.branch}:${rec.branch}`], { cwd: wt, timeoutMs: 5 * 60_000 })
    if (push.code !== 0) throw new CliError(`push failed: ${push.stderr.trim()}`)
    const base = p.adapter.git?.base ?? defaultBranch(wt) ?? 'main'
    const prr = run('gh', ['pr', 'create', '--draft', '--base', base, '--head', rec.branch, '--title', subject, '--body', body], { cwd: wt, timeoutMs: 120_000 })
    if (prr.code !== 0) throw new CliError(`gh pr create --draft failed: ${prr.stderr.trim()}`)
    const url = prr.stdout.trim().split('\n').pop() ?? ''
    writeJsonAtomic(path.join(p.dirs.proposals, `${pr.id}.json`), { ...rec, id: pr.id, layer: 'project', correction_ids: pr.correction_ids, target: pr.target_path, pr_url: url, status: 'draft', at: new Date().toISOString() })
    markPromoted(p, pr.correction_ids, url)
    createItem(p.key, { kind: 'project-proposal', task_id: null, title: `draft PR for ${pr.summary}`, body: `${url}\nReady for review and merge are yours (D33).`, created_by: 'retro' })
    out(url)
    return 0
  }
  if (sub === 'candidates') {
    out(JSON.stringify(retroCandidates(p), null, 2))
    return 0
  }
  if (sub === 'triage') {
    const lines = retroTriage(p, a._.slice(1), has(a, 'noted') ? flag(a, 'noted') ?? '' : undefined, has(a, 'drop'))
    out(lines.map((l) => `${l.outcome} ${l.candidate_id}${l.correction_id ? ` -> ${l.correction_id}` : ''}`).join('\n'))
    return 0
  }
  if (sub === 'dismiss') {
    const id = a._[1]
    const c = loadCorrections(p.key).find((x) => x.id === id)
    if (!c) throw new CliError(`no correction ${id}`)
    updateCorrection(p.key, { ...c, status: 'dismissed' })
    out(`dismissed ${id}`)
    return 0
  }
  throw new CliError('bake retro prepare [--nominate id]... | validate --file <json> | apply --proposal id | propose-start --proposal id | propose-finish --proposal id | dismiss <correction-id> | candidates | triage <candidate-id>... --noted <correction-id> | --drop')
}

// ---------- failure collector (D8) ----------

interface CollectorState {
  last_sha?: string
  seen_runs: number[]
}

export function collectProject(p: Project): Correction[] {
  if (!p.mainWorktree) return []
  const repo = p.mainWorktree
  const state = readJson<CollectorState>(p.dirs.collector) ?? { seen_runs: [] }
  const base = p.adapter.git?.base ?? defaultBranch(repo) ?? 'main'
  const ref = git(repo, 'rev-parse', '--verify', '--quiet', `origin/${base}`) ? `origin/${base}` : base
  const range = state.last_sha ? `${state.last_sha}..${ref}` : `${ref}~200..${ref}`
  const log = git(repo, 'log', '--format=%H%x1f%s%x1f%b%x1e', range) ?? git(repo, 'log', '-200', '--format=%H%x1f%s%x1f%b%x1e', ref) ?? ''
  const made: Correction[] = []
  for (const rec of log.split('\x1e')) {
    const [sha, subject, body] = rec.trim().split('\x1f')
    if (!sha || !subject) continue
    const revert = /^Revert "(.+)"/.exec(subject)
    const regression = !revert && /regression|회귀/i.test(subject + ' ' + (body ?? '')) && /^(fix|hotfix)/i.test(subject)
    if (!revert && !regression) continue
    const reverted = /This reverts commit ([0-9a-f]{7,40})/.exec(body ?? '')?.[1]
    const w = writeCorrection({
      project: p.key,
      stage: 'review',
      target: revert ? `change "${revert[1]}"` : `change fixed by "${subject}"`,
      source: revert ? 'revert' : 'regression-fix',
      severity: 'major',
      refs: [sha, ...(reverted ? [reverted] : [])],
      produced: revert ? `Commit ${reverted ?? '?'} ("${revert[1]}") shipped and was reverted.` : `A regression shipped and needed the fix "${subject}".`,
      corrected_to: revert ? 'The change should not have passed verification and review as it was.' : 'Verification and review should have caught the regression before merge.',
      reason: (body ?? '').split('\n').find((l) => l.trim() && !l.startsWith('This reverts commit')) ?? 'collected from git log',
      slug: `${revert ? 'revert' : 'regression'}-${sha.slice(0, 8)}`,
    })
    if (w.file) made.push(w.correction)
  }
  const tip = git(repo, 'rev-parse', ref)
  // CI failures on bake task branches and the base branch.
  const gh = run('gh', ['run', 'list', '--status', 'failure', '--limit', '50', '--json', 'databaseId,headBranch,headSha,workflowName,url,createdAt'], { cwd: repo, timeoutMs: 60_000 })
  const seen = new Set(state.seen_runs)
  if (gh.code === 0) {
    let runs: { databaseId: number; headBranch: string; headSha: string; workflowName: string; url: string }[] = []
    try {
      runs = JSON.parse(gh.stdout)
    } catch {
      runs = []
    }
    for (const r of runs) {
      if (seen.has(r.databaseId)) continue
      seen.add(r.databaseId)
      if (!(r.headBranch.startsWith('bake/') || r.headBranch === base)) continue
      const w = writeCorrection({
        project: p.key,
        stage: 'verify',
        target: `CI workflow ${r.workflowName}`,
        source: 'ci',
        severity: r.headBranch === base ? 'blocker' : 'major',
        refs: [r.url, r.headSha],
        produced: `${r.workflowName} failed on ${r.headBranch} at ${r.headSha.slice(0, 8)} after local verification passed.`,
        corrected_to: `Local verification should run what ${r.workflowName} runs, so the failure shows before push.`,
        reason: 'collected from gh run list',
        slug: `ci-${r.databaseId}`,
      })
      if (w.file) made.push(w.correction)
    }
  }
  writeJsonAtomic(p.dirs.collector, { last_sha: tip ?? state.last_sha, seen_runs: [...seen].slice(-500) })
  return made
}

export function collect(a: Args): number {
  const p = projectFor(a)
  const made = collectProject(p)
  out(made.length ? made.map((c) => `${c.id}  ${c.source}  ${c.target}`).join('\n') : 'collect: nothing new')
  return 0
}

export { projectDirs }
