// D9, F7, I1: adapter `layout` places spec, task and research files; without it the old placement stays (I2).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { artifactPatterns, effectiveLayout, expandLayout, ignoredLocationFields, layoutRoots, matchLayout, templateRegex, validateLayout } from '../lib/speclayout.ts'
import { spawnSync } from 'node:child_process'
import { builtinAdapter, effectiveAdapter, validateAdapter } from '../lib/adapter.ts'
import { specFiles, specPaths } from '../lib/node/specs.ts'
import type { Adapter } from '../lib/types.ts'

const ROOT = path.resolve(import.meta.dirname, '..')

// D9's flat example. It lives only in docs and test fixtures (A10).
const FLAT = { spec: 'docs/design/specs/{id}.md', tasks: '.tasks/{id}/vs-{n}-{slug}.md' }
const FOLDER = { spec: 'docs/specs/{id}/spec.md' }
const HOME_SPECS = '/home/someone/.bake/tool/specs'

const adapter = (extra: Partial<Adapter>): Adapter => ({ ...builtinAdapter('tool'), ...extra })

test('templateRegex: anchored, literals escaped, a placeholder is one segment', () => {
  const re = new RegExp(templateRegex(FLAT.spec))
  assert.equal(templateRegex(FLAT.spec), '^docs/design/specs/[^/]+\\.md$')
  assert.ok(re.test('docs/design/specs/2026-11-12-login.md'))
  assert.ok(!re.test('docs/design/specs/a/b.md'))
  assert.ok(!re.test('x/docs/design/specs/a.md'))
  assert.ok(!re.test('docs/design/specs/a.md/more'))
  assert.ok(!re.test('docs/design/specs/aXmd'))
})

test('D9 flat example: expandLayout and matchLayout go both ways', () => {
  const spec = expandLayout(FLAT.spec, { id: '2026-11-12-login' })
  assert.equal(spec, 'docs/design/specs/2026-11-12-login.md')
  assert.deepEqual(matchLayout(FLAT.spec, spec!), { id: '2026-11-12-login' })
  const task = expandLayout(FLAT.tasks, { id: '2026-11-12-login', n: 3, slug: 'token-refresh' })
  assert.equal(task, '.tasks/2026-11-12-login/vs-3-token-refresh.md')
  assert.deepEqual(matchLayout(FLAT.tasks, task!), { id: '2026-11-12-login', n: '3', slug: 'token-refresh' })
  assert.equal(matchLayout(FLAT.tasks, '.tasks/2026-11-12-login/vs-x-token.md'), null)
  assert.equal(matchLayout(FLAT.spec, 'docs/design/specs/a/b.md'), null)
  // A value with a slash, an empty value, or a missing value does not fill a placeholder.
  assert.equal(expandLayout(FLAT.spec, { id: 'a/b' }), null)
  assert.equal(expandLayout(FLAT.spec, { id: '' }), null)
  assert.equal(expandLayout(FLAT.tasks, { id: 'x', n: 1 }), null)
})

test('D9 folder layout: tasks and research default to the spec folder, both ways', () => {
  const l = effectiveLayout(adapter({ layout: FOLDER }), HOME_SPECS)
  assert.equal(l.source, 'layout')
  assert.equal(l.spec, 'docs/specs/{id}/spec.md')
  assert.equal(l.tasks, 'docs/specs/{id}/tasks/{n}-{slug}.md')
  assert.equal(l.research, 'docs/specs/{id}/research/{topic}.md')
  const task = expandLayout(l.tasks!, { id: '2026-11-12-x', n: 2, slug: 'cli' })
  assert.equal(task, 'docs/specs/2026-11-12-x/tasks/2-cli.md')
  assert.deepEqual(matchLayout(l.tasks!, task!), { id: '2026-11-12-x', n: '2', slug: 'cli' })
  const r = expandLayout(l.research!, { id: '2026-11-12-x', topic: 'facts' })
  assert.deepEqual(matchLayout(l.research!, r!), { id: '2026-11-12-x', topic: 'facts' })
})

test('D9: a flat spec has no default tasks or research; given ones are kept', () => {
  const flat = effectiveLayout(adapter({ layout: { spec: FLAT.spec } }), HOME_SPECS)
  assert.equal(flat.tasks, undefined)
  assert.equal(flat.research, undefined)
  const both = effectiveLayout(adapter({ layout: { ...FOLDER, tasks: '.tasks/{id}/{n}.md', named: { main: 'docs/SPEC.md' } } }), HOME_SPECS)
  assert.equal(both.tasks, '.tasks/{id}/{n}.md')
  assert.equal(both.research, 'docs/specs/{id}/research/{topic}.md')
  assert.deepEqual(both.named, { main: 'docs/SPEC.md' })
})

test('A18: without layout, specs_dir gives the folder layout and nothing gives $BAKE_HOME/<project>/specs/', () => {
  const dir = effectiveLayout(adapter({ specs_dir: 'docs/specs' }), HOME_SPECS)
  assert.deepEqual(dir, { source: 'specs_dir', spec: 'docs/specs/{id}/spec.md', tasks: 'docs/specs/{id}/tasks/{n}-{slug}.md', research: 'docs/specs/{id}/research/{topic}.md' })
  const trailing = effectiveLayout(adapter({ specs_dir: 'docs/specs/' }), HOME_SPECS)
  assert.equal(trailing.spec, 'docs/specs/{id}/spec.md')
  const home = effectiveLayout(adapter({}), HOME_SPECS)
  assert.deepEqual(home, { source: 'home', spec: `${HOME_SPECS}/{id}/spec.md`, tasks: `${HOME_SPECS}/{id}/tasks/{n}-{slug}.md`, research: `${HOME_SPECS}/{id}/research/{topic}.md` })
})

test('D9: layout wins over specs_dir and artifacts', () => {
  const a = adapter({ skill: 'team-flow', layout: { spec: FLAT.spec }, specs_dir: 'docs/specs', artifacts: { spec: '^old/.*\\.md$', tasks: '^old-tasks/' } })
  assert.equal(effectiveLayout(a, HOME_SPECS).spec, FLAT.spec)
  assert.deepEqual(artifactPatterns(a), { spec: templateRegex(FLAT.spec) })
  const withTasks = adapter({ skill: 'team-flow', layout: FLAT, artifacts: { spec: '^old/' } })
  assert.deepEqual(artifactPatterns(withTasks), { spec: templateRegex(FLAT.spec), tasks: templateRegex(FLAT.tasks) })
})

test('A18: without layout the artifact patterns are the adapter regexes as written', () => {
  const art = { spec: '^docs/x/.*\\.md$', tasks: '^\\.t/' }
  assert.deepEqual(artifactPatterns(adapter({ artifacts: art })), art)
  assert.deepEqual(artifactPatterns(adapter({ specs_dir: 'docs/specs' })), {})
  assert.deepEqual(artifactPatterns(adapter({})), {})
})

test('D9: an adapter with a valid layout passes validation, with or without old fields', () => {
  for (const layout of [FLAT, FOLDER, { ...FOLDER, research: 'notes/{id}/{topic}.md', named: { main: 'docs/SPEC.md' } }]) {
    assert.deepEqual(validateAdapter(adapter({ layout })), [], JSON.stringify(layout))
  }
  assert.deepEqual(validateAdapter(adapter({ layout: FLAT, specs_dir: 'docs/specs', artifacts: { spec: '^x', tasks: '^y' } })), [])
})

test('F7: each bad template is a validation error with the field path and a reason', () => {
  const errs = (layout: unknown) => validateAdapter({ ...builtinAdapter('tool'), layout } as unknown as Adapter)
  const one = (layout: unknown, p: string, reason: RegExp) => {
    const e = errs(layout)
    assert.equal(e.length, 1, JSON.stringify(e))
    assert.equal(e[0].path, p)
    assert.match(e[0].message, reason)
  }
  // Missing required placeholders.
  one({ spec: 'docs/specs/spec.md' }, 'layout.spec', /\{id\}/)
  one({ spec: FLAT.spec, tasks: '.tasks/{id}/vs-{slug}.md' }, 'layout.tasks', /\{n\}/)
  one({ spec: FLAT.spec, tasks: '.tasks/vs-{n}.md' }, 'layout.tasks', /\{id\}/)
  one({ spec: FLAT.spec, research: 'notes/{id}/facts.md' }, 'layout.research', /\{topic\}/)
  // {n}, {slug}, {topic} outside the last segment.
  one({ spec: FLAT.spec, tasks: '.tasks/{id}-{n}/{slug}.md' }, 'layout.tasks', /last segment/)
  one({ spec: FLAT.spec, research: 'notes/{topic}/{id}.md' }, 'layout.research', /last segment/)
  one({ spec: 'docs/{slug}/{id}.md' }, 'layout.spec', /last segment/)
  // Absolute paths.
  one({ spec: '/docs/specs/{id}.md' }, 'layout.spec', /absolute/)
  one({ spec: FLAT.spec, named: { main: '/docs/SPEC.md' } }, 'layout.named.main', /absolute/)
  // `..`.
  one({ spec: '../specs/{id}.md' }, 'layout.spec', /\.\./)
  one({ spec: FLAT.spec, tasks: '.tasks/{id}/../{n}.md' }, 'layout.tasks', /\.\./)
  // Shape.
  one({ tasks: FLAT.tasks }, 'layout.spec', /string/)
  one('docs/{id}.md', 'layout', /object/)
  one({ spec: 'docs/{name}/{id}.md' }, 'layout.spec', /\{name\}/)
})

function tree(files: string[], dirs: string[] = []): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-layout-'))
  for (const d of dirs) fs.mkdirSync(path.join(root, d), { recursive: true })
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true })
    fs.writeFileSync(path.join(root, f), '# x\n')
  }
  return root
}

const proj = (repo: string, extra: Partial<Adapter>, home = path.join(repo, 'home-specs')) => ({
  adapter: effectiveAdapter({ ...builtinAdapter('tool'), ...extra }, 'tool'),
  repoRoot: repo,
  cwd: repo,
  dirs: { specs: home },
})

test('specFiles: the flat layout finds specs and their task files by the templates', () => {
  const repo = tree([
    'docs/design/specs/2026-11-12-login.md',
    'docs/design/specs/2026-11-13-pay.md',
    'docs/design/specs/README.txt',
    '.tasks/2026-11-12-login/vs-2-api.md',
    '.tasks/2026-11-12-login/vs-1-db.md',
    '.tasks/2026-11-12-login/notes.md',
  ])
  const found = specFiles(proj(repo, { layout: FLAT }))
  assert.deepEqual(
    found.map((s) => s.id),
    ['2026-11-12-login', '2026-11-13-pay'],
  )
  const login = found[0]
  assert.equal(login.spec, path.join(repo, 'docs/design/specs/2026-11-12-login.md'))
  assert.deepEqual(
    login.tasks.map((t) => [t.n, t.slug, path.relative(repo, t.path)]),
    [
      [1, 'db', '.tasks/2026-11-12-login/vs-1-db.md'],
      [2, 'api', '.tasks/2026-11-12-login/vs-2-api.md'],
    ],
  )
  assert.deepEqual(login.research, [])
  assert.deepEqual(found[1].tasks, [])
  // One id only.
  assert.deepEqual(
    specFiles(proj(repo, { layout: FLAT }), '2026-11-13-pay').map((s) => s.id),
    ['2026-11-13-pay'],
  )
  assert.deepEqual(specFiles(proj(repo, { layout: FLAT }), 'nope'), [])
  // main:D119: a new spec is the .html beside the template path.
  assert.deepEqual(specPaths(proj(repo, { layout: FLAT }), '2026-11-12-login'), {
    spec: path.join(repo, 'docs/design/specs/2026-11-12-login.html'),
    specCandidates: [path.join(repo, 'docs/design/specs/2026-11-12-login.html'), path.join(repo, 'docs/design/specs/2026-11-12-login.md')],
    tasksDir: path.join(repo, '.tasks/2026-11-12-login'),
  })
})

test('specFiles: the folder layout finds spec folders, tasks and research', () => {
  const repo = tree(['docs/specs/2026-11-12-x/spec.md', 'docs/specs/2026-11-12-x/tasks/1-a.md', 'docs/specs/2026-11-12-x/tasks/10-b.md', 'docs/specs/2026-11-12-x/tasks/2-c.md', 'docs/specs/2026-11-12-x/research/facts.md'], ['docs/specs/2026-11-13-empty'])
  const found = specFiles(proj(repo, { layout: FOLDER }))
  assert.deepEqual(
    found.map((s) => s.id),
    ['2026-11-12-x', '2026-11-13-empty'],
  )
  assert.deepEqual(
    found[0].tasks.map((t) => t.n),
    [1, 2, 10],
  )
  assert.deepEqual(found[0].research, [path.join(repo, 'docs/specs/2026-11-12-x/research/facts.md')])
  // main:D119: an existing spec.md is read; a folder with no spec file names the .html one.
  assert.equal(found[0].spec, path.join(repo, 'docs/specs/2026-11-12-x/spec.md'))
  assert.equal(found[1].spec, path.join(repo, 'docs/specs/2026-11-13-empty/spec.html'))
  assert.deepEqual(specPaths(proj(repo, { layout: FOLDER }), '2026-11-12-x'), {
    spec: path.join(repo, 'docs/specs/2026-11-12-x/spec.html'),
    specCandidates: [path.join(repo, 'docs/specs/2026-11-12-x/spec.html'), path.join(repo, 'docs/specs/2026-11-12-x/spec.md')],
    tasksDir: path.join(repo, 'docs/specs/2026-11-12-x/tasks'),
    researchDir: path.join(repo, 'docs/specs/2026-11-12-x/research'),
  })
})

test('A18: specFiles without layout uses specs_dir, else $BAKE_HOME/<project>/specs/, spec ids only', () => {
  const repo = tree(['docs/specs/2026-11-12-x/spec.md', 'home-specs/2026-11-01-h/spec.md', 'home-specs/2026-11-01-h/tasks/1-a.md', 'home-specs/old-flat.md'], ['docs/specs/not-a-spec-id', 'home-specs/Other'])
  assert.deepEqual(
    specFiles(proj(repo, { specs_dir: 'docs/specs' })).map((s) => s.id),
    ['2026-11-12-x'],
  )
  const home = specFiles(proj(repo, {}))
  assert.deepEqual(
    home.map((s) => [s.id, s.tasks.length]),
    [['2026-11-01-h', 1]],
  )
  assert.equal(home[0].spec, path.join(repo, 'home-specs/2026-11-01-h/spec.md'))
  // A missing specs folder finds nothing.
  assert.deepEqual(specFiles(proj(repo, { specs_dir: 'nowhere' })), [])
})

// A10: the placement code names only the default folder layout.
test('A10: path strings in lib/speclayout.ts and lib/node/specs.ts are only spec.md, tasks/, research/', () => {
  for (const rel of ['lib/speclayout.ts', 'lib/node/specs.ts']) {
    const src = fs
      .readFileSync(path.join(ROOT, rel), 'utf8')
      .split('\n')
      // Comments and module specifiers are not placement paths.
      .map((l) => l.replace(/^\s*\/\/.*$/, '').replace(/^import .*$/, ''))
      .join('\n')
    const literals = src.match(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g) ?? []
    const tokens = literals.flatMap((s) => s.match(/[A-Za-z0-9_.-]+\/|[A-Za-z0-9_-]+\.md/g) ?? [])
    assert.deepEqual([...new Set(tokens)].filter((t) => !['spec.md', 'tasks/', 'research/'].includes(t)), [], rel)
  }
})

// --- Commands on the layout (task 4): bake spec new, mark, list, F1, bake task files ---

function repoWorld(layout: Record<string, unknown> | undefined) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-layoutcmd-')))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo, { recursive: true })
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('remote', 'add', 'origin', 'https://github.com/me/tool.git')
  fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
  fs.writeFileSync(path.join(home, 'adapters', 'tool.json'), JSON.stringify({ project: 'tool', match: { remote: 'github.com/me/tool' }, status: 'approved', stage_map: [], graph: { nodes: [], routes: [] }, ...(layout ? { layout } : {}) }))
  const bake = (...args: string[]) => {
    const env: Record<string, string | undefined> = { ...process.env, HOME: dir, BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_NO_LAUNCHCTL: '1' }
    delete env.BAKE_ADAPTERS_DIR
    delete env.BAKE_HEADLESS
    return spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: repo, encoding: 'utf8', env: env as NodeJS.ProcessEnv })
  }
  const tree = () => {
    const all: string[] = []
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.name === '.git') continue
        all.push(path.relative(dir, path.join(d, e.name)))
        if (e.isDirectory()) walk(path.join(d, e.name))
      }
    }
    walk(dir)
    return all.sort()
  }
  return { home, repo, bake, tree }
}

const today = () => new Date().toISOString().slice(0, 10)

test('A20/F6: bake spec new with a flat layout.spec makes folders only; -2 the same day; mark and list use that id', () => {
  const w = repoWorld(FLAT)
  const r = w.bake('spec', 'new', 'my-change')
  assert.equal(r.status, 0, r.stderr)
  const a = JSON.parse(r.stdout)
  const id = `${today()}-my-change`
  assert.equal(a.id, id)
  assert.equal(a.spec, path.join(w.repo, 'docs/design/specs', `${id}.html`))
  assert.equal(a.dir, path.join(w.repo, 'docs/design/specs'))
  assert.equal(a.tasks, path.join(w.repo, '.tasks', id))
  assert.equal(a.task_file, 'vs-{n}-{slug}.md')
  assert.equal('research' in a, false, 'no research template, no research key')
  assert.equal(a.brief, path.join(w.home, 'tool', 'specs', id, 'brief.md'))
  assert.equal(a.status, path.join(w.home, 'tool', 'specs', id, 'status.jsonl'))
  assert.ok(fs.statSync(a.dir).isDirectory())
  assert.ok(fs.statSync(a.tasks).isDirectory())
  assert.equal(fs.existsSync(a.spec), false, 'the specifier writes the spec file')
  const b = JSON.parse(w.bake('spec', 'new', 'my-change').stdout)
  assert.equal(b.id, `${id}-2`)
  assert.equal(b.spec, path.join(w.repo, 'docs/design/specs', `${id}-2.html`))
  // The specifier writes the file; then the layout finds the id.
  fs.writeFileSync(a.spec, '# spec\n')
  const m = w.bake('spec', 'mark', id, 'approved')
  assert.equal(m.status, 0, m.stderr)
  assert.ok(fs.existsSync(path.join(w.home, 'tool', 'specs', id, 'status.jsonl')))
  assert.match(w.bake('spec', 'list').stdout, new RegExp(`^${id}\\s+approved$`, 'm'))
  assert.notEqual(w.bake('spec', 'mark', `${today()}-nothing`, 'approved').status, 0)
})

test('spec new: the folder layout keeps its keys and adds the default task file template', () => {
  const w = repoWorld(FOLDER)
  const a = JSON.parse(w.bake('spec', 'new', 'folder one').stdout)
  assert.equal(a.dir, path.join(w.repo, 'docs/specs', a.id))
  assert.equal(a.spec, path.join(a.dir, 'spec.html'))
  assert.equal(a.research, path.join(a.dir, 'research'))
  assert.equal(a.tasks, path.join(a.dir, 'tasks'))
  assert.equal(a.task_file, '{n}-{slug}.md')
  assert.ok(fs.statSync(a.research).isDirectory())
  assert.equal(JSON.parse(w.bake('spec', 'new', 'folder one').stdout).id, `${a.id}-2`)
  assert.equal(JSON.parse(w.bake('paths').stdout).specs, path.join(w.repo, 'docs/specs'))
})

test('F1: a spec the layout does not find writes nothing, exits 1, and names the template and the invalid adapter files', () => {
  const w = repoWorld(FLAT)
  fs.writeFileSync(path.join(w.home, 'adapters', 'broken.json'), JSON.stringify({ project: 'other', status: 'approved', stage_map: [], graph: { nodes: [], routes: [] }, layout: { spec: '../x/{id}.md' } }))
  fs.writeFileSync(path.join(w.home, 'adapters', 'garbled.json'), '{ not json')
  const before = w.tree()
  for (const args of [['show', 'nope', 'D1'], ['check', 'nope'], ['index', 'nope'], ['evidence', 'nope', 'A1', 'x'], ['impact', 'nope', 'D1']]) {
    const r = w.bake('spec', ...args)
    assert.equal(r.status, 1, args.join(' '))
    const lines = r.stdout.trim().split('\n')
    assert.ok(lines.some((l) => l.includes(path.join(w.repo, FLAT.spec))), r.stdout)
    assert.ok(lines.some((l) => l.endsWith('broken.json')), r.stdout)
    assert.ok(lines.some((l) => l.endsWith('garbled.json')), r.stdout)
    assert.ok(!lines.some((l) => l.endsWith('tool.json')), r.stdout)
  }
  assert.deepEqual(w.tree(), before)
})

test('A9: bake task files counts by layout.tasks', () => {
  const w = repoWorld(FLAT)
  const t = w.bake('task', 'new', 'flat files')
  const taskId = /^task: (\S+)/.exec(t.stdout)![1]
  const s = JSON.parse(w.bake('spec', 'new', 'counted', '--task', taskId).stdout)
  fs.writeFileSync(s.spec, '# spec\n')
  for (const f of ['vs-1-a.md', 'vs-2-b.md', 'notes.md', '3-plain.md']) fs.writeFileSync(path.join(s.tasks, f), '')
  const r = w.bake('task', 'files', taskId, '--done', 'vs-2-b.md')
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, 'task-files: 1 of 2\n')
  assert.equal(w.bake('task', 'files', taskId, '--done', 'notes.md').status, 1)
})

test('F10: ignoredLocationFields names the old fields layout makes bake ignore, in order', () => {
  assert.deepEqual(ignoredLocationFields({ layout: FLAT, specs_dir: 'a', artifacts: { spec: '^a', tasks: '^b' } }), ['specs_dir', 'artifacts.spec', 'artifacts.tasks'])
  assert.deepEqual(ignoredLocationFields({ layout: FLAT, artifacts: { tasks: '^b' } }), ['artifacts.tasks'])
  assert.deepEqual(ignoredLocationFields({ specs_dir: 'a' }), [])
  assert.deepEqual(ignoredLocationFields(null), [])
})

// Review note 7 (2026-11-12): a template must start with a fixed folder. A placeholder in the first segment makes the
// edit scope of an unattended run (layoutRoots) the whole repository.
test('F7: a template whose first segment holds a placeholder is a validation error', () => {
  for (const [layout, at] of [
    [{ spec: '{id}.md' }, 'layout.spec'],
    [{ spec: '{id}/spec.md' }, 'layout.spec'],
    [{ spec: 'docs/{id}.md', tasks: '{id}/{n}-{slug}.md' }, 'layout.tasks'],
    [{ spec: 'docs/{id}.md', research: '{id}/{topic}.md' }, 'layout.research'],
  ] as const) {
    const errs = validateLayout(layout)
    assert.deepEqual(errs.map((e) => e.path), [at], JSON.stringify(layout))
    assert.match(errs[0].message, /must start with a fixed folder/)
  }
  assert.deepEqual(validateLayout({ spec: 'docs/{id}.md', tasks: '.tasks/{id}/{n}-{slug}.md' }), [])
})

// D93: `.` and empty segments name no folder, so a template that starts with them has the same problem.
test('D93: a template whose first folder is only "." or empty segments is a validation error', () => {
  for (const [layout, at] of [
    [{ spec: './{id}.md' }, 'layout.spec'],
    [{ spec: './{id}/spec.md' }, 'layout.spec'],
    [{ spec: '././/{id}.md' }, 'layout.spec'],
    [{ spec: 'docs/{id}.md', tasks: './{id}/{n}-{slug}.md' }, 'layout.tasks'],
  ] as const) {
    const errs = validateLayout(layout)
    assert.deepEqual(errs.map((e) => e.path), [at], JSON.stringify(layout))
    assert.match(errs[0].message, /must start with a fixed folder/)
  }
  assert.deepEqual(validateLayout({ spec: './docs/{id}.md' }), [])
})

test('D93: specs_dir must name a folder: ".", "./" and "/" are validation errors', () => {
  const v = (specs_dir: unknown) => validateAdapter({ ...builtinAdapter('tool'), specs_dir }).map((e) => `${e.path}: ${e.message}`)
  for (const bad of ['.', './', './.', './/', '/', '']) assert.deepEqual(v(bad), ['specs_dir: must start with a fixed folder'], JSON.stringify(bad))
  assert.deepEqual(v(3), ['specs_dir: must be a non-empty string'])
  for (const ok of ['docs/specs', './docs/specs', 'docs/specs/', '/abs/specs']) assert.deepEqual(v(ok), [], ok)
  // So no adapter reaches layoutRoots with the repository root as its edit scope.
  const where = { repo: '/repo', homeSpecs: '/h/p/specs' }
  assert.deepEqual(layoutRoots(adapter({ specs_dir: './docs/specs' }), where), ['/repo/docs/specs'])
})

test('layoutRoots lists a folder once whatever the template order', () => {
  const where = { repo: '/repo', homeSpecs: '/h/p/specs' }
  const a = layoutRoots({ layout: { spec: 'docs/specs/x/{id}.md', tasks: 'docs/{id}/{n}-{slug}.md' } } as never, where)
  const b = layoutRoots({ layout: { spec: 'docs/{id}.md', tasks: 'docs/specs/x/{id}/{n}-{slug}.md' } } as never, where)
  assert.deepEqual(a, ['/repo/docs'])
  assert.deepEqual(b, ['/repo/docs'])
})

// spec 2026-11-24-arch-restructure I1: the repo root for spec paths is lib/context.ts repoFor; pickRepo is gone.
test('I1: lib/speclayout.ts no longer exports pickRepo', async () => {
  const layout = (await import('../lib/speclayout.ts')) as Record<string, unknown>
  assert.equal('pickRepo' in layout, false)
})
