// spec 2026-11-24-arch-restructure I7, D13, D16, D17: the command registry. Every command file exports
// `commands: Command[]`; this file collects them. bin/bake.ts builds dispatch, HELP and flag parsing from
// here and names no command itself.

import { out } from '../cli.ts'
import { checkArch } from '../archcheck.ts'
import { agentCmd } from './launchd.ts'
import { setup, remove, dev } from './setup.ts'
import { usageText, type Command } from './types.ts'

// D127: bin/bake.ts takes the spend check from the registry too.
export { spendStop } from './types.ts'
import * as diag from './diag.ts'
import * as stage from './stage.ts'
import * as spike from './spike.ts'
import * as spec from './spec.ts'
import * as task from './task.ts'
import * as adapter from './adapter.ts'
import * as inbox from './inbox.ts'
import * as notifier from './notifier.ts'
import * as delivery from './delivery.ts'
import * as learn from './learn.ts'
import * as measure from './measure.ts'
import * as monitor from './monitor.ts'

// setup.ts, launchd.ts and archcheck.ts hold more than a command, so their entries are made here.
const local: Command[] = [
  { name: 'setup', usage: 'bake setup [--no-agent]       once: terminal command ~/.local/bin/bake, launchd for this project', booleans: ['no-agent'], run: setup },
  { name: 'remove', usage: 'bake remove [--purge]         remove everything bake made, uninstall the plugin (--purge: data too)', booleans: ['purge', 'dry-run'], run: remove },
  // dev hands its words to claude unparsed: process.argv is [node, bin/bake.ts, 'dev', ...].
  { name: 'dev', usage: 'bake dev [claude args]        open Claude Code with this checkout (developing bake)', booleans: [], run: () => dev(process.argv.slice(3)) },
]
const agent: Command = { name: 'agent', usage: 'bake agent install|uninstall|status', booleans: [], run: agentCmd }
const arch: Command = { name: 'check-arch', usage: 'bake check-arch               code boundaries: imports between layers, imported files exist', booleans: [], run: () => checkArch() }
const help: Command = { name: 'help', usage: 'bake help | -h | --help       this list', booleans: [], run: () => printHelp() }

// HELP sections, in order, one per group of command files; a blank line separates them.
const SECTIONS: Command[][] = [
  [...local, ...diag.commands, help],
  [...stage.commands, ...spike.commands, ...spec.commands, ...task.commands, ...adapter.commands],
  [...inbox.commands, ...notifier.commands, agent, ...delivery.commands],
  [...learn.commands, ...measure.commands, ...monitor.commands, arch],
]

export const registry: Command[] = SECTIONS.flat()

const HEADER = `bake: private software factory

  install: claude plugin install bake --marketplace cutehackers/bake
  [$] runs claude and costs money; eval and improve stop without --spend and say what they would run`

// Each usage line indented by two spaces. A command with an empty usage shares another command's line (route
// with stage, paths with doctor).
function usageLines(c: Command): string[] {
  if (!c.usage) return []
  return usageText(c).split('\n').map((l) => '  ' + l)
}

export const HELP = [HEADER, ...SECTIONS.map((s) => s.flatMap(usageLines).join('\n'))].join('\n\n') + '\n'

function printHelp(): number {
  out(HELP)
  return 0
}

export function findCommand(name: string): Command | undefined {
  return registry.find((c) => c.name === name)
}

// Flags a usage writes as `--name <value>` take a value for that command.
function valueFlags(c: Command): string[] {
  return [...c.usage.matchAll(/--([a-z][a-z-]*) </g)].map((m) => m[1])
}

const UNION = [...new Set(registry.flatMap((c) => c.booleans))]

// D13: one boolean list for every command, the union of all commands' booleans, as before the split. D17 (O7):
// a flag the running command's usage shows with a value (`note --json <file|->`) is not boolean for it.
export function booleansFor(c: Command): string[] {
  const values = valueFlags(c).filter((f) => !c.booleans.includes(f))
  return UNION.filter((f) => !values.includes(f))
}
