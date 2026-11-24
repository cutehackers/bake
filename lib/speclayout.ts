// Spec placement from adapter `layout` (spec 2026-11-12 D9, F7). Pure.
// Templates are slash-separated paths with placeholders {id}, {n}, {slug}, {topic}; each fills part of one
// segment. Without `layout` the placement is the folder layout under specs_dir or $BAKE_HOME/<project>/specs/.

import type { Adapter, SpecLayout } from './types.ts'

export const PLACEHOLDERS = ['id', 'n', 'slug', 'topic'] as const
export type Placeholder = (typeof PLACEHOLDERS)[number]

// The only file and folder names core knows: the default folder layout (I1).
const SPEC_FILE = 'spec.md'
const TASKS_DIR = 'tasks/'
const RESEARCH_DIR = 'research/'
const FOLDER_SPEC = `{id}/${SPEC_FILE}`
const FOLDER_TASKS = `${TASKS_DIR}{n}-{slug}.md`
const FOLDER_RESEARCH = `${RESEARCH_DIR}{topic}.md`

const PLACEHOLDER = /\{([A-Za-z]+)\}/g
const LAST_ONLY: Placeholder[] = ['n', 'slug', 'topic']
const REQUIRED: Record<'spec' | 'tasks' | 'research', Placeholder[]> = { spec: ['id'], tasks: ['id', 'n'], research: ['id', 'topic'] }

export interface ResolvedLayout {
  // Where the placement came from: adapter `layout`, `specs_dir`, or $BAKE_HOME (absolute templates).
  source: 'layout' | 'specs_dir' | 'home'
  spec: string
  tasks?: string
  research?: string
  named?: Record<string, string>
}

export interface LayoutError {
  path: string
  message: string
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Splits a template into literal and placeholder parts.
function parts(template: string): { lit: string; ph: string | null }[] {
  const out: { lit: string; ph: string | null }[] = []
  let last = 0
  for (const m of template.matchAll(PLACEHOLDER)) {
    out.push({ lit: template.slice(last, m.index), ph: m[1] })
    last = m.index + m[0].length
  }
  out.push({ lit: template.slice(last), ph: null })
  return out
}

// `^…$`, literals escaped, each placeholder `[^/]+` (D9). Used for artifact detection.
export function templateRegex(template: string): string {
  return '^' + parts(template).map((p) => escapeRegex(p.lit) + (p.ph ? '[^/]+' : '')).join('') + '$'
}

// The placeholder values a path fills, or null. {n} is digits; a repeated placeholder must repeat its value.
export function matchLayout(template: string, relPath: string): Record<string, string> | null {
  const names: string[] = []
  const src = parts(template)
    .map((p) => {
      if (!p.ph) return escapeRegex(p.lit)
      names.push(p.ph)
      return escapeRegex(p.lit) + (p.ph === 'n' ? '(\\d+)' : '([^/]+)')
    })
    .join('')
  const m = new RegExp('^' + src + '$').exec(relPath)
  if (!m) return null
  const values: Record<string, string> = {}
  for (let i = 0; i < names.length; i++) {
    const v = m[i + 1]
    if (names[i] in values && values[names[i]] !== v) return null
    values[names[i]] = v
  }
  return values
}

// Fills every placeholder, or null when a value is missing, empty, or holds a slash.
export function expandLayout(template: string, values: Partial<Record<string, string | number>>): string | null {
  let ok = true
  const out = template.replace(PLACEHOLDER, (_, name: string) => {
    const v = values[name]
    const s = v === undefined ? '' : String(v)
    if (!s || s.includes('/')) ok = false
    return s
  })
  return ok ? out : null
}

function folderDefaults(spec: string): { tasks?: string; research?: string } {
  if (!spec.endsWith(FOLDER_SPEC) || (spec.length > FOLDER_SPEC.length && !spec.endsWith('/' + FOLDER_SPEC))) return {}
  const dir = spec.slice(0, spec.length - SPEC_FILE.length)
  return { tasks: dir + FOLDER_TASKS, research: dir + FOLDER_RESEARCH }
}

// D9: `layout` when present (old fields ignored), else the folder layout under specs_dir, else under
// `homeSpecs` ($BAKE_HOME/<project>/specs, absolute).
export function effectiveLayout(adapter: Pick<Adapter, 'layout' | 'specs_dir'>, homeSpecs: string): ResolvedLayout {
  const l = adapter.layout
  if (l) {
    const d = folderDefaults(l.spec)
    const tasks = l.tasks ?? d.tasks
    const research = l.research ?? d.research
    return { source: 'layout', spec: l.spec, ...(tasks ? { tasks } : {}), ...(research ? { research } : {}), ...(l.named ? { named: l.named } : {}) }
  }
  const base = adapter.specs_dir ? adapter.specs_dir.replace(/\/+$/, '') : homeSpecs.replace(/\/+$/, '')
  const spec = `${base}/${FOLDER_SPEC}`
  return { source: adapter.specs_dir ? 'specs_dir' : 'home', spec, ...folderDefaults(spec) }
}

// Regexes stage.detect matches written paths against (main:D68). They recognize what a project skill writes, so a
// `layout` makes them only for an adapter with a project skill; /bake knows its spec from the task record. Without
// `layout`: `artifacts` as written.
export function artifactPatterns(adapter: Pick<Adapter, 'layout' | 'artifacts' | 'skill'>): { spec?: string; tasks?: string } {
  const l = adapter.layout
  if (!l) return adapter.artifacts ? { ...adapter.artifacts } : {}
  if (!adapter.skill || adapter.skill === 'bake') return {}
  const tasks = l.tasks ?? folderDefaults(l.spec).tasks
  return { spec: templateRegex(l.spec), ...(tasks ? { tasks: templateRegex(tasks) } : {}) }
}

function checkPath(value: unknown, at: string): LayoutError | null {
  if (typeof value !== 'string' || !value) return { path: at, message: 'must be a non-empty string' }
  if (value.startsWith('/') || value.startsWith('~') || /^[A-Za-z]:/.test(value)) return { path: at, message: 'must be relative to the repo root, not an absolute path' }
  if (value.split('/').includes('..')) return { path: at, message: 'must not contain a ".." segment' }
  return null
}

function checkTemplate(value: unknown, at: string, required: Placeholder[]): LayoutError | null {
  const base = checkPath(value, at)
  if (base) return base
  const t = value as string
  const segs = t.split('/')
  for (const [i, seg] of segs.entries()) {
    for (const m of seg.matchAll(PLACEHOLDER)) {
      const name = m[1]
      if (!(PLACEHOLDERS as readonly string[]).includes(name)) return { path: at, message: `unknown placeholder {${name}}; use {id}, {n}, {slug}, {topic}` }
      if (i < segs.length - 1 && (LAST_ONLY as string[]).includes(name)) return { path: at, message: `{${name}} must be in the last segment` }
    }
  }
  // The first segment is a fixed folder: otherwise the folders an unattended run may edit (layoutRoots) would be the
  // whole repository (review 2026-11-12). `.` and empty segments name no folder (D93).
  if (!hasFixedFolder(t)) return { path: at, message: segs[0].includes('{') ? 'must start with a fixed folder, not a placeholder' : 'must start with a fixed folder' }
  const missing = required.filter((r) => !t.includes(`{${r}}`))
  if (missing.length) return { path: at, message: `must contain ${missing.map((m) => `{${m}}`).join(' and ')}` }
  return null
}

// D93: after `.` and empty segments, the first segment is a name without a placeholder. `absolute` drops the same
// segments, so this is the folder layoutRoots starts from.
export function hasFixedFolder(p: string): boolean {
  const first = p.split('/').find((x) => x !== '.' && x !== '')
  return first !== undefined && !first.includes('{')
}

// F7: one error per bad field, with its path and reason.
export function validateLayout(value: unknown, at = 'layout'): LayoutError[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [{ path: at, message: 'must be an object' }]
  const l = value as Partial<SpecLayout>
  const errs: LayoutError[] = []
  for (const k of ['spec', 'tasks', 'research'] as const) {
    if (k !== 'spec' && l[k] === undefined) continue
    const e = checkTemplate(l[k], `${at}.${k}`, REQUIRED[k])
    if (e) errs.push(e)
  }
  if (l.named !== undefined) {
    if (!l.named || typeof l.named !== 'object' || Array.isArray(l.named)) errs.push({ path: `${at}.named`, message: 'must be an object of alias to path' })
    else
      for (const [k, v] of Object.entries(l.named)) {
        const e = checkPath(v, `${at}.named.${k}`)
        if (e) errs.push(e)
      }
  }
  return errs
}

// F10: the old location fields `layout` makes bake ignore, in a fixed order. `bake adapter validate` and
// `bake doctor` print them as a warning.
export function ignoredLocationFields(a: Pick<Adapter, 'layout' | 'specs_dir' | 'artifacts'> | null | undefined): string[] {
  if (!a?.layout) return []
  return [
    ...(a.specs_dir !== undefined ? ['specs_dir'] : []),
    ...(a.artifacts?.spec !== undefined ? ['artifacts.spec'] : []),
    ...(a.artifacts?.tasks !== undefined ? ['artifacts.tasks'] : []),
  ]
}

/**
 * spec 2026-11-12 D13: the lossless move of an adapter's spec location from `specs_dir` to `layout.spec`, or null
 * when there is nothing to move or the move would lose something: an existing `layout` (it already wins, D9),
 * `artifacts` regexes (a layout would silence them), a project skill (its files are not under specs_dir), or a
 * `specs_dir` that is absolute or leaves the repository.
 */
export function migrateLocation(a: Adapter): { next: Adapter; changes: string[] } | null {
  if (typeof a.specs_dir !== 'string' || a.layout !== undefined || a.artifacts !== undefined) return null
  // A project skill writes its own files elsewhere (main:D65): its layout is the person's or infer's to state.
  if (a.skill && a.skill !== 'bake') return null
  // Only spellings of the same folder are normalized; a backslash is a file name character on macOS, not a separator.
  const dir = a.specs_dir.replace(/^(\.\/)+/, '').replace(/\/+$/, '')
  if (!dir || dir.includes('\\') || dir.startsWith('/') || /^[A-Za-z]:/.test(dir) || dir.split('/').includes('..')) return null
  const spec = `${dir}/{id}/spec.md`
  if (validateLayout({ spec }).length) return null
  const { specs_dir: _gone, ...rest } = a
  return { next: { ...rest, layout: { spec } }, changes: [`specs_dir: ${a.specs_dir} -> layout.spec: ${spec}`] }
}

/** Where one spec's files are, as absolute paths (spec 2026-11-12, review): every reader goes through this. */
export interface SpecLocation { spec: string; tasks: string | null; research: string | null }
export interface LayoutBase { repo: string | null; homeSpecs: string }

/**
 * spec 2026-11-24-pane-workflow-docs D3, I3: the repository root spec paths are computed from. Callers pass, in
 * this order, the task record's `repo` (`view.repo`), the session cwd's toplevel, and the main checkout, leaving
 * out paths that do not exist; the first value wins.
 */
export function pickRepo(candidates: (string | null | undefined)[]): string | null {
  for (const c of candidates) if (c) return c
  return null
}

function absolute(t: string, base: LayoutBase): string | null {
  const clean = t.split('/').filter((x, i) => x !== '.' && (x !== '' || i === 0)).join('/')
  if (clean.startsWith('/')) return clean
  return base.repo ? `${base.repo.replace(/\/+$/, '')}/${clean}` : null
}

// The folder of a template's last segment, with {id} filled: the task or research folder of one spec.
function folderOf(t: string, id: string): string {
  const dir = t.split('/').slice(0, -1).join('/')
  return dir.split('{id}').join(id)
}

export function specLocation(adapter: Pick<Adapter, 'layout' | 'specs_dir'>, specId: string, base: LayoutBase): SpecLocation | null {
  const l = effectiveLayout(adapter, base.homeSpecs)
  const spec = absolute(l.spec.split('{id}').join(specId), base)
  if (!spec) return null
  const tasks = l.tasks ? absolute(folderOf(l.tasks, specId), base) : null
  const research = l.research ? absolute(folderOf(l.research, specId), base) : null
  return { spec, tasks, research }
}

// The fixed folders above every template (the part before the first segment with a placeholder): where spec,
// task and research files may be written. Repeated or nested folders are listed once.
export function layoutRoots(adapter: Pick<Adapter, 'layout' | 'specs_dir'>, base: LayoutBase): string[] {
  const l = effectiveLayout(adapter, base.homeSpecs)
  const found: string[] = []
  for (const t of [l.spec, l.tasks, l.research]) {
    if (!t) continue
    const segs = t.split('/')
    const k = segs.findIndex((x) => x.includes('{'))
    const root = absolute(segs.slice(0, k < 0 ? segs.length - 1 : k).join('/'), base)
    if (root) found.push(root)
  }
  // Widest first, so a folder inside another is dropped whatever the template order.
  const out: string[] = []
  for (const root of found.sort((a, b) => a.length - b.length)) if (!out.some((o) => root === o || root.startsWith(o + '/'))) out.push(root)
  return out
}

// The folder layout bake makes: `<root>/{id}/spec.md` (spec folders with tasks/ and research/ inside).
export function isFolderLayout(l: Pick<ResolvedLayout, 'spec'>): boolean {
  return /(^|\/)\{id\}\/spec\.md$/.test(l.spec)
}
