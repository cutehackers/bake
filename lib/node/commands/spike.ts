// D138: the start and the end of a spike (D136 (2)). `start` refuses a dirty tree, so `drop` never deletes the
// person's work; `drop` deletes from the repository root, and only while HEAD is still the start commit.

import { CliError, err, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import { headSha, isClean, run } from '../git.ts'
import { topLevel } from '../probe.ts'
import type { Command } from './types.ts'

const USAGE = 'bake spike start | drop <sha>'
const SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/

function root(): string {
  const top = topLevel(process.cwd())
  if (!top) throw new CliError('bake spike: not in a git repository')
  return top
}

// Changed and untracked paths; a rename or copy names both its old and its new path.
function changed(top: string): string[] {
  const r = run('git', ['status', '--porcelain', '-z', '--untracked-files=all'], { cwd: top })
  if (r.code !== 0) return []
  const paths: string[] = []
  const parts = r.stdout.split('\0')
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i]
    if (entry.length < 4) continue
    paths.push(entry.slice(3))
    if (entry[0] === 'R' || entry[0] === 'C') paths.push(parts[++i])
  }
  return paths
}

function list(write: (s: string) => void, paths: string[], max = paths.length): void {
  for (const p of paths.slice(0, max)) write(`  ${p}`)
  if (paths.length > max) write(`  … ${paths.length - max} more`)
}

function start(): number {
  const top = root()
  const head = headSha(top)
  if (!head) {
    err('bake spike start: the repository has no commit yet, so there is nothing to go back to.')
    return 1
  }
  if (!isClean(top)) {
    const paths = changed(top)
    err(`bake spike start: the working tree is not clean (${paths.length} paths):`)
    list(err, paths, 5)
    err('A spike starts from a clean tree. Leave the person\'s work to them; do not commit it for them.')
    return 1
  }
  out(`spike: from ${head}`)
  return 0
}

function drop(sha: string | undefined): number {
  if (!sha || !SHA.test(sha)) throw new CliError('usage: bake spike drop <sha> (the sha that bake spike start printed)')
  const top = root()
  const head = headSha(top)
  if (head !== sha) {
    err(`bake spike drop: HEAD is ${head ?? 'unknown'}, not the spike's start ${sha}. A commit was made during the spike; nothing was deleted.`)
    return 1
  }
  const paths = changed(top)
  const restore = run('git', ['restore', '--source=HEAD', '--staged', '--worktree', '--', ':/'], { cwd: top })
  if (restore.code !== 0) throw new CliError(`bake spike drop: git restore failed: ${restore.stderr.trim()}`)
  // -ff: a repository the spike made (its own .git) goes too. The tree was clean at start, so it is the spike's.
  const clean = run('git', ['clean', '-ffd', '--', ':/'], { cwd: top })
  if (clean.code !== 0) throw new CliError(`bake spike drop: git clean failed: ${clean.stderr.trim()}`)
  const left = changed(top)
  if (left.length) {
    err(`bake spike drop: ${left.length} paths are still there:`)
    list(err, left)
    return 1
  }
  out(`spike: dropped ${paths.length} paths`)
  list(out, paths)
  return 0
}

function spike(a: Args): number {
  const sub = a._[0]
  if (sub === 'start') return start()
  if (sub === 'drop') return drop(a._[1])
  throw new CliError(`usage: ${USAGE}`)
}

export const commands: Command[] = [
  { name: 'spike', usage: `${USAGE}  start a spike on a clean tree; delete it from the repository root`, booleans: [], run: spike },
]
