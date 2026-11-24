// spec 2026-11-24-arch-restructure D2, I8: the mod Reader over `$.fs`, and the floor's cache. The mtime rule itself is
// lib/io.ts MtimeCache; this file only adapts `$.fs` to Reader.
// spec 2026-11-24-arch-restructure I2, D3, D4: mod's probe, the twin of lib/node/probe.ts. It gathers the facts
// lib/context.ts resolves (git answers, env values, adapters, project.json) and interprets nothing.

import { adapterNames, MtimeCache, parseAdapter } from '../lib/io.ts'
import type { LoadedAdapter, Parse, Reader } from '../lib/io.ts'
import { joinPath, projectJsonPath } from '../lib/context.ts'
import type { EnvFacts, GitFacts, ProjectMeta } from '../lib/context.ts'

// `$.fs` as a Reader for the caches. A handler calls useFs($) before the caches read, so the latest `$` reads.
// stat: the mtime as the pane compared it before (a missing or non-numeric mtimeMs is 0), null when stat throws.
let statFs: (path: string) => Promise<number | null> = () => Promise.resolve(null)
let readFs: (path: string) => Promise<string> = () => Promise.reject(new Error('no fs yet'))
// The file names in a folder, or null when it cannot be listed (Reader has no list; the adapter loader needs one).
let listFs: (dir: string) => Promise<string[] | null> = () => Promise.resolve(null)

export const modReader: Reader = {
  stat: (path) => statFs(path),
  read: (path) => readFs(path),
}

export function useFs($: any): void {
  statFs = async (path) => {
    try {
      return Number((await $.fs.stat(path)).mtimeMs) || 0
    } catch {
      return null
    }
  }
  readFs = async (path) => String(await $.fs.read(path))
  listFs = async (dir) => {
    try {
      const entries = await $.fs.list(dir)
      return entries.filter((x: { kind: string }) => x.kind === 'file').map((x: { name: string }) => x.name)
    } catch {
      return null
    }
  }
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
  const f = {
    remote: await gitLine($, cwd, ['remote', 'get-url', 'origin']),
    commonDir: await gitLine($, cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir']),
    topLevel: await gitLine($, cwd, ['rev-parse', '--show-toplevel']),
  }
  return f.remote === null && f.commonDir === null && f.topLevel === null ? null : f
}

// For a key lookup: the recorded repo's remote, as lib/node/probe.ts probeKey asks for it.
export async function probeRepoGit($: any, repo: string): Promise<GitFacts> {
  return { remote: await gitLine($, repo, ['remote', 'get-url', 'origin']), commonDir: null, topLevel: null }
}

// `<home>/<key>/project.json` as `json` reads it (parsed; null or a throw when absent or unreadable), and whether its
// `repo` is on disk (a modReader stat that is not null). The floor passes its mtime cache as `json`.
export async function probeProject(json: (path: string) => Promise<unknown>, key: string, home: string): Promise<{ meta: ProjectMeta | null; repoPresent: boolean }> {
  let meta: ProjectMeta | null = null
  try {
    const v = await json(projectJsonPath(key, home))
    meta = v && typeof v === 'object' ? (v as ProjectMeta) : null
  } catch {
    meta = null
  }
  const present = meta?.repo ? (await modReader.stat(meta.repo)) !== null : false
  return { meta, repoPresent: present }
}

// The folders under $BAKE_HOME, by name (projects and the adapters folder alike; lib/context.ts projectNames picks).
export async function listDirs($: any, dir: string): Promise<string[]> {
  try {
    const entries = await $.fs.list(dir)
    return entries.filter((x: { kind: string }) => x.kind === 'dir').map((x: { name: string }) => x.name).sort()
  } catch {
    return []
  }
}

// spec 2026-11-24-arch-restructure D4 (5): the adapter list, read again when it moved. The folder is listed when its
// mtime moved (a file added, removed or renamed in), and each file is read when its own mtime moved (MtimeCache).
// The list rule is lib/io.ts adapterNames and parseAdapter, as node's loader: a file that fails to read or parse is
// left out (FloorCache drops it and reads it again next time). Call useFs($) first.
export class AdapterFiles {
  private dir: string | null = null
  private dirMtime: number | null = null
  private names: string[] | null = null
  private files = new FloorCache<ReturnType<typeof parseAdapter>>(modReader, parseAdapter)
  private last: LoadedAdapter[] = []

  // The adapters in `dir` and whether they differ from the last call.
  async load(dir: string): Promise<{ adapters: LoadedAdapter[]; changed: boolean }> {
    const m = await modReader.stat(dir)
    if (dir !== this.dir || m !== this.dirMtime) {
      this.dir = dir
      this.dirMtime = m
      this.names = m === null ? null : await listFs(dir)
    }
    const out: LoadedAdapter[] = []
    for (const name of adapterNames(this.names ?? [])) {
      const file = joinPath(dir, name)
      const a = await this.files.get(file)
      if (a) out.push({ file, adapter: a })
    }
    const changed = out.length !== this.last.length || out.some((l, i) => l.file !== this.last[i].file || l.adapter !== this.last[i].adapter)
    this.last = out
    return { adapters: out, changed }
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
