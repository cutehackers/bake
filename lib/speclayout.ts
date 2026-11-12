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

// Regexes stage.detect matches written paths against (main:D68): from `layout` when present, else
// `artifacts` as written.
export function artifactPatterns(adapter: Pick<Adapter, 'layout' | 'artifacts'>): { spec?: string; tasks?: string } {
  const l = adapter.layout
  if (!l) return adapter.artifacts ? { ...adapter.artifacts } : {}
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
  const missing = required.filter((r) => !t.includes(`{${r}}`))
  if (missing.length) return { path: at, message: `must contain ${missing.map((m) => `{${m}}`).join(' and ')}` }
  return null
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
 * `artifacts` regexes (a layout would silence them), or a `specs_dir` that is absolute or leaves the repository.
 */
export function migrateLocation(a: Adapter): { next: Adapter; changes: string[] } | null {
  if (typeof a.specs_dir !== 'string' || a.layout !== undefined || a.artifacts !== undefined) return null
  const dir = a.specs_dir.replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/\/+$/, '')
  if (!dir || dir.startsWith('/') || /^[A-Za-z]:/.test(dir) || dir.split('/').includes('..')) return null
  const spec = `${dir}/{id}/spec.md`
  if (validateLayout({ spec }).length) return null
  const { specs_dir: _gone, ...rest } = a
  return { next: { ...rest, layout: { spec } }, changes: [`specs_dir: ${a.specs_dir} -> layout.spec: ${spec}`] }
}
