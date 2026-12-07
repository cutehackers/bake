// spec 2026-11-24-arch-restructure A9 (I7, D13, D16, D17, F6): dispatch, HELP and flag parsing come from the
// command registry in lib/node/commands/index.ts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { registry, HELP, booleansFor, findCommand } from '../lib/node/commands/index.ts'
import { HEADLESS_BAKE, HEADLESS_BAKE_SUB } from '../lib/headless.ts'
import { parseArgs } from '../lib/node/cli.ts'
import { usageText } from '../lib/node/commands/types.ts'

const ROOT = path.resolve(import.meta.dirname, '..')

function bake(args: string[], opts: { env?: Record<string, string>; cwd?: string; input?: string } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-commands-'))
  return spawnSync(process.execPath, [path.join(ROOT, 'bin', 'bake.ts'), ...args], {
    cwd: opts.cwd ?? home,
    input: opts.input,
    encoding: 'utf8',
    env: { ...process.env, BAKE_HOME: path.join(home, '.bake'), BAKE_NO_NOTIFY: '1', BAKE_HEADLESS: '', ...opts.env },
  })
}

// The command words HELP shows: `bake <word>` and the second name of a shared line (`| route`).
function helpNames(): Set<string> {
  const names = new Set<string>()
  for (const m of HELP.matchAll(/(?:bake|\|) ([a-z][a-z-]*)/g)) names.add(m[1])
  return names
}

test('A9: every command name is unique and HELP lists exactly the dispatched commands', () => {
  const names = registry.map((c) => c.name)
  assert.equal(new Set(names).size, names.length)
  const shown = helpNames()
  for (const n of names) assert.ok(shown.has(n), `HELP misses ${n}`)
  // Words after `bake ` that are not commands: subcommands shown after a command name are fine, so only the
  // word right after `bake` at the start of a usage line counts.
  const lineHeads = [...HELP.matchAll(/^ {2}bake ([a-z][a-z-]*)/gm)].map((m) => m[1])
  for (const h of lineHeads) assert.ok(names.includes(h), `HELP shows ${h}, which is not a command`)
  assert.ok(shown.has('notifier'))
  assert.ok(shown.has('dev'))
})

test('A9: bake help, -h and --help print HELP from the registry', () => {
  for (const args of [[], ['help'], ['--help'], ['adapter', 'approve', '-h']]) {
    const r = bake(args)
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.stdout, HELP.endsWith('\n') ? HELP : HELP + '\n')
  }
})

test('A9: each name in the unattended table is a registry command', () => {
  for (const n of [...HEADLESS_BAKE, ...Object.keys(HEADLESS_BAKE_SUB)]) assert.ok(findCommand(n), `${n} is not in the registry`)
})

test('F6: an unknown command exits 2, a person-only command in an unattended run exits 3, dev too', () => {
  const unknown = bake(['bogus'])
  assert.equal(unknown.status, 2)
  assert.match(unknown.stderr, /unknown command "bogus"/)
  for (const args of [['dev'], ['add', 'x'], ['task', 'new', 'x']]) {
    const r = bake(args, { env: { BAKE_HEADLESS: '1' } })
    assert.equal(r.status, 3, `${args.join(' ')}: ${r.stderr}`)
    assert.match(r.stderr, new RegExp(`bake ${args[0]} is for the person, not an unattended run`))
  }
})

test('D13: parsing uses the union of the registry booleans', () => {
  const union = new Set(registry.flatMap((c) => c.booleans))
  for (const f of ['dry-run', 'all', 'long', 'holdout', 'no-launch', 'force', 'no-agent', 'purge', 'verify', 'unattended', 'drop', 'apply', 'proposals', 'terminal', 'layout']) {
    assert.ok(union.has(f), f)
  }
  // `--all` is not tasks' own flag; it stays boolean for it as before.
  assert.deepEqual(parseArgs(['--all', 'x'], booleansFor(findCommand('tasks')!))._, ['x'])
  // task docs reads --json as a boolean.
  assert.deepEqual(parseArgs(['docs', '--json', 'id'], booleansFor(findCommand('task')!))._, ['docs', 'id'])
})

test('D17 (O7): --boundary is boolean, --baseline is gone, note --json takes a value', () => {
  const gates = parseArgs(['check', 'spec-review', '--boundary', 'some text'], booleansFor(findCommand('gates')!))
  assert.equal(gates.flags.boundary, true)
  assert.deepEqual(gates._, ['check', 'spec-review', 'some text'])
  assert.ok(!registry.some((c) => booleansFor(c).includes('baseline')))
  const n = parseArgs(['--json', 'draft.json', '--dry-run'], booleansFor(findCommand('note')!))
  assert.equal(n.flags.json, 'draft.json')
  assert.equal(n.flags['dry-run'], true)
  assert.deepEqual(parseArgs(['--json', '-'], booleansFor(findCommand('note')!)).flags.json, '-')
})

test('D17 (O7): bake note --json <file> reads the file, --json - still reads stdin', () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-note-')))
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo)
  spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: repo })
  spawnSync('git', ['remote', 'add', 'origin', 'https://github.com/me/tool.git'], { cwd: repo })
  const draft = JSON.stringify({ target: 'implementer', severity: 'minor', produced: 'from-file-a', corrected_to: 'b', reason: 'c' })
  const file = path.join(dir, 'draft.json')
  fs.writeFileSync(file, draft)
  const fromFile = bake(['note', '--json', file, '--dry-run'], { cwd: repo, input: '' })
  assert.equal(fromFile.status, 0, fromFile.stderr)
  assert.match(fromFile.stdout, /from-file-a/)
  const fromStdin = bake(['note', '--dry-run', '--json', '-'], { cwd: repo, input: draft.replace('from-file-a', 'from-stdin-a') })
  assert.equal(fromStdin.status, 0, fromStdin.stderr)
  assert.match(fromStdin.stdout, /from-stdin-a/)
})

// D16: a usage error prints the command's own `usage` (indent taken off, as HELP shows it) and keeps exit 1.
test('D16: a usage error prints the usage of its command from the registry', () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-usage-')))
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo)
  spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: repo })
  spawnSync('git', ['remote', 'add', 'origin', 'https://github.com/me/tool.git'], { cwd: repo })
  const cases: string[][] = [
    ['adapter', 'bogus'],
    ['inbox', 'bogus'],
    ['answer'],
    ['open'],
    ['retro', 'bogus'],
    ['gates', 'bogus'],
    ['case', 'bogus'],
    ['improve', 'bogus'],
    ['notifier', 'bogus'],
    ['spec', 'bogus'],
    ['task', 'bogus'],
    ['add'],
    ['run-task'],
    ['retry'],
  ]
  for (const args of cases) {
    const c = findCommand(args[0])!
    const r = bake(args, { cwd: repo })
    assert.equal(r.status, 1, `${args.join(' ')}: ${r.stderr}`)
    const usage = HELP.split('\n')
      .filter((l) => usageText(c).split('\n').some((u) => u.trim() === l.trim()))
      .map((l) => l.slice(2))
      .join('\n')
    assert.ok(usage, `${args[0]}: usage not in HELP`)
    assert.equal(r.stderr, usage + '\n', args.join(' '))
  }
})

test('D127: help marks the commands that cost money, and a costly call stops without --spend before it runs claude', () => {
  assert.match(HELP, /\[\$\] runs claude and costs money/)
  const marked = registry.filter((c) => c.spends).map((c) => c.name).sort()
  assert.deepEqual(marked, ['eval', 'improve', 'retry', 'run-task', 'tick'])
  for (const name of marked) assert.ok(HELP.split('\n').some((l) => l.startsWith(`  bake ${name}`) && l.endsWith(' [$]')), name)
  assert.equal(HELP.split('\n').filter((l) => l.endsWith(' [$]')).length, marked.length)
  // A fake claude that leaves a mark: it must not run without --spend.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-spend-'))
  const mark = path.join(dir, 'ran')
  const fake = path.join(dir, 'claude')
  fs.writeFileSync(fake, `#!/bin/sh\ntouch ${mark}\nexit 0\n`, { mode: 0o755 })
  const env = { BAKE_CLAUDE_BIN: fake }
  for (const args of [['eval'], ['eval', '--holdout'], ['improve', 'evaluate', 'x'], ['improve', 'propose']]) {
    const r = bake(args, { env })
    assert.equal(r.status, 4, `${args.join(' ')}: ${r.stderr}`)
    assert.match(r.stderr, new RegExp(`^bake ${args[0]} costs money: .+\\. Run it again with --spend\\.`))
    assert.equal(fs.existsSync(mark), false, args.join(' '))
  }
  // Free calls of a marked command are not stopped.
  assert.equal(bake(['improve', 'list'], { env }).status, 0)
  assert.notEqual(bake(['improve', 'propose', '--from-file', path.join(dir, 'none.json')], { env }).status, 4)
  // --spend lets it run.
  const ran = bake(['eval', '--spend'], { env })
  assert.notEqual(ran.status, 4, ran.stderr)
  // tick is marked but never asks: launchd runs it.
  assert.notEqual(bake(['tick'], { env }).status, 4)
})
