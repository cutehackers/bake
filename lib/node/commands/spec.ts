// spec 2026-11-24-arch-restructure D13: `bake spec`, the spec folders, status lines and spec block reads
// (D44, D45, D46; spec 2026-11-12 D4–D9).

import fs from 'node:fs'
import path from 'node:path'
import { resolveProject } from '../project.ts'
import type { Project } from '../project.ts'
import { appendJsonl, writeTextAtomic } from '../fsx.ts'
import { layoutOf, readSpecs, rejectedAdapters, specFiles, specIdPath, specPaths, specRepo, specRoot, specTemplate, taskFileTemplate } from '../specs.ts'
import type { LoadedSpecs } from '../specs.ts'
import { checkSpec, closure, dependents, formatIssue, parseRef, renderFragment,renderImpact, renderIndex, replaceIndex, setEvidence } from '../../specblocks.ts'
import type { ParsedSpec, TaskFile as ParsedTask } from '../../specblocks.ts'
import { isFolderLayout } from '../../speclayout.ts'
import { htmlToText, isHtmlSpec } from '../../spechtml.ts'
import { renderSpecExport } from '../../specexport.ts'
import { BAKE_ROOT } from '../home.ts'
import { SPEC_STATUSES, isSpecId, isSpecStatus, specSlug, specStatus } from '../../spec.ts'
import type { SpecStatusLine } from '../../spec.ts'
import { CliError, flag, has, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import { branchOf, existingTask, requireOpenTask } from './task.ts'
import { isOpen } from '../../record/fold.ts'
import type { TaskView } from '../../record/fold.ts'
import { specLine } from '../../record/lines.ts'
import { readReview } from '../reviews.ts'
import { currentBranch, headSha, run } from '../git.ts'
import { appendEvent, readRequest, taskIds } from '../tasks.ts'
import { usageError, type Command } from './types.ts'
import { amendText, fieldOf, nextMNumber, readAmendBlocks, type NumberedBlock } from './spec-amend.ts'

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
  if (taskId) await requireOpenTask(p.key, taskId, 'bake spec new')
  // spec 2026-11-24-arch-restructure D5 (repoFor): a new spec has no recorded repo, so the calling toplevel, else
  // the main checkout. That root goes into the `spec` line.
  const repo = specRepo(p)
  p = { ...p, repoRoot: repo }
  const base = `${new Date().toISOString().slice(0, 10)}-${slug}`
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`
    const sp = specPaths(p, id)
    const idPath = specIdPath(p, id)
    if ([...sp.specCandidates, sp.tasksDir, sp.researchDir, idPath].some((x) => x !== undefined && fs.existsSync(x))) continue
    const dir = path.dirname(sp.spec)
    // A flat layout's id path is the spec file itself (one of its candidates, main:D119).
    if (!sp.specCandidates.includes(idPath)) {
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
  // Loose .md (or .html, main:D119) files beside spec folders are specs from before D44; in a flat layout the files are the specs.
  if (isFolderLayout(layoutOf(p))) {
    let names: fs.Dirent[] = []
    try {
      names = fs.readdirSync(specRoot(p), { withFileTypes: true })
    } catch {
      // no specs yet
    }
    for (const e of names) if (e.isFile() && /\.(md|html)$/.test(e.name)) rows.push([e.name, '-'])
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
  if (sub === 'text') {
    // main:D119 (5): an HTML spec as Markdown-form text; a Markdown spec as written.
    const raw = fs.readFileSync(file, 'utf8')
    out((isHtmlSpec(raw) ? htmlToText(raw) : raw).replace(/\n$/, ''))
    return 0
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

const INTENT_ACTIONS = ['check', 'import'] as const
type IntentAction = (typeof INTENT_ACTIONS)[number]
const VG_TIMEOUT_MS = 30_000
const OUTSIDE_REPO = 'spec outside the repository: Intent layer skipped'

function insideRepo(p: Project, spec: ParsedSpec): string | null {
  const repo = specRepo(p)
  return repo && !path.isAbsolute(spec.file) ? repo : null
}

function intentToVg(p: Project, spec: ParsedSpec, action: IntentAction): void {
  const repo = insideRepo(p, spec)
  if (!repo) {
    out(OUTSIDE_REPO)
    return
  }
  const r = run('vg', ['intent', action, '-'], { cwd: repo, input: renderSpecExport(spec), timeoutMs: VG_TIMEOUT_MS })
  if (r.code === 127) return out('vg not found: Intent layer skipped')
  if (r.code === 124) return out('vg timed out: Intent layer skipped')
  if (r.code !== 0) {
    const first = (r.stderr.trim() || r.stdout.trim()).split('\n')[0].trim() || `vg exited ${r.code}`
    return out(`${first} (Intent layer skipped)`)
  }
  const shown = (r.stdout + r.stderr).replace(/\n+$/, '')
  if (shown) out(shown)
}

async function specExport(p: Project, a: Args): Promise<number> {
  const id = a._[1]
  if (!id) throw new CliError('bake spec export <spec-id>')
  const found = await findSpec(p, id)
  if (!found) return specNotFound(p, id)
  if (!insideRepo(p, found.spec)) {
    out(`${id}: spec outside the repository: export needs a path from the repository root (${found.file})`)
    return 1
  }
  process.stdout.write(renderSpecExport(found.spec))
  return 0
}

async function specIntent(p: Project, a: Args): Promise<number> {
  const [id, action] = [a._[1], a._[2]]
  if (!id || !INTENT_ACTIONS.includes(action as IntentAction)) throw new CliError('bake spec intent <spec-id> check|import')
  const found = await findSpec(p, id)
  if (!found) return specNotFound(p, id)
  intentToVg(p, found.spec, action as IntentAction)
  return 0
}

const AMEND = 'bake spec amend'
const refuse = (reason: string): CliError => new CliError(`${AMEND}: ${reason}`)

function readStdin(): string {
  if (process.stdin.isTTY) return ''
  try {
    return fs.readFileSync(0, 'utf8')
  } catch {
    return ''
  }
}

type SpecRef = { id: string; repo: string | null }
type AmendTarget = { task: string; spec: SpecRef; picked: string | null }

function specStatusOf(p: Project, specId: string): string {
  try {
    return specStatus(fs.readFileSync(path.join(p.dirs.specs, specId, 'status.jsonl'), 'utf8'))
  } catch {
    return specStatus('')
  }
}

function approvedSpecOf(p: Project, task: TaskView): SpecRef | string {
  const lines = task.specs ?? (task.specId ? [{ id: task.specId, repo: task.repo ?? null }] : [])
  if (!lines.length) return `task ${task.id} has no spec line (bake spec new --task ${task.id})`
  const current = lines.toReversed().find((l) => specStatusOf(p, l.id) !== 'abandoned')
  if (!current) return `task ${task.id} has no spec that is not abandoned`
  const status = specStatusOf(p, current.id)
  if (status !== 'approved') return `spec ${current.id} is ${status}, not approved`
  return current
}

async function namedTarget(p: Project, taskId: string): Promise<AmendTarget> {
  const spec = approvedSpecOf(p, await requireOpenTask(p.key, taskId, AMEND))
  if (typeof spec === 'string') throw refuse(spec)
  return { task: taskId, spec, picked: null }
}

async function openTaskOrNull(p: Project, id: string): Promise<TaskView | null> {
  try {
    const v = await existingTask(p.key, id, AMEND)
    return isOpen(v) ? v : null
  } catch {
    return null
  }
}

async function pickedTarget(p: Project): Promise<AmendTarget> {
  const candidates: { task: string; spec: SpecRef }[] = []
  for (const id of taskIds(p.key)) {
    const v = await openTaskOrNull(p, id)
    const spec = v && approvedSpecOf(p, v)
    if (spec && typeof spec !== 'string') candidates.push({ task: id, spec })
  }
  if (!candidates.length) throw refuse('no task: pass --task <task-id> or run with BAKE_TASK_ID (no open task has an approved spec)')
  const branch = currentBranch(p.cwd)
  const onBranch: typeof candidates = []
  if (branch) for (const c of candidates) if ((await branchOf(p, c.task, readRequest(p.key, c.task))) === branch) onBranch.push(c)
  if (onBranch.length === 1) return { ...onBranch[0], picked: `current branch ${branch}` }
  if (candidates.length === 1) return { ...candidates[0], picked: 'the only open task with an approved spec' }
  const named = (onBranch.length ? onBranch : candidates).map((c) => c.task).join(', ')
  throw refuse(`${candidates.length} open tasks have an approved spec; pass --task <id>: ${named}`)
}

async function specAmend(p: Project, a: Args): Promise<number> {
  if (has(a, 'task') && !flag(a, 'task')) throw new CliError(`${AMEND} [--task <task-id>]`)
  const named = flag(a, 'task') || process.env.BAKE_TASK_ID || ''
  const target = named ? await namedTarget(p, named) : await pickedTarget(p)
  const taskId = target.task
  const current = target.spec
  const id = current.id
  p = { ...p, repoRoot: specRepo(p, current.repo) }
  const found = await findSpec(p, id)
  if (!found) throw refuse(`spec ${id} not found at ${specTemplate(p)}`)
  if (found.spec.format === 'sections') throw refuse(`spec ${id} is in format: sections; M blocks need the block format`)
  const blocks = readAmendBlocks(readStdin(), found.spec.blocks.filter((b) => b.file === found.spec.file))
  if (typeof blocks === 'string') throw refuse(blocks)
  const first = nextMNumber(found.spec.blocks, found.spec.file)
  const numbered: NumberedBlock[] = blocks.map((b, i) => ({ ...b, id: `M${first + i}` }))
  const original = fs.readFileSync(found.file, 'utf8')
  const amended = amendText(original, numbered, isHtmlSpec(original))
  if (amended === null) throw refuse(`no Design section (§4) in ${found.spec.file}`)
  const added = new Set(numbered.map((b) => b.id))
  let checked: { spec: ParsedSpec; refused: string[] }
  try {
    writeTextAtomic(found.file, amended)
    const reread = await findSpec(p, id)
    const indexed = reread && replaceIndex(amended, renderIndex(reread.spec, reread.tasks))
    if (indexed && indexed !== amended) writeTextAtomic(found.file, indexed)
    const now = await findSpec(p, id)
    if (!now) throw refuse(`spec ${id} could not be read again after the blocks were written`)
    const r = checkSpec(now.spec, { others: now.loaded.specs, tasks: now.tasks, exists: (rel) => fs.existsSync(path.resolve(now.loaded.base, rel)) })
    checked = { spec: now.spec, refused: r.errors.filter((e) => added.has(e.id)).map(formatIssue) }
  } catch (e) {
    writeTextAtomic(found.file, original)
    throw e
  }
  if (checked.refused.length) {
    writeTextAtomic(found.file, original)
    out(checked.refused.join('\n'))
    return 1
  }
  if (target.picked) out(`task ${taskId} (${target.picked})`)
  for (const b of numbered) {
    appendJsonl(path.join(p.dirs.specs, id, 'amendments.jsonl'), {
      at: new Date().toISOString(), task: taskId, block: b.id, from: fieldOf(b, 'from'), rel: fieldOf(b, 'rel'), to: fieldOf(b, 'to'), by: fieldOf(b, 'by'),
    })
    out(`${found.spec.file}: ${b.id} added (${fieldOf(b, 'from')} ${fieldOf(b, 'rel')} ${fieldOf(b, 'to')})`)
  }
  intentToVg(p, checked.spec, 'import')
  return 0
}

async function importApproved(p: Project, id: string): Promise<void> {
  const found = await findSpec(p, id)
  if (!found) return out(`${id}: spec file not readable: Intent layer skipped`)
  intentToVg(p, found.spec, 'import')
}

// main:D119 (2): the plugin's spec template with its stylesheet put in as one <style>.
const KIT_DIR = path.join(BAKE_ROOT, 'skills', 'bake', 'kit')
function skeletonText(id: string): string {
  const tpl = fs.readFileSync(path.join(KIT_DIR, 'spec.html'), 'utf8')
  const css = fs.readFileSync(path.join(KIT_DIR, 'spec.css'), 'utf8').trim()
  return tpl.split('{{style}}').join(css).split('{{id}}').join(id)
}

// `bake spec skeleton <spec-id>` (main:D119 (2)): writes the HTML skeleton where the layout puts the spec, making
// its folder when missing. A spec file already there (.html or .md) is left as it is.
function specSkeleton(p: Project, a: Args): number {
  const id = a._[1] ?? ''
  if (!isSpecId(id)) throw new CliError('bake spec skeleton <spec-id>  (YYYY-MM-DD-<slug>)')
  const sp = specPaths({ ...p, repoRoot: specRepo(p) }, id)
  const html = sp.spec
  const there = sp.specCandidates.find((f) => fs.existsSync(f))
  if (there) {
    out(`${there}: exists`)
    return 0
  }
  fs.mkdirSync(path.dirname(html), { recursive: true })
  writeTextAtomic(html, skeletonText(id))
  out(`${html}: skeleton written`)
  return 0
}

// `bake spec mark <spec-id> <status> [--branch b] [--pr url]`: the only writer of status.jsonl (D44).
export async function spec(a: Args): Promise<number> {
  const sub = a._[0]
  const p = resolveProject(process.cwd())
  if (sub === 'new') return specNew(p, a)
  if (sub === 'skeleton') return specSkeleton(p, a)
  if (sub === 'mark') {
    const [id, status] = [a._[1] ?? '', a._[2] ?? '']
    if (!isSpecStatus(status)) throw new CliError(`bake spec mark <spec-id> <${SPEC_STATUSES.join('|')}> [--branch b] [--pr url]`)
    if (!specFiles(p, id).length) throw new CliError(`bake spec mark: no spec ${id} at ${specTemplate(p)}`)
    const branch = flag(a, 'branch')
    const pr = flag(a, 'pr')
    const line: SpecStatusLine = { at: new Date().toISOString(), status, ...(branch ? { branch } : {}), ...(pr ? { pr } : {}) }
    appendJsonl(path.join(p.dirs.specs, id, 'status.jsonl'), line)
    out(`${id}: ${status}`)
    if (status === 'approved') await importApproved(p, id)
    return 0
  }
  if (sub === 'export') return specExport(p, a)
  if (sub === 'intent') return specIntent(p, a)
  if (sub === 'amend') return specAmend(p, a)
  if (sub === 'list' || sub === undefined) return specList(p)
  if (sub === 'show' || sub === 'check' || sub === 'impact' || sub === 'index' || sub === 'evidence' || sub === 'text') return specRead(p, sub, a)
  throw usageError(specCommand)
}

export const specCommand: Command = {
  name: 'spec',
  usage: [
    'bake spec new <slug> [--task id] | skeleton <spec-id> | mark <spec-id> <status> [--branch b] [--pr url] | list',
    'bake spec show <spec> <ref>... | text <spec> | check <spec> | impact [<spec>] <ref>... | index <spec>',
    'bake spec evidence <spec> [<A-id> <text>]   evidence lines from HEAD\'s review record (or one by hand)',
    'bake spec export <spec-id>   the spec blocks as SpecExport JSON',
    'bake spec intent <spec-id> check|import   pass that JSON to vg intent check|import - (mark approved runs import)',
    'bake spec amend [--task id]   M blocks (SpecBlock JSON array on stdin) into the task\'s approved spec, then vg intent import -; no --task/BAKE_TASK_ID: the open task with an approved spec (current branch first)',
  ].join('\n'),
  booleans: [],
  run: spec,
}

export const commands: Command[] = [specCommand]
