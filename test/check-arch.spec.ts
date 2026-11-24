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

test('A1: this checkout passes bake check-arch', () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'bin', 'bake.ts'), 'check-arch'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /^check-arch: ok/)
})

test('A1: npm run check calls check-arch', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  assert.match(pkg.scripts.check, /bin\/bake\.ts check-arch/)
})
