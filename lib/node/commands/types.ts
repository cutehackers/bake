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
}

// The usage lines without the two-space indent some usages were written with. HELP indents them again.
export function usageText(c: Command): string {
  const lines = c.usage.split('\n')
  return (lines.every((l) => l.startsWith('  ')) ? lines.map((l) => l.slice(2)) : lines).join('\n')
}

// D16: a usage error prints the same usage HELP shows for the command.
export function usageError(c: Command, code?: number): CliError {
  return new CliError(usageText(c), code)
}
