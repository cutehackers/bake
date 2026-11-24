// bake command dispatcher. `bake` with no command prints help.

import { CliError, err, out, parseArgs } from '../lib/node/cli.ts'
import { headlessBakeAllowed } from '../lib/headless.ts'
import { checkArch } from '../lib/node/archcheck.ts'
import * as f0 from '../lib/node/commands/f0.ts'
import * as f1 from '../lib/node/commands/f1.ts'
import { agentCmd } from '../lib/node/commands/launchd.ts'
import * as setup from '../lib/node/commands/setup.ts'
import * as f2 from '../lib/node/commands/f2.ts'
import * as f3 from '../lib/node/commands/f3.ts'
import * as f4 from '../lib/node/commands/f4.ts'
import { task } from '../lib/node/commands/task.ts'

const HELP = `bake: private software factory

  install: claude plugin install bake --marketplace cutehackers/bake
  bake setup [--no-agent]       once: terminal command ~/.local/bin/bake, launchd for this project
  bake remove [--purge]         remove everything bake made, uninstall the plugin (--purge: data too)
  bake dev [claude args]        open Claude Code with this checkout (developing bake)
  bake doctor | paths           show what bake sees here (paths: JSON for skills)

  bake note --json <file|->     write one correction (used by /bake-note); --dry-run to preview
  bake stage <id> | route <id>  stage and route announcements (used by /bake)
  bake spec new <slug> [--task id] | mark <spec-id> <status> [--branch b] [--pr url] | list
  bake spec show <spec> <ref>... | check <spec> | impact [<spec>] <ref>... | index <spec>
  bake spec evidence <spec> [<A-id> <text>]   evidence lines from HEAD's review record (or one by hand)
  bake task new <title> | bind <task-id> | unbind   task record of this /bake session (prints task: <id>)
  bake task end <task-id> pr|abandoned [--branch b] [--pr url] | list
  bake task files <task-id> [--done <file>] [--spec <spec-id>] | docs <task-id> [--json]   task files, workflow documents
  bake adapter infer|show|validate
  bake adapter approve [--verify | --verify-command c] [--specs user|project] [--specs-dir d]
                      [--named alias=path]... [--skill name] [--unattended]

  bake add <title> [--prompt]   queue a task          bake tasks | inbox [--long] [--all] [--proposals]
  bake inbox prune [--apply]    close status items whose PR ended or that a newer item replaced
  bake inbox plan <item>        how to answer one item: questions, actions, the recommended one (JSON)
  bake tick [--project p]       supervise one project bake answer <item> [--option n|--choice q=a|--text]
  bake retry <task>             start a failed task again
  bake run-task --project p id  run one task          bake open <task> [--terminal]
  bake ask --question q --option a [--option b]   ask from an unattended run (AskUserQuestion is not there)
  bake agent install|uninstall|status
  bake verify | push-gate | handoff

  bake retro prepare|validate|apply|propose-start|propose-finish|dismiss|candidates|triage
  bake collect                  failure collector (CI failures, reverts, regression fixes)
  bake metrics | gates          signals for self-improvement
  bake eval [--holdout]         regression and holdout cases
  bake case new <correction>    regression case for a promoted change
  bake improve signals|propose|evaluate|accept|reject|watch
  bake monitor                  operating signals (CI on the base branch, monitor commands)
  bake check-core               A7: core names no project
  bake check-arch               code boundaries: imports between layers, imported files exist
`

const COMMANDS: Record<string, (a: ReturnType<typeof parseArgs>) => number | Promise<number>> = {
  setup: setup.setup,
  remove: setup.remove,
  note: f0.note,
  stage: f0.stage,
  route: f0.route,
  'check-core': () => f0.checkCore(),
  'check-arch': () => checkArch(),
  doctor: () => f0.doctor(),
  paths: () => f0.paths(),
  spec: f0.spec,
  task,
  adapter: f2.adapterCmd,
  add: f1.add,
  tick: f1.tick,
  'run-task': f1.runTask,
  answer: f1.answer,
  retry: f1.retry,
  ask: f1.ask,
  open: f1.openTask,
  notifier: f1.notifierCmd,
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

const BOOLEANS = ['dry-run', 'all', 'long', 'holdout', 'no-launch', 'json', 'force', 'baseline', 'no-agent', 'purge', 'verify', 'unattended', 'drop', 'apply', 'proposals', 'terminal', 'layout']

async function main(): Promise<number> {
  const argv = process.argv.slice(2)
  const cmd = argv[0]
  // A help flag anywhere only prints help: `bake adapter approve --help` must not approve anything.
  if (cmd === undefined || cmd === 'help' || argv.includes('-h') || argv.includes('--help')) {
    out(HELP)
    return 0
  }
  if (cmd === 'dev' && process.env.BAKE_HEADLESS !== '1') return setup.dev(argv.slice(1))
  if (!(cmd in COMMANDS)) {
    err(`bake: unknown command "${cmd}"\n${HELP}`)
    return 2
  }
  const args = parseArgs(argv.slice(1), BOOLEANS)
  // An unattended run may not approve, answer, promote or install (D10), nor override checks.
  if (process.env.BAKE_HEADLESS === '1') {
    if (!headlessBakeAllowed(cmd, args._[0])) throw new CliError(`bake ${cmd} is for the person, not an unattended run (D10)`, 3)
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
