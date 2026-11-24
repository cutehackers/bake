// spec 2026-11-24-arch-restructure D13: `bake adapter`, adapter inference and approval (§4.7 intake, D44, D92;
// spec 2026-11-12 D12; spec 2026-11-24 D9).

import fs from 'node:fs'
import path from 'node:path'
import { adaptersDir, rememberProject } from '../project.ts'
import type { Project } from '../project.ts'
import { ensureDir, readJson } from '../fsx.ts'
import { defaultBranch, run } from '../git.ts'
import { validateAdapter, normalizeRemote, BAKE_GRAPH, withSkill } from '../../adapter.ts'
import type { Adapter, SpecLayout } from '../../types.ts'
import { effectiveLayout, ignoredLocationFields, matchLayout, validateLayout } from '../../speclayout.ts'
import { DEFAULT_ALLOWED_TOOLS } from '../../headless.ts'
import { CliError, flag, has, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import { installAgent } from './launchd.ts'
import { projectSkillFile } from './diag.ts'
import { projectFor } from '../projectfor.ts'
import { usageError, type Command } from './types.ts'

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
  throw usageError(adapterCommand)
}

export const adapterCommand: Command = {
  name: 'adapter',
  usage: [
    'bake adapter infer|show|validate',
    'bake adapter approve [--verify | --verify-command c] [--specs user|project] [--specs-dir d]',
    '                    [--named alias=path]... [--skill name] [--unattended]',
    'bake adapter approve --layout  add the inferred layout to an adapter that has none, other fields unchanged',
  ].join('\n'),
  booleans: ['force', 'verify', 'unattended', 'layout'],
  run: adapterCmd,
}

export const commands: Command[] = [adapterCommand]
