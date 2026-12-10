// bake command dispatcher. `bake` with no command prints help. Commands, HELP and flags come from the registry
// in lib/node/commands/index.ts.

import { CliError, err, out, parseArgs } from '../lib/node/cli.ts'
import { headlessBakeAllowed } from '../lib/headless.ts'
import { HELP, booleansFor, findCommand, spendStop } from '../lib/node/commands/index.ts'

async function main(): Promise<number> {
  const argv = process.argv.slice(2)
  const cmd = argv[0]
  // A help flag anywhere only prints help: `bake adapter approve --help` must not approve anything.
  if (cmd === undefined || argv.includes('-h') || argv.includes('--help')) {
    out(HELP)
    return 0
  }
  const command = findCommand(cmd)
  if (!command) {
    err(`bake: unknown command "${cmd}"\n${HELP}`)
    return 2
  }
  const args = parseArgs(argv.slice(1), booleansFor(command))
  // An unattended run may not approve, answer, promote or install (D10), nor override checks.
  if (process.env.BAKE_HEADLESS === '1') {
    if (!headlessBakeAllowed(cmd, args._[0])) throw new CliError(`bake ${cmd} is for the person, not an unattended run (D10)`, 3)
    for (const k of ['command', 'base', 'project', 'remote']) delete args.flags[k]
  }
  // D127: a call that runs claude and costs money needs --spend.
  const stop = spendStop(command, args)
  if (stop) throw new CliError(stop, 4)
  return await command.run(args)
}

// process.exit drops output a pipe has not taken yet, so `bake spec export | vg intent import -` got the first
// 64 KiB only. An empty write's callback runs after the writes before it: exit once both streams have handed theirs on.
function exit(code: number): void {
  let left = 2
  const done = (): void => {
    if (--left === 0) process.exit(code)
  }
  process.stdout.write('', done)
  process.stderr.write('', done)
}

main().then(
  (code) => exit(code),
  (e) => {
    if (e instanceof CliError) {
      err(e.message)
      exit(e.code)
      return
    }
    err(String((e as Error).stack ?? e))
    exit(1)
  },
)
