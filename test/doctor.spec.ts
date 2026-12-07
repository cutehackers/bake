// bake doctor output: version first, aligned labels, paths under the home folder shortened to ~.
// The skills read `no adapter: /bake` from it, so that text stays.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { candidateOnlyDirs, doctorText, layoutMissingNote } from '../lib/node/commands/diag.ts'

const ROOT = path.resolve(import.meta.dirname, '..')

test('doctor text: version first, two groups, aligned labels, ~ paths', () => {
  const text = doctorText(
    {
      version: '0.3.0',
      root: '/Users/me/.claude/plugins/cache/bake/bake/0.3.0',
      home: '/Users/me/.bake',
      writable: true,
      node: 'v26.10.0',
      launcher: '/Users/me/.bake/bin/bake',
      project: 'my-app',
      adapter: null,
      skill: 'bake',
      remote: 'git@github.com:acme/my-app.git',
      launchd: 'loaded',
      specs: '/Users/me/work/my-app/docs/specs',
    },
    '/Users/me',
  )
  assert.equal(
    text,
    [
      'bake 0.3.0',
      '',
      '  plugin     ~/.claude/plugins/cache/bake/bake/0.3.0',
      '  data       ~/.bake (writable)',
      '  node       v26.10.0',
      '  setup      done (~/.bake/bin/bake)',
      '',
      '  project    my-app (no adapter: /bake)',
      '  skill      bake',
      '  remote     git@github.com:acme/my-app.git',
      '  launchd    loaded',
      '  specs      ~/work/my-app/docs/specs',
    ].join('\n'),
  )
})

test('doctor text: problems and an adapter keep their wording', () => {
  const text = doctorText(
    {
      version: '0.3.0',
      root: '/opt/bake',
      home: '/data/bake',
      writable: false,
      node: 'v26.10.0',
      launcher: null,
      project: 'my-app',
      adapter: 'my-app.json',
      skill: 'flow',
      remote: null,
      launchd: 'n/a',
      specs: '/data/bake/my-app/specs',
    },
    '/Users/me',
  )
  assert.match(text, /^ {2}data {7}\/data\/bake \(NOT writable\)$/m)
  assert.match(text, /^ {2}setup {6}not yet: run \/bake-setup or bake setup$/m)
  assert.match(text, /^ {2}project {4}my-app \(adapter my-app\.json\)$/m)
  assert.match(text, /^ {2}remote {5}none$/m)
  // A path that only starts with the home folder's name is not shortened.
  assert.equal(doctorText({ version: '1', root: '/Users/meow/x', home: '/Users/me', writable: true, node: 'v', launcher: null, project: 'p', adapter: null, skill: 'bake', remote: null, launchd: 'n/a', specs: '/Users/me' }, '/Users/me').split('\n')[2], '  plugin     /Users/meow/x')
})

// D66: a project skill other than bake makes the last line a delegation instruction that SKILL.md section 0 reads.
const base = { version: '1', root: '/opt/bake', home: '/data/bake', writable: true, node: 'v', launcher: null, project: 'p', adapter: 'p.json', remote: null, launchd: 'n/a', specs: '/data/bake/p/specs' }

test('doctor text: a project skill adds the delegation line last', () => {
  const lines = doctorText({ ...base, skill: 'x' }, '/Users/me').split('\n')
  assert.equal(lines.at(-1), '→ 이 저장소는 /x 흐름으로 진행한다. bake 절차를 쓰지 않는다.')
  // The other lines are the same as without a project skill.
  const plain = doctorText({ ...base, skill: 'bake' }, '/Users/me').split('\n')
  assert.deepEqual(lines.slice(0, -1).map((l) => l.replace(/^ {2}skill {6}x$/, '  skill      bake')), plain)
})

test('doctor text: no delegation line when the skill is bake or there is no adapter', () => {
  for (const d of [{ ...base, skill: 'bake' }, { ...base, adapter: null, skill: 'bake' }]) {
    const text = doctorText(d, '/Users/me')
    assert.doesNotMatch(text, /→/)
    assert.equal(text.split('\n').at(-1), '  specs      /data/bake/p/specs')
  }
  assert.match(doctorText({ ...base, adapter: null, skill: 'bake' }, '/Users/me'), /no adapter: \/bake/)
})

test('bake doctor prints the plugin version on its first line', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-doctor-'))
  const r = spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'doctor'], { cwd: home, encoding: 'utf8', env: { ...process.env, BAKE_HOME: home } })
  assert.equal(r.status, 0, r.stderr)
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).version
  assert.equal(r.stdout.split('\n')[0], `bake ${version}`)
  assert.match(r.stdout, /no adapter: \/bake/)
})

// D77: the enabled line. Without the new fields the output is unchanged (tests above).
const baseInfo = { version: '0.7.2', root: '/opt/bake', home: '/data/bake', writable: true, node: 'v26', launcher: '/data/bake/bin/bake', project: 'p', adapter: 'p.json', skill: 'bake', remote: null, launchd: 'n/a', specs: '/data/bake/p/specs' }

test('doctor text: enabled line says where bake is turned on or off', () => {
  const yes = doctorText({ ...baseInfo, enable: { enabled: true, layer: 'user' } }, '/Users/me')
  assert.match(yes, /^ {2}enabled {4}yes \(user\)$/m)
  assert.doesNotMatch(yes, /^ {2}fix /m)
  const unset = doctorText({ ...baseInfo, enable: { enabled: null, layer: null } }, '/Users/me')
  assert.match(unset, /^ {2}enabled {4}unset/m)
  const no = doctorText({ ...baseInfo, enable: { enabled: false, layer: 'project' } }, '/Users/me')
  assert.match(no, /^ {2}enabled {4}NO: project settings turn off bake@bake$/m)
  assert.match(no, /^ {2}fix {8}claude plugin enable bake@bake --scope local$/m)
})

test('doctor text: worktrees line only when the local file is not copied, and the delegate line stays last', () => {
  const t = doctorText({ ...baseInfo, skill: 'team-flow', enable: { enabled: true, layer: 'local' }, worktreeIncludeMissing: true }, '/Users/me').split('\n')
  assert.match(t.join('\n'), /^ {2}worktrees {2}\.worktreeinclude does not list \.claude\/settings\.local\.json/m)
  assert.match(t[t.length - 1], /^→ /)
  const none = doctorText({ ...baseInfo, enable: { enabled: true, layer: 'local' }, worktreeIncludeMissing: false }, '/Users/me')
  assert.doesNotMatch(none, /worktrees/)
})

// spec 2026-11-24 A9 (D8, F3): a skill adapter with neither `layout` nor `artifacts` gives the pane no spec documents.
// doctor says so in one adapter line and points to `bake adapter infer`.
const LAYOUT_NOTE = /^adapter: .*pane.*spec.*bake adapter infer/m

test('A9: doctor warns once when a skill adapter has no layout and no artifacts', () => {
  const notes = layoutMissingNote({ skill: 'x' })
  assert.equal(notes.length, 1)
  assert.match(notes[0], LAYOUT_NOTE)
  // The line names no skill: core does not know project skills (D14).
  assert.doesNotMatch(notes[0], /\/x\b|\bx\b/)
  const text = doctorText({ ...base, skill: 'x', adapterNotes: notes }, '/Users/me')
  assert.equal(text.split('\n').filter((l) => LAYOUT_NOTE.test(l)).length, 1)
  // The delegation line stays last.
  assert.match(text.split('\n').at(-1) ?? '', /^→ /)
})

test('A9: no layout warning with layout, with artifacts, without a skill, or without an adapter', () => {
  assert.deepEqual(layoutMissingNote({ skill: 'x', layout: { spec: 'docs/specs/{id}/spec.md' } }), [])
  assert.deepEqual(layoutMissingNote({ skill: 'x', artifacts: { spec: '^plans/[^/]+\\.md$' } }), [])
  assert.deepEqual(layoutMissingNote({}), [])
  assert.deepEqual(layoutMissingNote(null), [])
})

test('A9: bake doctor prints the layout warning for the selected skill adapter only when it lacks layout and artifacts', () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-doctor-layout-')))
  const home = path.join(dir, 'user')
  const bakeHome = path.join(home, '.bake')
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo, { recursive: true })
  fs.mkdirSync(path.join(bakeHome, 'adapters'), { recursive: true })
  spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: repo })
  spawnSync('git', ['remote', 'add', 'origin', 'https://github.com/me/tool.git'], { cwd: repo })
  const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/adapters/team-app.json'), 'utf8'))
  const adapter = { ...fixture, project: 'tool', match: { remote: 'github.com/me/tool' } }
  delete adapter.layout
  delete adapter.artifacts
  delete adapter.specs_dir
  const write = (a: unknown) => fs.writeFileSync(path.join(bakeHome, 'adapters', 'tool.json'), JSON.stringify(a, null, 2))
  const doctorRun = () => {
    const env: Record<string, string | undefined> = { ...process.env, HOME: home, BAKE_HOME: bakeHome, BAKE_NO_NOTIFY: '1', BAKE_NO_LAUNCHCTL: '1' }
    delete env.BAKE_ADAPTERS_DIR
    const r = spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'doctor'], { cwd: repo, encoding: 'utf8', env: env as NodeJS.ProcessEnv })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  }
  write(adapter)
  assert.match(doctorRun(), LAYOUT_NOTE)
  write({ ...adapter, layout: { spec: 'docs/specs/{id}/spec.md' } })
  assert.doesNotMatch(doctorRun(), LAYOUT_NOTE)
})

test('D123: doctor lists folders without an adapter that hold only candidates.jsonl, and deletes nothing', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-doctor-'))
  const mk = (dir: string, files: string[]) => {
    fs.mkdirSync(path.join(home, dir), { recursive: true })
    for (const f of files) fs.writeFileSync(path.join(home, dir, f), '{}\n')
  }
  mk('adapters', ['app.json'])
  mk('app', ['candidates.jsonl'])
  mk('scratch', ['candidates.jsonl'])
  mk('origin', ['candidates.jsonl'])
  mk('other', ['candidates.jsonl', 'gates.jsonl'])
  mk('bin', ['bake'])
  assert.deepEqual(candidateOnlyDirs(home, ['app']), ['origin', 'scratch'])
  assert.ok(fs.existsSync(path.join(home, 'scratch', 'candidates.jsonl')))
  const text = doctorText({ version: '1', root: '/r', home, writable: true, node: 'v', launcher: null, project: 'p', adapter: null, skill: 'bake', remote: null, launchd: 'n/a', specs: '/s', leftovers: ['origin', 'scratch'] }, '/Users/me')
  assert.match(text, /후보만 쌓인 폴더 2개: origin, scratch/)
  assert.doesNotMatch(doctorText({ version: '1', root: '/r', home, writable: true, node: 'v', launcher: null, project: 'p', adapter: null, skill: 'bake', remote: null, launchd: 'n/a', specs: '/s' }, '/Users/me'), /후보만/)
})
