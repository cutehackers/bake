// spec 2026-11-24-arch-restructure D13: `bake stage` and `bake route`, the announcements of the /bake skill.

import { STAGE_IDS } from '../../types.ts'
import { CliError, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import type { Command } from './types.ts'

// `bake stage <id>` and `bake route <id>`: the /bake skill announces its stage; the hook and the mod read
// the command itself. The command only checks the id.
export function stage(a: Args): number {
  const id = a._[0]
  if (!id || !(STAGE_IDS as readonly string[]).includes(id)) throw new CliError(`bake stage: unknown stage id "${id ?? ''}"; one of ${STAGE_IDS.join(', ')}`)
  out(`stage: ${id}`)
  return 0
}

export function route(a: Args): number {
  const id = a._[0]
  if (!['direct', 'spike-first', 'design-first', 'research-first'].includes(id ?? '')) throw new CliError('bake route: direct | spike-first | design-first | research-first')
  out(`route: ${id}`)
  return 0
}

// `bake stage <id> | route <id>` is one help line; it stays on stage so the help text is unchanged.
export const commands: Command[] = [
  { name: 'stage', usage: 'bake stage <id> | route <id>  stage and route announcements (used by /bake)', booleans: [], run: stage },
  { name: 'route', usage: '', booleans: [], run: route },
]
