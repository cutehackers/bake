// spec 2026-11-24-arch-restructure D13: one entry of the command registry. Each command file exports its
// commands in this shape; `bake help` is made from `usage`, and the parser takes the union of `booleans`.

import { CliError, type Args } from '../cli.ts'

export interface Command {
  // The top-level word: `bake <name> ...`.
  name: string
  // The help line(s) for this command.
  usage: string
  // Flags that take no value, so `--flag word` keeps `word` as an argument.
  booleans: string[]
  run: (a: Args) => number | Promise<number>
  // D127: the command runs claude and costs money. `what` says what it runs; `when` tells whether this call
  // spends (absent: every call); `ask` stops a spending call that lacks --spend.
  spends?: { what: string; when?: (a: Args) => boolean; ask: boolean }
}

// D127: the message of a spending call stopped for want of --spend, or null when it may run.
export function spendStop(c: Command, a: Args): string | null {
  if (!c.spends?.ask || a.flags.spend === true) return null
  if (c.spends.when && !c.spends.when(a)) return null
  return `bake ${c.name} costs money: ${c.spends.what}. Run it again with --spend.`
}

// The usage lines without the two-space indent some usages were written with. HELP indents them again.
// D127: the first line of a command that costs money ends with [$], in HELP and in usage errors alike.
export function usageText(c: Command): string {
  const lines = c.usage.split('\n')
  const bare = lines.every((l) => l.startsWith('  ')) ? lines.map((l) => l.slice(2)) : lines
  return bare.map((l, i) => l + (i === 0 && c.spends ? ' [$]' : '')).join('\n')
}

// D16: a usage error prints the same usage HELP shows for the command.
export function usageError(c: Command, code?: number): CliError {
  return new CliError(usageText(c), code)
}
