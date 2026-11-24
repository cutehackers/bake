// A1 (spec 2026-11-24-arch-restructure D18): check-arch catches each rule's violation in a throwaway tree.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const ARCHCHECK = path.join(ROOT, 'lib', 'node', 'archcheck.ts')

// Import lines are built here so this file's own text holds no import of a missing file.
const q = "'"
const imp = (what: string, spec: string) => `import ${what} from ${q}${spec}${q}`

function tree(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-arch-'))
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), text)
  }
  return dir
}

// A tree that keeps every rule: lib/node may use node built-ins, the pure layer imports only pure files.
const GOOD: Record<string, string> = {
  'lib/types.ts': 'export const A = 1\n',
  'lib/record/fold.ts': `${imp('{ A }', '../types.ts')}\nexport const B = A\n`,
  'lib/node/io.ts': `${imp('fs', 'node:fs')}\n${imp('{ B }', '../record/fold.ts')}\nexport const C = [fs, B]\n`,
  'bin/bake.ts': `${imp('{ C }', '../lib/node/io.ts')}\nconsole.log(C)\n`,
  'docs/images/render.ts': `${imp('{ A }', '../../lib/types.ts')}\nconsole.log(A)\n`,
  // The two probe files read the context's env names and run its git commands; lib/context.ts resolves.
  'lib/node/probe.ts': `export const e = [process.env.BAKE_HOME, process.env.HOME, process.env['BAKE_PROJECT']]\nexport const g = ['rev-parse', '--show-toplevel', '--git-common-dir', 'remote', 'get-url']\n`,
  'mod/io.ts': `export const f = ($: any) => [$.env.get('BAKE_ADAPTERS_DIR'), ['remote', 'get-url', 'origin']]\n`,
  'lib/adapter.ts': 'export function selectAdapter() { return null }\nexport function projectKey() { return "" }\n',
  'lib/context.ts': `${imp('{ projectKey, selectAdapter }', './adapter.ts')}\nexport const k = projectKey(selectAdapter())\n`,
  // A test may read env and run git as it likes; a comment may name them; a facts object is not process env.
  'test/x.spec.ts': `export const t = [process.env.BAKE_HOME, '--show-toplevel']\n`,
  'mod/tests/x.test.ts': `export const t = ($: any) => $.env.get('HOME')\n`,
  'lib/node/note.ts': `// process.env.BAKE_HOME and 'get-url' named in a comment, selectAdapter() too\nexport const n = (env: { HOME?: string }) => env.HOME\n`,
}

function runCheck(root: string) {
  const script = `import { checkArch } from ${JSON.stringify(ARCHCHECK)}\nprocess.exit(checkArch(${JSON.stringify(root)}))`
  return spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' })
}

test('A1: check-arch passes a tree that keeps the rules', () => {
  const r = runCheck(tree(GOOD))
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /^check-arch: ok \(\d+ rules, \d+ files\)/)
})

test('A1 rule pure-layer: a pure lib file importing node: is caught with its line', () => {
  const r = runCheck(tree({ ...GOOD, 'lib/record/fold.ts': `${imp('{ A }', '../types.ts')}\n${imp('path', 'node:path')}\nexport const B = [A, path]\n` }))
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.equal(r.stdout.trim(), 'lib/record/fold.ts:2: pure-layer: imports node:path (pure lib files import no node built-in, I3)')
})

test('A1 rule pure-layer: a bare node built-in and lib/node are caught too', () => {
  const r = runCheck(tree({ ...GOOD, 'lib/types.ts': `${imp('fs', 'fs')}\nexport const A = fs\n`, 'lib/view.ts': `\n\n${imp('{ C }', './node/io.ts')}\nexport const D = C\n` }))
  assert.equal(r.status, 1, r.stdout + r.stderr)
  const lines = r.stdout.trim().split('\n').sort()
  assert.deepEqual(lines, [
    'lib/types.ts:1: pure-layer: imports fs (pure lib files import no node built-in, I3)',
    'lib/view.ts:3: pure-layer: imports ./node/io.ts (pure lib files import nothing from lib/node, I3)',
  ])
})

test('A1 rule import-exists: a relative import of a missing file is caught, docs/images included', () => {
  const r = runCheck(tree({ ...GOOD, 'docs/images/render.ts': `${imp('{ A }', '../../lib/types.ts')}\n${imp('{ Z }', '../../lib/render.ts')}\nconsole.log(A, Z)\n` }))
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.equal(r.stdout.trim(), 'docs/images/render.ts:2: import-exists: ../../lib/render.ts is not a file')
})

test('A1 rule import-exists: multi-line, export-from, side-effect and dynamic imports are read', () => {
  const multi = `import {\n  A,\n} from ${q}./gone1.ts${q}\nexport { B } from ${q}./gone2.ts${q}\nimport ${q}./gone3.ts${q}\nconst m = await import(${q}./gone4.ts${q})\nexport const X = [A, m]\n`
  const r = runCheck(tree({ ...GOOD, 'hooks/x.ts': multi }))
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.deepEqual(r.stdout.trim().split('\n'), [
    'hooks/x.ts:3: import-exists: ./gone1.ts is not a file',
    'hooks/x.ts:4: import-exists: ./gone2.ts is not a file',
    'hooks/x.ts:5: import-exists: ./gone3.ts is not a file',
    'hooks/x.ts:6: import-exists: ./gone4.ts is not a file',
  ])
})

test('A1 rule context-probe: context env reads outside the probe files are caught with their line', () => {
  const r = runCheck(
    tree({
      ...GOOD,
      'hooks/h.ts': `export const a = 1\nexport const b = process.env.BAKE_PROJECT\nexport const c = process.env['BAKE_HOME'] ?? process.env.HOME\n`,
      'mod/view.ts': `\nexport const v = ($: any) => $.env.get("BAKE_ADAPTERS_DIR")\n`,
    }),
  )
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.deepEqual(r.stdout.trim().split('\n'), [
    'hooks/h.ts:2: context-probe: reads BAKE_PROJECT from the environment (only lib/node/probe.ts and mod/io.ts read it, I2)',
    'hooks/h.ts:3: context-probe: reads BAKE_HOME, HOME from the environment (only lib/node/probe.ts and mod/io.ts read it, I2)',
    'mod/view.ts:2: context-probe: reads BAKE_ADAPTERS_DIR from the environment (only lib/node/probe.ts and mod/io.ts read it, I2)',
  ])
})

test('A1 rule context-probe: context git commands outside the probe files are caught with their line', () => {
  const r = runCheck(
    tree({
      ...GOOD,
      'lib/node/repo.ts': `export const g = (git: any) => [\n  git('rev-parse', '--show-toplevel'),\n  git('rev-parse', '--path-format=absolute', "--git-common-dir"),\n  git('remote', 'get-url', 'origin'),\n]\n`,
    }),
  )
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.deepEqual(r.stdout.trim().split('\n'), [
    'lib/node/repo.ts:2: context-probe: runs git --show-toplevel (only lib/node/probe.ts and mod/io.ts run it, I2)',
    'lib/node/repo.ts:3: context-probe: runs git --git-common-dir (only lib/node/probe.ts and mod/io.ts run it, I2)',
    'lib/node/repo.ts:4: context-probe: runs git remote get-url (only lib/node/probe.ts and mod/io.ts run it, I2)',
  ])
})

test('A1 rule context-probe: selectAdapter, projectKey and pickRepo outside lib/context.ts are caught', () => {
  const r = runCheck(
    tree({
      ...GOOD,
      'lib/node/project.ts': `${imp('{\n  projectKey,\n  selectAdapter,\n}', '../adapter.ts')}\nexport const k = projectKey(selectAdapter())\n`,
      'lib/docs.ts': `export const r = pickRepo(['/a'])\n`,
    }),
  )
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.deepEqual(r.stdout.trim().split('\n'), [
    'lib/docs.ts:1: context-probe: calls pickRepo (only resolveContext in lib/context.ts resolves the context, I1)',
    'lib/node/project.ts:2: context-probe: imports projectKey (only resolveContext in lib/context.ts resolves the context, I1)',
    'lib/node/project.ts:3: context-probe: imports selectAdapter (only resolveContext in lib/context.ts resolves the context, I1)',
    'lib/node/project.ts:5: context-probe: calls projectKey (only resolveContext in lib/context.ts resolves the context, I1)',
    'lib/node/project.ts:5: context-probe: calls selectAdapter (only resolveContext in lib/context.ts resolves the context, I1)',
  ])
})

test('A1 rule record-events: raw event readers imported outside lib/record and lib/node/tasks.ts are caught', () => {
  const r = runCheck(
    tree({
      ...GOOD,
      'lib/record/status.ts': `${imp('{ afterRetry }', './fold.ts')}\nexport const s = afterRetry\n`,
      'lib/node/tasks.ts': `${imp('{ parseEvents }', '../record/fold.ts')}\nexport const f = 'tasks/T1/events.jsonl'\nexport const p = parseEvents\n`,
      'lib/node/pane.ts': `\n${imp('{\n  isAuto,\n  parseEvents,\n}', '../record/fold.ts')}\nexport const p = parseEvents\n`,
      'mod/floor.ts': `export { afterRetry } from ${q}../lib/record/fold.ts${q}\n`,
      'hooks/h.ts': `${imp('* as fold', '../lib/record/fold.ts')}\nexport const e = fold.parseEvents('')\n`,
    }),
  )
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.deepEqual(r.stdout.trim().split('\n'), [
    'hooks/h.ts:2: record-events: uses parseEvents (only lib/record and lib/node/tasks.ts read raw task events, I4)',
    'lib/node/pane.ts:4: record-events: imports parseEvents (only lib/record and lib/node/tasks.ts read raw task events, I4)',
    'mod/floor.ts:1: record-events: imports afterRetry (only lib/record and lib/node/tasks.ts read raw task events, I4)',
  ])
})

test('A1 rule record-events: the record file name outside lib/record/files.ts and lib/node/tasks.ts is caught', () => {
  const r = runCheck(
    tree({
      ...GOOD,
      'lib/record/files.ts': `export const RECORD_FILE = 'events.jsonl'\n`,
      'lib/node/old.ts': `// events.jsonl named in a comment\nexport const f = (dir: string) => dir + "/events.jsonl"\n`,
      'mod/tests/x.test.ts': `export const t = '/h/p/tasks/T1/events.jsonl'\n`,
    }),
  )
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.equal(r.stdout.trim(), 'lib/node/old.ts:2: record-events: names events.jsonl (only lib/record/files.ts and lib/node/tasks.ts name the task record file, I4)')
})

test('A1 rule layer-direction: lib/record importing lib/view or lib/draw is caught', () => {
  const r = runCheck(
    tree({
      ...GOOD,
      'lib/view/pane.ts': 'export const V = 1\n',
      'lib/draw/term.ts': 'export const T = 1\n',
      'lib/record/fold.ts': `${imp('{ A }', '../types.ts')}\n${imp('{ V }', '../view/pane.ts')}\n${imp('type { T }', '../draw/term.ts')}\nexport const B = [A, V]\n`,
      'lib/node/io.ts': `${imp('fs', 'node:fs')}\n${imp('{ B }', '../record/fold.ts')}\n${imp('{ V }', '../view/pane.ts')}\nexport const C = [fs, B, V]\n`,
    }),
  )
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.deepEqual(r.stdout.trim().split('\n'), [
    'lib/record/fold.ts:2: layer-direction: imports ../view/pane.ts (lib/record imports nothing from lib/view or lib/draw, I5)',
    'lib/record/fold.ts:3: layer-direction: imports ../draw/term.ts (lib/record imports nothing from lib/view or lib/draw, I5)',
  ])
})

// lib/view reads the record and builds models; lib/draw reads only those models and its own folder.
const VIEW_DRAW: Record<string, string> = {
  'lib/view/pane.ts': `${imp('{ B }', '../record/fold.ts')}\n${imp('{ A }', '../types.ts')}\nexport const V = [A, B]\n`,
  'lib/draw/chip.ts': 'export const K = 1\n',
  'lib/draw/term.ts': `${imp('type { V }', '../view/pane.ts')}\n${imp('{ K }', './chip.ts')}\nexport const T = (v: typeof V) => [v, K]\n`,
}

test('A1 rule layer-direction: lib/view importing lib/draw only from lib/view and its own folder passes', () => {
  const r = runCheck(tree({ ...GOOD, ...VIEW_DRAW }))
  assert.equal(r.status, 0, r.stdout + r.stderr)
})

test('A1 rule layer-direction: lib/view importing lib/draw is caught', () => {
  const r = runCheck(tree({ ...GOOD, ...VIEW_DRAW, 'lib/view/floor.ts': `${imp('{ V }', './pane.ts')}\n\n${imp('{ T }', '../draw/term.ts')}\nexport const F = [V, T]\n` }))
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.equal(r.stdout.trim(), 'lib/view/floor.ts:3: layer-direction: imports ../draw/term.ts (lib/view imports nothing from lib/draw, I5)')
})

test('A1 rule layer-direction: lib/draw importing outside lib/view and lib/draw is caught', () => {
  const r = runCheck(
    tree({
      ...GOOD,
      ...VIEW_DRAW,
      'lib/draw/svg.ts': `${imp('{ T }', './term.ts')}\n${imp('{ B }', '../record/fold.ts')}\n${imp('type { A }', '../types.ts')}\n${imp('x', 'some-pkg')}\nexport const S = [T, B, x]\n`,
    }),
  )
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.deepEqual(r.stdout.trim().split('\n'), [
    'lib/draw/svg.ts:2: layer-direction: imports ../record/fold.ts (lib/draw imports only lib/view and lib/draw, I5)',
    'lib/draw/svg.ts:3: layer-direction: imports ../types.ts (lib/draw imports only lib/view and lib/draw, I5)',
    'lib/draw/svg.ts:4: layer-direction: imports some-pkg (lib/draw imports only lib/view and lib/draw, I5)',
  ])
})

// The mod split: io.ts calls $.fs and $.process, effects.ts calls $.ui, state.ts holds no module-level let and
// compares no mtime (null checks are not comparisons), tests may do as they like.
const MOD: Record<string, string> = {
  'mod/io.ts': `export const f = async ($: any) => [(await $.fs.stat('/x')).mtimeMs, await $.process.run(['git', 'remote', 'get-url', 'origin'])]\n`,
  'mod/effects.ts': `export const perform = ($: any) => $.ui.invalidate('ui.render')\n`,
  'mod/state.ts': [
    'export function reduce(s: { n: number }, m: { mtime: number | null }) {',
    '  let n = s.n',
    '  if (m.mtime === null) return s',
    '  for (let i = 0; i < 2; i++) n += i',
    '  const t = `${(() => { let k = 1; return k })()}`',
    '  return { n, t, cache: null as unknown as Map<string, MtimeCache<number>> }',
    '}',
    'type MtimeCache<T> = T',
    'export const g = (x: number) => x',
    '',
  ].join('\n'),
  'mod/tests/x.test.ts': `let calls = 0\nexport const t = ($: any) => [$.fs.read('/x'), $.ui.toast('t'), calls, (s: any) => s.mtime < 3]\n`,
}

test('A1 rule mod-split: a mod tree that keeps the split passes', () => {
  const r = runCheck(tree({ ...GOOD, ...MOD }))
  assert.equal(r.status, 0, r.stdout + r.stderr)
})

test('A1 rule mod-split: $.fs and $.process outside mod/io.ts and $.ui outside mod/effects.ts are caught', () => {
  const r = runCheck(
    tree({
      ...GOOD,
      ...MOD,
      'mod/view.ts': `export const v = async ($: any) => [\n  await $.fs.read('/x'),\n  $.process.run(['open', '/x']),\n  $?.ui.toast('t'),\n  $['fs'],\n]\n// $.fs named in a comment\n`,
      'mod/io.ts': `export const f = ($: any) => [$.fs, $.process, $.ui.copy({ text: '' })]\n`,
    }),
  )
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.deepEqual(r.stdout.trim().split('\n'), [
    'mod/io.ts:1: mod-split: uses $.ui (only mod/effects.ts calls $.ui, I6)',
    'mod/view.ts:2: mod-split: uses $.fs (only mod/io.ts calls $.fs and $.process, I8)',
    'mod/view.ts:3: mod-split: uses $.process (only mod/io.ts calls $.fs and $.process, I8)',
    'mod/view.ts:4: mod-split: uses $.ui (only mod/effects.ts calls $.ui, I6)',
    'mod/view.ts:5: mod-split: uses $.fs (only mod/io.ts calls $.fs and $.process, I8)',
  ])
})

test('A1 rule mod-split: module-level let and var in mod are caught, nested ones pass', () => {
  const r = runCheck(
    tree({
      ...GOOD,
      ...MOD,
      'mod/register.ts': `const a = '{'\nlet pane: string | null = null\nexport let count = 0\nfunction f() {\n  let inner = 1\n  return inner\n}\nvar old = f()\nexport const x = [a, pane, count, old]\n`,
    }),
  )
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.deepEqual(r.stdout.trim().split('\n'), [
    'mod/register.ts:2: mod-split: declares module-level let (mod state is one State value, I6)',
    'mod/register.ts:3: mod-split: declares module-level let (mod state is one State value, I6)',
    'mod/register.ts:8: mod-split: declares module-level var (mod state is one State value, I6)',
  ])
})

test('A1 rule mod-split: mtime comparisons and mtimeMs outside mod/io.ts are caught', () => {
  const r = runCheck(
    tree({
      ...GOOD,
      ...MOD,
      'mod/state.ts': [
        'export function step(s: { taskMtime: number }, m: { mtime: number | null }, st: any) {',
        '  if (m.mtime === null) return s',
        '  if (m.mtime !== s.taskMtime) return s',
        '  if (s.taskMtime < m.mtime) return s',
        '  const ok = (x: number) => x',
        '  return [ok(m.mtime), st.mtimeMs]',
        '}',
        '',
      ].join('\n'),
    }),
  )
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.deepEqual(r.stdout.trim().split('\n'), [
    'mod/state.ts:3: mod-split: compares an mtime (only lib/io.ts MtimeCache decides a read by mtime, I8)',
    'mod/state.ts:4: mod-split: compares an mtime (only lib/io.ts MtimeCache decides a read by mtime, I8)',
    'mod/state.ts:6: mod-split: reads mtimeMs (only mod/io.ts stats files, I8)',
  ])
})

// The command registry: command files export their commands, index.ts collects them, bin/bake.ts only asks it.
const COMMANDS: Record<string, string> = {
  'lib/node/commands/types.ts': 'export interface Command { name: string }\n',
  'lib/node/commands/task.ts': `${imp('type { Command }', './types.ts')}\nexport const commands: Command[] = [{ name: 'task' }, { name: "tasks" }]\n`,
  'lib/node/commands/index.ts': `${imp('* as task', './task.ts')}\nexport const registry = [...task.commands]\n`,
  'bin/bake.ts': `${imp('{ registry }', '../lib/node/commands/index.ts')}\nconst cmd = process.argv[2]\nif (cmd === '--help') console.log(registry.find((c) => c.name === cmd), { command: 1, task_id: 2 })\n`,
}

test('A1 rule commands: a registry that bin/bake.ts only asks passes', () => {
  const r = runCheck(tree({ ...GOOD, ...COMMANDS }))
  assert.equal(r.status, 0, r.stdout + r.stderr)
})

test('A1 rule commands: a command table in bin/bake.ts is caught with its lines', () => {
  const r = runCheck(
    tree({
      ...GOOD,
      ...COMMANDS,
      'bin/bake.ts': `${imp('{ registry }', '../lib/node/commands/index.ts')}\n${imp('* as task', '../lib/node/commands/task.ts')}\n// task: named in a comment\nconst COMMANDS = {\n  task: task.commands,\n  'tasks': registry, help: 0,\n}\nconsole.log(COMMANDS)\n`,
    }),
  )
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.deepEqual(r.stdout.trim().split('\n'), [
    'bin/bake.ts:2: commands: imports ../lib/node/commands/task.ts (bin/bake.ts takes commands from the registry in lib/node/commands/index.ts, I7)',
    'bin/bake.ts:5: commands: names command task (bin/bake.ts takes commands from the registry in lib/node/commands/index.ts, I7)',
    'bin/bake.ts:6: commands: names command tasks (bin/bake.ts takes commands from the registry in lib/node/commands/index.ts, I7)',
  ])
})

test('A1 rule commands: an import cycle between two command files is caught at both imports', () => {
  const r = runCheck(
    tree({
      ...GOOD,
      ...COMMANDS,
      'lib/node/commands/a.ts': `${imp('{ B }', './b.ts')}\nexport const A = () => B\n`,
      'lib/node/commands/b.ts': `${imp('type { Command }', './types.ts')}\n${imp('{ A }', './a.ts')}\nexport const B = () => A\n`,
      'lib/node/commands/c.ts': `${imp('{ A }', './a.ts')}\nexport const C = A\n`,
    }),
  )
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.deepEqual(r.stdout.trim().split('\n'), [
    'lib/node/commands/a.ts:1: commands: imports ./b.ts in an import cycle a.ts -> b.ts -> a.ts (command files import no cycle, I7)',
    'lib/node/commands/b.ts:2: commands: imports ./a.ts in an import cycle b.ts -> a.ts -> b.ts (command files import no cycle, I7)',
  ])
})

test('A1 rule commands: a stage-numbered command file f0.ts-f4.ts is caught', () => {
  const r = runCheck(tree({ ...GOOD, ...COMMANDS, 'lib/node/commands/f2.ts': 'export const x = 1\n', 'lib/node/commands/f5.ts': 'export const y = 1\n' }))
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.equal(r.stdout.trim(), 'lib/node/commands/f2.ts:1: commands: f2.ts is a stage-numbered command file (command files are named by what they do, I7)')
})

test('A1: this checkout passes bake check-arch', () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'bin', 'bake.ts'), 'check-arch'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /^check-arch: ok/)
})

test('A1: npm run check calls check-arch', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  assert.match(pkg.scripts.check, /bin\/bake\.ts check-arch/)
})
