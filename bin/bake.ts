// bake command dispatcher. `bake` with no command (or with claude flags) is the launcher (D6).

import { CliError, err, out, parseArgs } from '../lib/node/cli.ts'
import { HEADLESS_BAKE } from '../lib/headless.ts'
import * as f0 from '../lib/node/commands/f0.ts'
import * as f1 from '../lib/node/commands/f1.ts'
import { agentCmd } from '../lib/node/commands/launchd.ts'
import * as f2 from '../lib/node/commands/f2.ts'
import * as f3 from '../lib/node/commands/f3.ts'
import * as f4 from '../lib/node/commands/f4.ts'

const HELP = `bake: private software factory

  bake [claude args]            open Claude Code with bake for this session (terminal)
  bake install [dir]            Desktop: install bake into one project (local scope)
  bake uninstall [dir]          remove that install
  bake sync                     bump the plugin version and update every install
  bake doctor | paths           show what bake sees here (paths: JSON for skills)

  bake note --json <file|->     write one correction (used by /bake-note); --dry-run to preview
  bake stage <id> | route <id>  stage and route announcements (used by /bake)
  bake adapter infer|approve|show|validate

  bake add <title> [--prompt]   queue a task          bake tasks | inbox [--long] [--all]
  bake tick [--project p]       supervise one project bake answer <item> [--option n|--choice q=a|--text]
  bake retry <task>             start a failed task again
  bake run-task --project p id  run one task          bake open <task>
  bake ask --question q --option a [--option b]   ask from an unattended run (AskUserQuestion is not there)
  bake agent install|uninstall|status
  bake verify | push-gate | handoff

  bake retro prepare|validate|apply|propose-start|propose-finish|dismiss
  bake collect                  failure collector (CI failures, reverts, regression fixes)
  bake metrics | gates          signals for self-improvement
  bake eval [--holdout]         regression and holdout cases
  bake case new <correction>    regression case for a promoted change
  bake improve signals|propose|evaluate|accept|reject|watch
  bake monitor                  operating signals (CI on the base branch, monitor commands)
  bake check-core               A7: core names no project
`

const COMMANDS: Record<string, (a: ReturnType<typeof parseArgs>) => number | Promise<number>> = {
  install: f0.install,
  uninstall: f0.uninstall,
  sync: () => f0.sync(),
  note: f0.note,
  stage: f0.stage,
  route: f0.route,
  'check-core': () => f0.checkCore(),
  doctor: () => f0.doctor(),
  paths: () => f0.paths(),
  adapter: f2.adapterCmd,
  add: f1.add,
  tick: f1.tick,
  'run-task': f1.runTask,
  answer: f1.answer,
  retry: f1.retry,
  ask: f1.ask,
  open: f1.openTask,
  inbox: f1.inbox,
  tasks: f1.tasks,
  agent: agentCmd,
  verify: f1.verify,
  'push-gate': f1.pushGate,
  handoff: f1.handoff,
  retro: f2.retro,
  collect: f2.collect,
  metrics: f3.metricsCmd,
  gates: f3.gatesCmd,
  eval: f3.evalCmd,
  case: f3.caseCmd,
  improve: f3.improve,
  monitor: f4.monitor,
}

const BOOLEANS = ['dry-run', 'all', 'long', 'holdout', 'no-launch', 'json', 'force', 'baseline']

async function main(): Promise<number> {
  const argv = process.argv.slice(2)
  const cmd = argv[0]
  if (cmd === 'help' || cmd === '-h' || cmd === '--help') {
    out(HELP)
    return 0
  }
  if (cmd === undefined || cmd.startsWith('-') || !(cmd in COMMANDS)) {
    if (cmd !== undefined && !cmd.startsWith('-') && /^[a-z-]+$/.test(cmd)) {
      err(`bake: unknown command "${cmd}"\n${HELP}`)
      return 2
    }
    return f0.launch(argv)
  }
  const args = parseArgs(argv.slice(1), BOOLEANS)
  // An unattended run may not approve, answer, promote or install (D10), nor override checks.
  if (process.env.BAKE_HEADLESS === '1') {
    if (!HEADLESS_BAKE.includes(cmd) && !(cmd === 'gates' && args._[0] === 'check')) throw new CliError(`bake ${cmd} is for the person, not an unattended run (D10)`, 3)
    for (const k of ['command', 'base', 'project', 'remote']) delete args.flags[k]
  }
  return await COMMANDS[cmd](args)
}

main().then(
  (code) => process.exit(code),
  (e) => {
    if (e instanceof CliError) {
      err(e.message)
      process.exit(e.code)
    }
    err(String((e as Error).stack ?? e))
    process.exit(1)
  },
)
