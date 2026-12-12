// Finds spec, task and research files on disk from the effective layout (spec 2026-11-12 D9).
// The one place besides lib/speclayout.ts that computes placement; `bake spec` and `bake task files` use it.

import fs from 'node:fs'
import path from 'node:path'
import { effectiveLayout, matchLayout, specFileCandidates, templateRegex } from '../speclayout.ts'
import type { ResolvedLayout } from '../speclayout.ts'
import { isSpecId } from '../spec.ts'
import { parseSpec, parseTask } from '../specblocks.ts'
import type { ParsedSpec, TaskFile as ParsedTask } from '../specblocks.ts'
import { validateAdapter } from '../adapter.ts'
import type { Adapter } from '../types.ts'
import { listFiles, readJson } from './fsx.ts'
import { adaptersDir } from './project.ts'
import { readOnce } from '../io.ts'
import { nodeReader } from './reader.ts'
import { repoFor } from '../context.ts'
import { statOrNull } from './probe.ts'

// The parts of a resolved project placement needs.
export interface SpecProject {
  adapter: Adapter
  repoRoot: string | null
  // The main checkout, the last repo root candidate (spec 2026-11-24-arch-restructure D5).
  mainWorktree?: string | null
  cwd: string
  dirs: { specs: string }
}

export interface TaskFile {
  n: number
  slug: string
  path: string
}

export interface SpecEntry {
  id: string
  // Absolute path of the spec file; with the folder layout it may not exist yet.
  spec: string
  tasks: TaskFile[]
  research: string[]
}

export interface SpecPaths {
  // Where a new spec goes: the `.html` candidate (main:D119).
  spec: string
  // Every file name the spec may have, `.html` first.
  specCandidates: string[]
  tasksDir?: string
  researchDir?: string
}

const HAS_PLACEHOLDER = /\{[A-Za-z]+\}/

export function layoutOf(p: SpecProject): ResolvedLayout {
  return effectiveLayout(p.adapter, p.dirs.specs)
}

// spec 2026-11-24-arch-restructure D5, F9: the repo root spec paths resolve against, by repoFor: `recorded` (a task
// record's repo) when it can be stat'ed, else the calling toplevel, else the main checkout.
export function specRepo(p: Pick<SpecProject, 'repoRoot' | 'mainWorktree'>, recorded?: string | null): string | null {
  return repoFor({ cwdTop: p.repoRoot, mainRepo: p.mainWorktree ?? null }, recorded, recorded ? statOrNull(recorded) : null)
}

// Relative templates are repo-root based (the calling worktree); $BAKE_HOME templates are absolute.
function absolute(p: SpecProject, template: string): string {
  return path.resolve(specRepo(p) ?? p.cwd, template)
}

function fillId(template: string, id: string): string {
  return template.split('{id}').join(id)
}

// Existing paths matching an absolute template, sorted. The last segment must be a directory when `dir`.
function glob(template: string, dir: boolean): string[] {
  const segs = template.split(path.sep)
  const first = segs.findIndex((s) => HAS_PLACEHOLDER.test(s))
  const kindOk = (st: fs.Stats | fs.Dirent) => (dir ? st.isDirectory() : st.isFile())
  if (first < 0) {
    try {
      return kindOk(fs.statSync(template)) ? [template] : []
    } catch {
      return []
    }
  }
  const walk = (at: string, rest: string[]): string[] => {
    if (!rest.length) {
      try {
        return kindOk(fs.statSync(at)) ? [at] : []
      } catch {
        return []
      }
    }
    const [seg, ...tail] = rest
    if (!HAS_PLACEHOLDER.test(seg)) return walk(path.join(at, seg), tail)
    const re = new RegExp(templateRegex(seg))
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(at, { withFileTypes: true })
    } catch {
      return []
    }
    return entries
      .filter((e) => re.test(e.name) && (tail.length ? e.isDirectory() : kindOk(e)))
      .map((e) => e.name)
      .sort()
      .flatMap((name) => walk(path.join(at, name), tail))
  }
  return walk(segs.slice(0, first).join(path.sep) || path.sep, segs.slice(first))
}

// main:D119 (1): the spec file on disk among the candidates of a template path (`.html` first), or undefined.
export function presentSpecFile(templatePath: string): string | undefined {
  return specFileCandidates(templatePath).find((f) => fs.existsSync(f))
}

// The spec file on disk, else the `.html` candidate, where a new spec goes.
export function existingSpecFile(templatePath: string): string {
  return presentSpecFile(templatePath) ?? specFileCandidates(templatePath)[0]
}

// Where a spec's files go, whether or not they exist (for `bake spec new` and `bake task files`). A new spec is
// HTML (main:D119).
export function specPaths(p: SpecProject, id: string): SpecPaths {
  const l = layoutOf(p)
  const specCandidates = specFileCandidates(absolute(p, fillId(l.spec, id)))
  const out: SpecPaths = { spec: specCandidates[0], specCandidates }
  if (l.tasks) out.tasksDir = path.dirname(absolute(p, fillId(l.tasks, id)))
  if (l.research) out.researchDir = path.dirname(absolute(p, fillId(l.research, id)))
  return out
}

function taskFiles(p: SpecProject, template: string, id: string): TaskFile[] {
  const t = absolute(p, fillId(template, id))
  const out: TaskFile[] = []
  for (const file of glob(t, false)) {
    const v = matchLayout(t, file)
    if (v) out.push({ n: Number(v.n), slug: v.slug ?? '', path: file })
  }
  return out.sort((a, b) => a.n - b.n || a.path.localeCompare(b.path))
}

function researchFiles(p: SpecProject, template: string, id: string): string[] {
  const t = absolute(p, fillId(template, id))
  return glob(t, false).filter((f) => matchLayout(t, f))
}

// Specs the layout finds, or the one with `id`. A spec is found by the path up to its {id} segment: a folder
// with the folder layout, the file itself with a flat one. Without adapter `layout` only spec ids count.
export function specFiles(p: SpecProject, id?: string): SpecEntry[] {
  if (id !== undefined && (!id || id.includes('/') || id === '..')) return []
  const l = layoutOf(p)
  const spec = absolute(p, l.spec)
  const segs = spec.split(path.sep)
  const at = segs.findIndex((s) => s.includes('{id}'))
  const prefix = segs.slice(0, at + 1).join(path.sep)
  const isLast = at === segs.length - 1
  const ids: string[] = []
  // A flat layout's spec is the file itself: both its `.html` and `.md` name count (main:D119).
  for (const pre of isLast ? specFileCandidates(prefix) : [prefix]) {
    for (const found of glob(id === undefined ? pre : fillId(pre, id), !isLast)) {
      const v = matchLayout(pre, found)
      if (!v?.id || (id !== undefined && v.id !== id)) continue
      // One rule for every layout (review 2026-11-12): a spec id is YYYY-MM-DD-<slug>, so a moved adapter finds the same specs.
      if (!isSpecId(v.id)) continue
      if (!ids.includes(v.id)) ids.push(v.id)
    }
  }
  return ids.sort().map((sid) => ({
    id: sid,
    spec: existingSpecFile(absolute(p, fillId(l.spec, sid))),
    tasks: l.tasks ? taskFiles(p, l.tasks, sid) : [],
    research: l.research ? researchFiles(p, l.research, sid) : [],
  }))
}

// The {id} segment of the spec template: its index in the absolute template's segments.
function idSegment(p: SpecProject): { segs: string[]; at: number } {
  const segs = absolute(p, layoutOf(p).spec).split(path.sep)
  return { segs, at: segs.findIndex((s) => s.includes('{id}')) }
}

// The absolute spec template the layout searches (F1 prints it).
export function specTemplate(p: SpecProject): string {
  return absolute(p, layoutOf(p).spec)
}

// The folder that holds every spec: the path before the spec template's {id} segment (`bake paths` `specs`).
export function specRoot(p: SpecProject): string {
  const { segs, at } = idSegment(p)
  return segs.slice(0, at).join(path.sep) || path.sep
}

// The path that makes an id taken: the spec folder with a folder layout, the spec file with a flat one.
export function specIdPath(p: SpecProject, id: string): string {
  const { segs, at } = idSegment(p)
  return fillId(segs.slice(0, at + 1).join(path.sep), id)
}

// The task file name template (the last segment of the effective `layout.tasks`), or undefined.
export function taskFileTemplate(p: SpecProject): string | undefined {
  return layoutOf(p).tasks?.split('/').pop()
}

export interface RejectedAdapter {
  file: string
  errors: string[]
}

// Adapter files loadAdapters skips: unreadable JSON or validation errors (F1, F7).
export function rejectedAdapters(dir = adaptersDir()): RejectedAdapter[] {
  const out: RejectedAdapter[] = []
  for (const file of listFiles(dir)) {
    const a = readJson<unknown>(file)
    if (a === null) {
      out.push({ file, errors: ['not valid JSON'] })
      continue
    }
    const errs = validateAdapter(a)
    if (errs.length) out.push({ file, errors: errs.map((e) => `${e.path}: ${e.message}`) })
  }
  return out
}

export interface LoadedSpecs {
  // Base for shown paths and task `checks` paths: the repo root, else the working directory.
  base: string
  entries: SpecEntry[]
  // Every spec the layout finds with its spec file, then the `layout.named` documents under their alias.
  specs: ParsedSpec[]
  // Task files per spec id; null when the layout has no task template.
  tasks: Record<string, ParsedTask[]> | null
}

// spec 2026-11-24-arch-restructure I8: spec, task and research files are read through the node Reader.
function readText(file: string): Promise<string | null> {
  return readOnce(nodeReader, file, (t) => t)
}

// Reads and parses every spec the layout finds. Paths in the parsed specs are relative to `base` when inside it.
export async function readSpecs(p: SpecProject): Promise<LoadedSpecs> {
  const l = layoutOf(p)
  const base = specRepo(p) ?? p.cwd
  const shown = (abs: string) => {
    const r = path.relative(base, abs)
    return r && !r.startsWith('..') && !path.isAbsolute(r) ? r : abs
  }
  const entries = specFiles(p)
  const specs: ParsedSpec[] = []
  const tasks: Record<string, ParsedTask[]> | null = l.tasks ? {} : null
  for (const e of entries) {
    const text = await readText(e.spec)
    if (text === null) continue
    const research: { path: string; text: string }[] = []
    for (const f of e.research) {
      const t = await readText(f)
      if (t !== null) research.push({ path: shown(f), text: t })
    }
    specs.push(parseSpec(e.id, { path: shown(e.spec), text }, research))
    if (tasks) {
      const parsed: ParsedTask[] = []
      for (const t of e.tasks) {
        const tt = await readText(t.path)
        if (tt !== null) parsed.push(parseTask(shown(t.path), tt))
      }
      tasks[e.id] = parsed
    }
  }
  for (const [alias, rel] of Object.entries(l.named ?? {})) {
    if (specs.some((s) => s.id === alias)) continue
    const file = absolute(p, rel)
    const text = await readText(file)
    if (text !== null) specs.push(parseSpec(alias, { path: shown(file), text }))
  }
  return { base, entries, specs, tasks }
}

export interface FoundSpec {
  loaded: LoadedSpecs
  spec: ParsedSpec
  file: string
  tasks: ParsedTask[] | undefined
}

export async function findSpec(p: SpecProject, id: string): Promise<FoundSpec | null> {
  const loaded = await readSpecs(p)
  const spec = loaded.specs.find((s) => s.id === id)
  if (!spec) return null
  const file = loaded.entries.find((e) => e.id === id)?.spec ?? path.resolve(loaded.base, spec.file)
  const tasks = loaded.tasks && id in loaded.tasks ? loaded.tasks[id] : undefined
  return { loaded, spec, file, tasks }
}
