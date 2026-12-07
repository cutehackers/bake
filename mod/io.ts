// spec 2026-11-24-arch-restructure D2, D11, I8: every `$.fs` and `$.process` call of mod is here. The mod Reader over
// `$.fs` and the floor's cache; the mtime rule itself is lib/io.ts MtimeCache, this file only adapts `$.fs` to Reader.
// spec 2026-11-24-arch-restructure I2, D3, D4: mod's probe, the twin of lib/node/probe.ts. It gathers the facts
// lib/context.ts resolves (git answers, env values, adapters, project.json) and interprets nothing.
// No module-level state: a session's reader is a ModIo value that mod/effects.ts makes per register() call. `$` is
// passed to plain functions only (the mod loader refuses `$` as a method argument).

import { adapterNames, MtimeCache, parseAdapter } from '../lib/io.ts'
import type { LoadedAdapter, Parse, Reader } from '../lib/io.ts'
import { joinPath, projectJsonPath } from '../lib/context.ts'
import type { EnvFacts, GitFacts, ProjectMeta } from '../lib/context.ts'
import type { ProcessResult } from './state.ts'
import { inboxItem } from '../lib/view/floor.ts'
import type { FloorItem } from '../lib/view/floor.ts'

// What `$.fs` answers, as the caches use it. stat: the mtime as the pane compared it before (a missing or non-numeric
// mtimeMs is 0), null when stat throws. list: the file names in a folder, or null when it cannot be listed.
interface FsCalls {
  stat: (path: string) => Promise<number | null>
  read: (path: string) => Promise<string>
  list: (dir: string) => Promise<string[] | null>
}

// A session's reader. `reader` always calls the `$` handed to useFs last, so a cache made once reads through the
// handler that runs now.
export interface ModIo {
  reader: Reader
  calls: FsCalls
}

const NO_FS: FsCalls = {
  stat: () => Promise.resolve(null),
  read: () => Promise.reject(new Error('no fs yet')),
  list: () => Promise.resolve(null),
}

export function createIo(): ModIo {
  const io: ModIo = {
    calls: NO_FS,
    reader: {
      stat: (path) => io.calls.stat(path),
      read: (path) => io.calls.read(path),
    },
  }
  return io
}

// Points the session's reader at this handler's `$`. Call it before an effect reads.
export function useFs(io: ModIo, $: any): void {
  io.calls = {
    stat: async (path) => {
      try {
        return Number((await $.fs.stat(path)).mtimeMs) || 0
      } catch {
        return null
      }
    },
    read: async (path) => String(await $.fs.read(path)),
    list: async (dir) => {
      try {
        const entries = await $.fs.list(dir)
        return entries.filter((x: { kind: string }) => x.kind === 'file').map((x: { name: string }) => x.name)
      } catch {
        return null
      }
    },
  }
}

// --- plain fs and process calls the effects run ---

// The names of one kind in a folder, sorted; none when it cannot be listed.
export async function listNames($: any, dir: string, kind: 'file' | 'dir'): Promise<string[]> {
  try {
    const entries = await $.fs.list(dir)
    return entries.filter((x: { kind: string }) => x.kind === kind).map((x: { name: string }) => x.name).sort()
  } catch {
    return []
  }
}

// The folders under $BAKE_HOME, by name (projects and the adapters folder alike; lib/context.ts projectNames picks).
export async function listDirs($: any, dir: string): Promise<string[]> {
  return listNames($, dir, 'dir')
}

// A path's mtime for the floor's redraw check: 0 when it cannot be stat'd.
export async function mtimeOf($: any, path: string): Promise<number> {
  try {
    return (await $.fs.stat(path)).mtimeMs
  } catch {
    return 0
  }
}

// Whether a path is there; `fallback` when the check throws.
export async function exists($: any, path: string, fallback: boolean): Promise<boolean> {
  try {
    return Boolean(await $.fs.exists(path))
  } catch {
    return fallback
  }
}

// spec 2026-11-24-pane-workflow-docs D7, F6: whether a listed path is there. Only a missing path (ENOENT) is absent;
// any other stat error counts as there, so the item is drawn as before.
export async function present($: any, path: string): Promise<boolean> {
  try {
    await $.fs.stat(path)
    return true
  } catch (err) {
    return !/ENOENT|no such file/i.test(firstLine(err))
  }
}

// The render log is written whole; a failed write is dropped.
export async function writeText($: any, path: string, text: string): Promise<void> {
  try {
    await $.fs.write(path, text)
  } catch {
    // the next line writes again
  }
}

// spec 2026-11-24-pane-workflow-docs D6: `open` (or `open -R` to reveal) on the Mac; main:D122: `code <folder>`, as
// `code .` in that folder. A throw is an error result.
export async function openPath($: any, target: string, action: OpenAction): Promise<ProcessResult> {
  const argv = action === 'reveal' ? ['open', '-R', target] : action === 'vscode' ? ['code', target] : ['open', target]
  try {
    const r = await $.process.run(argv)
    return { exitCode: r.exitCode, stdout: r.stdout, stderr: r.stderr }
  } catch (err) {
    return { error: firstLine(err) }
  }
}

// D109: one bake command through node and the plugin's own bin/bake.ts (120 s timeout). A throw is an error result.
export async function runBake($: any, args: string[]): Promise<ProcessResult> {
  try {
    const r = await $.process.run(['node', $.plugin.root + '/bin/bake.ts', ...args], { timeoutMs: 120_000 })
    return { exitCode: r.exitCode, stdout: r.stdout, stderr: r.stderr }
  } catch (err) {
    return { error: firstLine(err) }
  }
}

export function firstLine(err: unknown): string {
  return String(err instanceof Error ? err.message : err).split('\n')[0]
}

// --- probe: the facts lib/context.ts resolveContext reads ---

// The four env values. `$.env.get` takes a literal name at the call site, so each read is spelled out. An unset or
// unreadable value is undefined; values are passed as read (node's probe does not trim either).
export async function probeEnv($: any): Promise<EnvFacts> {
  const text = async (read: () => Promise<unknown>): Promise<string | undefined> => {
    try {
      const v = await read()
      return typeof v === 'string' ? v : undefined
    } catch {
      return undefined
    }
  }
  return {
    BAKE_HOME: await text(() => $.env.get('BAKE_HOME')),
    HOME: await text(() => $.env.get('HOME')),
    BAKE_ADAPTERS_DIR: await text(() => $.env.get('BAKE_ADAPTERS_DIR')),
    BAKE_PROJECT: await text(() => $.env.get('BAKE_PROJECT')),
  }
}

// An unattended session (BAKE_TASK_ID set and not blank) stays bound through a new /bake, as in the hook.
export async function probeUnattended($: any): Promise<boolean> {
  try {
    const v = await $.env.get('BAKE_TASK_ID')
    return typeof v === 'string' && v.trim() !== ''
  } catch {
    return false
  }
}

// The session's working folder, or '' when it cannot be read.
export async function sessionCwd($: any): Promise<string> {
  try {
    return String((await $.session.cwd()) ?? '')
  } catch {
    return ''
  }
}

// One git answer in `cwd` (passed explicitly: R1), trimmed as node's git() does, null when git failed.
async function gitLine($: any, cwd: string, args: string[]): Promise<string | null> {
  try {
    const r = await $.process.run(['git', ...args], cwd ? { cwd } : undefined)
    return r.exitCode === 0 ? String(r.stdout).trim() : null
  } catch {
    return null
  }
}

// The three answers for `cwd`, or null when none came back (outside git, F1), as lib/node/probe.ts gitFacts.
export async function probeGit($: any, cwd: string): Promise<GitFacts | null> {
  // The four answers do not depend on each other. gitDir (D121): where HEAD is, for the pane's branch line.
  const [remote, commonDir, topLevel, gitDir] = await Promise.all([
    gitLine($, cwd, ['remote', 'get-url', 'origin']),
    gitLine($, cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir']),
    gitLine($, cwd, ['rev-parse', '--show-toplevel']),
    gitLine($, cwd, ['rev-parse', '--absolute-git-dir']),
  ])
  const f = { remote, commonDir, topLevel, gitDir }
  return f.remote === null && f.commonDir === null && f.topLevel === null ? null : f
}

// For a key lookup: the recorded repo's remote, as lib/node/probe.ts probeKey asks for it.
export async function probeRepoGit($: any, repo: string): Promise<GitFacts> {
  return { remote: await gitLine($, repo, ['remote', 'get-url', 'origin']), commonDir: null, topLevel: null }
}

// `<home>/<key>/project.json` as `json` reads it (parsed; null or a throw when absent or unreadable), and whether its
// `repo` is on disk (a `reader` stat that is not null). The floor passes its mtime cache as `json`.
export async function probeProject(reader: Reader, json: (path: string) => Promise<unknown>, key: string, home: string): Promise<{ meta: ProjectMeta | null; repoPresent: boolean }> {
  let meta: ProjectMeta | null = null
  try {
    const v = await json(projectJsonPath(key, home))
    meta = v && typeof v === 'object' ? (v as ProjectMeta) : null
  } catch {
    meta = null
  }
  const present = meta?.repo ? (await reader.stat(meta.repo)) !== null : false
  return { meta, repoPresent: present }
}

// spec 2026-11-24-arch-restructure D4 (5): the adapter list, read again when it moved. The folder is listed when its
// mtime moved (a file added, removed or renamed in), and each file is read when its own mtime moved (MtimeCache).
// The list rule is lib/io.ts adapterNames and parseAdapter, as node's loader: a file that fails to read or parse is
// left out (FloorCache drops it and reads it again next time). Call useFs first.
export class AdapterFiles {
  private io: ModIo
  // The folder listing goes through MtimeCache too (I8): it lists again only when the folder's mtime moved.
  private listing: MtimeCache<string[] | null>
  private files: FloorCache<ReturnType<typeof parseAdapter>>
  private last: LoadedAdapter[] = []

  constructor(io: ModIo) {
    this.io = io
    const lister: Reader = { stat: (path) => io.reader.stat(path), read: async (path) => JSON.stringify(await io.calls.list(path)) }
    this.listing = new MtimeCache<string[] | null>(lister, (text) => JSON.parse(text) as string[] | null)
    this.files = new FloorCache<ReturnType<typeof parseAdapter>>(io.reader, parseAdapter)
  }

  // The adapters in `dir` and whether they differ from the last call.
  async load(dir: string): Promise<{ adapters: LoadedAdapter[]; changed: boolean }> {
    const names = (await this.listing.get(dir)).value
    const out: LoadedAdapter[] = []
    for (const name of adapterNames(names ?? [])) {
      const file = joinPath(dir, name)
      const a = await this.files.get(file)
      if (a) out.push({ file, adapter: a })
    }
    const changed = out.length !== this.last.length || out.some((l, i) => l.file !== this.last[i].file || l.adapter !== this.last[i].adapter)
    this.last = out
    return { adapters: out, changed }
  }
}

// D128 D8, I3, F2: a project's inbox items not answered yet, read on the session's own events. Each folder is listed
// only when its mtime moved (an item or an answer added, removed or renamed in), and each item is read when its own
// mtime moved. A folder that is not there lists nothing; a file that fails to read or parse is left out.
export class InboxFiles {
  private listing: MtimeCache<string[] | null>
  private files: FloorCache<unknown>

  constructor(io: ModIo) {
    const lister: Reader = { stat: (path) => io.reader.stat(path), read: async (path) => JSON.stringify(await io.calls.list(path)) }
    this.listing = new MtimeCache<string[] | null>(lister, (text) => JSON.parse(text) as string[] | null)
    this.files = new FloorCache<unknown>(io.reader, (t) => JSON.parse(t))
  }

  async load(root: string, project: string): Promise<FloorItem[]> {
    const names = async (dir: string) => ((await this.listing.get(dir)).value ?? []).filter((n) => n.endsWith('.json')).map((n) => n.replace(/\.json$/, ''))
    const answered = new Set(await names(joinPath(root, 'answers')))
    const out: FloorItem[] = []
    for (const id of (await names(joinPath(root, 'inbox'))).sort()) {
      if (answered.has(id)) continue
      const it = inboxItem(id, project, await this.files.get(joinPath(root, 'inbox/' + id + '.json')))
      if (it) out.push(it)
    }
    return out
  }
}

// A read or parse error inside FloorCache: kept apart from any text a file can hold.
const FAILED_TEXT = '\u0000bake:read-failed\u0000'
const FAILED: unique symbol = Symbol('read failed')

// The floor's reads: MtimeCache reads a file only when its mtime moved. As the floor did before, a missing file, a
// read error or a parse error gives null and the next round reads again (MtimeCache alone would keep the last value).
export class FloorCache<T> {
  private cache: MtimeCache<T | typeof FAILED>

  constructor(reader: Reader, parse: Parse<T>) {
    const soft: Reader = {
      stat: (path) => reader.stat(path),
      read: (path) => reader.read(path).catch(() => FAILED_TEXT),
    }
    this.cache = new MtimeCache<T | typeof FAILED>(soft, (text) => {
      if (text === FAILED_TEXT) return FAILED
      try {
        return parse(text)
      } catch {
        return FAILED
      }
    })
  }

  async get(path: string): Promise<T | null> {
    const r = await this.cache.get(path)
    if (r.value === FAILED) {
      this.cache.forget(path)
      return null
    }
    return r.value
  }
}
