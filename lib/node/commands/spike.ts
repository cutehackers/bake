// D138: the start and the end of a spike (D136 (2)). `start` refuses a dirty tree, so `drop` never deletes the
// person's work; `drop` deletes from the repository root, and only while HEAD is still the start commit.

import { CliError, err, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import { changedFiles, git, headSha, isClean, run } from '../git.ts'
import { topLevel } from '../probe.ts'
import type { Command } from './types.ts'

const USAGE = 'bake spike start | drop <sha>'

function root(): string {
  const top = topLevel(process.cwd())
  if (!top) throw new CliError('bake spike: not in a git repository')
  return top
}

function start(): number {
  const top = root()
  if (!isClean(top)) {
    const paths = changedFiles(top)
    err(`bake spike start: the working tree is not clean (${paths.length} paths):`)
    for (const p of paths.slice(0, 5)) err(`  ${p}`)
    if (paths.length > 5) err(`  … ${paths.length - 5} more`)
    err('A spike starts from a clean tree. Leave the person\'s work to them; do not commit it for them.')
    return 1
  }
  out(`spike: from ${headSha(top)}`)
  return 0
}

function drop(sha: string | undefined): number {
  if (!sha) throw new CliError('usage: bake spike drop <sha> (the sha that bake spike start printed)')
  const top = root()
  const head = headSha(top)
  const want = git(top, 'rev-parse', '--verify', '--quiet', `${sha}^{commit}`)
  if (!head || !want || head !== want) {
    err(`bake spike drop: HEAD is ${head ?? 'unknown'}, not the spike's start ${sha}. A commit was made during the spike; nothing was deleted.`)
    return 1
  }
  const paths = changedFiles(top)
  const restore = run('git', ['restore', '--source=HEAD', '--staged', '--worktree', '--', ':/'], { cwd: top })
  if (restore.code !== 0) throw new CliError(`bake spike drop: git restore failed: ${restore.stderr.trim()}`)
  const clean = run('git', ['clean', '-fd', '--', ':/'], { cwd: top })
  if (clean.code !== 0) throw new CliError(`bake spike drop: git clean failed: ${clean.stderr.trim()}`)
  out(`spike: dropped ${paths.length} paths`)
  for (const p of paths) out(`  ${p}`)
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
