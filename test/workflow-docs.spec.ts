// spec 2026-11-24-pane-workflow-docs A1 (D1, D2, D4, D5, I1, I4, I5, F4, F5, F9, F12): workflowDocs merges four
// sources into the Task, Spec, Project and Delivery groups.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs, { readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { workflowDocs } from '../lib/record/docs.ts'
import type { DocEntry, DocRoots } from '../lib/record/docs.ts'
import { effectiveLayout } from '../lib/speclayout.ts'
import type { ResolvedLayout } from '../lib/speclayout.ts'
import { foldRecord } from '../lib/record/fold.ts'
import type { TaskEvent } from '../lib/record/fold.ts'

const REPO = '/w/repo'
const STATUS = '/h/.bake/demo/specs'
const roots = (over: Partial<DocRoots> = {}): DocRoots => ({ taskDir: '/h/.bake/demo/tasks/t1', specStatus: STATUS, repo: REPO, ...over })
const view = (events: object[]) => foldRecord('t1', events.map((e, i) => ({ at: i + 1, ...e })) as TaskEvent[])
const layoutOf = (layout?: { spec: string; tasks?: string; research?: string; named?: Record<string, string> }): ResolvedLayout =>
  effectiveLayout(layout ? { layout } : {}, STATUS)
const folder = layoutOf({ spec: 'docs/specs/{id}/spec.md' })
const short = (d: DocEntry[]) => d.map((e) => `${e.group} ${e.role} ${e.kind} ${e.source} ${e.label} ${e.path}${e.done === undefined ? '' : e.done ? ' done' : ' open'}`)

test('A1: no spec, no artifact, no named: Task record and Delivery only', () => {
  const v = view([{ type: 'created', mode: 'interactive' }, { type: 'pushed', branch: 'feat/x' }, { type: 'pr', url: 'https://example.test/pr/7' }])
  assert.deepEqual(short(workflowDocs(v, folder, roots())), [
    'task record dir record Task record /h/.bake/demo/tasks/t1',
    'delivery branch copy record Branch feat/x feat/x',
    'delivery pr url record Pull request https://example.test/pr/7',
  ])
})

test('A1: spec id with a folder layout: Spec group from the layout and $BAKE_HOME, in order', () => {
  const v = view([{ type: 'spec', spec_id: 's1' }])
  assert.deepEqual(short(workflowDocs(v, folder, roots())), [
    'task record dir record Task record /h/.bake/demo/tasks/t1',
    'spec spec file layout Spec /w/repo/docs/specs/s1/spec.md',
    `spec brief file record Brief ${STATUS}/s1/brief.md`,
    `spec breakdown file record Breakdown ${STATUS}/s1/breakdown.md`,
    'spec tasks dir layout Tasks /w/repo/docs/specs/s1/tasks',
    'spec research dir layout Research /w/repo/docs/specs/s1/research',
  ])
})

test('A1/D2: artifact lines without a spec id still give Spec and Tasks', () => {
  const v = view([
    { type: 'artifact', kind: 'spec', path: 'plans/p1/design.md' },
    { type: 'artifact', kind: 'tasks', path: 'plans/p1/steps/' },
  ])
  assert.deepEqual(short(workflowDocs(v, folder, roots())), [
    'task record dir record Task record /h/.bake/demo/tasks/t1',
    'spec spec file artifact Spec /w/repo/plans/p1/design.md',
    'spec tasks dir artifact Tasks /w/repo/plans/p1/steps',
  ])
})

test('A1/F4/I5: an artifact path equal to the layout path is one entry; a different one shows with its file name', () => {
  const same = view([
    { type: 'spec', spec_id: 's1' },
    { type: 'artifact', kind: 'spec', path: 'docs/specs/s1/./spec.md' },
    { type: 'artifact', kind: 'tasks', path: 'docs/specs/s1/tasks/' },
  ])
  const a = workflowDocs(same, folder, roots())
  assert.equal(a.filter((e) => e.role === 'spec').length, 1)
  assert.equal(a.filter((e) => e.role === 'tasks').length, 1)
  // The kept entry's source is the earlier one in record, artifact, layout, named (I5).
  assert.equal(a.find((e) => e.role === 'spec')!.source, 'artifact')
  assert.equal(a.find((e) => e.role === 'spec')!.label, 'Spec')

  const other = view([{ type: 'spec', spec_id: 's1' }, { type: 'artifact', kind: 'spec', path: 'plans/s1/design.md' }])
  const b = workflowDocs(other, folder, roots()).filter((e) => e.role === 'spec')
  assert.deepEqual(
    b.map((e) => [e.label, e.source, e.path]),
    [
      ['Spec', 'layout', '/w/repo/docs/specs/s1/spec.md'],
      ['Spec · design.md', 'artifact', '/w/repo/plans/s1/design.md'],
    ],
  )
})

test('A1/D5: task-files done names become files under the tasks folder; CLI names add the rest', () => {
  const v = view([
    { type: 'spec', spec_id: 's1' },
    { type: 'task-files', total: 3, done: '1-a.md' },
    { type: 'task-files', total: 3, done: '2-b.md' },
  ])
  const pane = workflowDocs(v, folder, roots()).filter((e) => e.role === 'task-file')
  assert.deepEqual(short(pane), [
    'task task-file file record 1-a.md /w/repo/docs/specs/s1/tasks/1-a.md done',
    'task task-file file record 2-b.md /w/repo/docs/specs/s1/tasks/2-b.md done',
  ])
  const cli = workflowDocs(v, folder, roots({ taskFileNames: ['1-a.md', '2-b.md', '3-c.md'] })).filter((e) => e.role === 'task-file')
  assert.deepEqual(
    cli.map((e) => [e.label, e.done]),
    [
      ['1-a.md', true],
      ['2-b.md', true],
      ['3-c.md', false],
    ],
  )
  // Task files sit in the Task group, right after the record folder.
  const all = workflowDocs(v, folder, roots())
  assert.deepEqual(all.slice(0, 3).map((e) => e.role), ['record', 'task-file', 'task-file'])
})

test('F9: task-files names holding a path separator are dropped', () => {
  const v = view([
    { type: 'spec', spec_id: 's1' },
    { type: 'task-files', total: 3, done: '../escape.md' },
    { type: 'task-files', total: 3, done: 'a\\b.md' },
    { type: 'task-files', total: 3, done: '1-ok.md' },
  ])
  const names = workflowDocs(v, folder, roots({ taskFileNames: ['x/y.md', '2-ok.md'] }))
    .filter((e) => e.role === 'task-file')
    .map((e) => e.label)
  assert.deepEqual(names, ['1-ok.md', '2-ok.md'])
})

test('A1/D4: layout.named fills the Project group even without a spec; groups keep their order', () => {
  const named = layoutOf({ spec: 'docs/specs/{id}/spec.md', named: { roadmap: 'docs/roadmap.md', adr: './docs/adr/' } })
  const v = view([{ type: 'pushed', branch: 'feat/x' }])
  const d = workflowDocs(v, named, roots())
  assert.deepEqual(short(d), [
    'task record dir record Task record /h/.bake/demo/tasks/t1',
    'project named file named roadmap /w/repo/docs/roadmap.md',
    'project named file named adr /w/repo/docs/adr',
    'delivery branch copy record Branch feat/x feat/x',
  ])
})

test('A1: all four sources together come out by group, and a named path equal to the spec is listed once', () => {
  const named = layoutOf({ spec: 'docs/specs/{id}/spec.md', named: { current: 'docs/specs/s1/spec.md', guide: 'docs/guide.md' } })
  const v = view([
    { type: 'spec', spec_id: 's1' },
    { type: 'artifact', kind: 'tasks', path: 'other/tasks' },
    { type: 'task-files', total: 2, done: '1-a.md' },
    { type: 'pushed', branch: 'feat/x' },
    { type: 'pr', url: 'https://example.test/pr/7' },
  ])
  const d = workflowDocs(v, named, roots())
  assert.deepEqual(
    d.map((e) => e.group),
    ['task', 'task', 'spec', 'spec', 'spec', 'spec', 'spec', 'spec', 'project', 'delivery', 'delivery'],
  )
  assert.deepEqual(
    d.map((e) => e.label),
    ['Task record', '1-a.md', 'Spec', 'Brief', 'Breakdown', 'Tasks', 'Tasks · tasks', 'Research', 'guide', 'Branch feat/x', 'Pull request'],
  )
  const paths = d.filter((e) => e.kind === 'file' || e.kind === 'dir').map((e) => e.path)
  assert.equal(new Set(paths).size, paths.length)
  // Same input, same list (I1).
  assert.deepEqual(workflowDocs(v, named, roots()), d)
})

test('F5/F12: without a repo root, repo-side spec entries and named entries are left out', () => {
  const named = layoutOf({ spec: 'docs/specs/{id}/spec.md', named: { guide: 'docs/guide.md' } })
  const v = view([{ type: 'spec', spec_id: 's1' }, { type: 'task-files', total: 1, done: '1-a.md' }])
  assert.deepEqual(short(workflowDocs(v, named, roots({ repo: null }))), [
    'task record dir record Task record /h/.bake/demo/tasks/t1',
    `spec brief file record Brief ${STATUS}/s1/brief.md`,
    `spec breakdown file record Breakdown ${STATUS}/s1/breakdown.md`,
  ])
})

test('the $BAKE_HOME layout needs no repo root', () => {
  const home = layoutOf()
  const v = view([{ type: 'spec', spec_id: 's1' }])
  const d = workflowDocs(v, home, roots({ repo: null }))
  // spec.md sits beside the brief; tasks and research are its folders.
  assert.deepEqual(
    d.map((e) => `${e.role} ${e.path}`),
    [
      'record /h/.bake/demo/tasks/t1',
      `spec ${STATUS}/s1/spec.md`,
      `brief ${STATUS}/s1/brief.md`,
      `breakdown ${STATUS}/s1/breakdown.md`,
      `tasks ${STATUS}/s1/tasks`,
      `research ${STATUS}/s1/research`,
    ],
  )
})

test('I1: lib/record/docs.ts imports only the pure layer', () => {
  const file = new URL('../lib/record/docs.ts', import.meta.url)
  const src = readFileSync(file, 'utf8')
  const specifiers = [...src.matchAll(/\bfrom\s+['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]|\bimport\s+['"]([^'"]+)['"]/g)].map((m) => m[1] ?? m[2] ?? m[3])
  assert.ok(specifiers.length > 0)
  const lib = new URL('../lib/', import.meta.url).href
  const node = new URL('../lib/node/', import.meta.url).href
  for (const s of specifiers) {
    assert.ok(s.startsWith('./') || s.startsWith('../'), `unexpected import ${s}`)
    const target = new URL(s, file).href
    assert.ok(target.startsWith(lib) && !target.startsWith(node), `import outside the pure layer: ${s}`)
  }
})

test('task files sort by their leading number, so 10 comes after 9', () => {
  const v = foldRecord('T', [
    { type: 'created', at: 1, mode: 'interactive', title: 't', project: 'p' },
    { type: 'spec', at: 2, spec_id: '2026-11-24-x' },
    { type: 'task-files', at: 3, total: 3, done: '10-c.md' },
    { type: 'task-files', at: 4, total: 3, done: '2-b.md' },
  ])
  const layout = effectiveLayout({}, '/h/p/specs')
  const names = (extra?: string[]) => workflowDocs(v, layout, { taskDir: '/h/p/tasks/T', specStatus: '/h/p/specs', repo: null, ...(extra ? { taskFileNames: extra } : {}) }).filter((d) => d.role === 'task-file').map((d) => d.label)
  assert.deepEqual(names(), ['2-b.md', '10-c.md'])
  assert.deepEqual(names(['10-c.md', '1-a.md', '2-b.md']), ['1-a.md', '2-b.md', '10-c.md'])
})

test('F5/D2: artifact paths are relative to the repository; without a repository root they are left out', () => {
  const v = view([
    { type: 'artifact', kind: 'spec', path: 'plans/p1/design.md' },
    { type: 'artifact', kind: 'tasks', path: 'plans/p1/steps' },
  ])
  const withRepo = workflowDocs(v, folder, roots()).filter((e) => e.source === 'artifact').map((e) => e.path)
  assert.deepEqual(withRepo, [`${REPO}/plans/p1/design.md`, `${REPO}/plans/p1/steps`])
  const none = workflowDocs(v, folder, roots({ repo: null })).filter((e) => e.group === 'spec')
  assert.deepEqual(none, [])
})

// spec 2026-11-24-arch-restructure A4 (D5): stage.detect finds a held task's spec at the adapter layout path under
// the repo repoFor picks (the recorded repo here), not at $BAKE_HOME/<key>/specs/<id>/spec.md.
test('A4: with a layout adapter, the stage record counts an edit of the layout spec in the recorded repo', () => {
  const ROOT = path.resolve(import.meta.dirname, '..')
  const KEY = 'my-tool'
  const TASK = '20261124-layout-flag-ab12'
  const SPEC = '2026-11-24-flag'
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-repofor-'))
  const home = path.join(dir, 'home')
  const main = path.join(dir, 'main')
  const wt = path.join(dir, 'wt')
  fs.mkdirSync(main)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: main })
  g('init', '-q')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  g('remote', 'add', 'origin', 'https://github.com/me/my-tool.git')
  fs.writeFileSync(path.join(main, 'a.txt'), 'a')
  g('add', '.')
  g('commit', '-qm', 'init')
  g('worktree', 'add', '-q', wt, '-b', 'wt')
  const specFile = path.join(main, 'plans', 'specs', `${SPEC}.md`)
  fs.mkdirSync(path.dirname(specFile), { recursive: true })
  fs.writeFileSync(specFile, 'x')
  const a = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/adapters/team-app.json'), 'utf8'))
  fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
  fs.writeFileSync(path.join(home, 'adapters', `${KEY}.json`), JSON.stringify({ ...a, project: KEY, match: { remote: 'github.com/me/my-tool' }, layout: { spec: 'plans/specs/{id}.md' } }))
  const events = path.join(home, KEY, 'tasks', TASK, 'events.jsonl')
  const run = (hook: string, input: Record<string, unknown>) => {
    const env: Record<string, string | undefined> = { ...process.env, BAKE_HOME: home, BAKE_NO_NOTIFY: '1' }
    delete env.BAKE_TASK_ID
    delete env.BAKE_ADAPTERS_DIR
    delete env.BAKE_PROJECT
    delete env.BAKE_HEADLESS
    return spawnSync('node', [path.join(ROOT, 'hooks', hook)], { input: JSON.stringify({ session_id: 'SA', cwd: wt, ...input }), encoding: 'utf8', env: env as NodeJS.ProcessEnv })
  }
  const pre = (tool: string, input: Record<string, unknown>) => run('stage-detect.ts', { hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input })
  const bash = (command: string, stdout: string) => {
    pre('Bash', { command })
    run('stage-detect.ts', { hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '', interrupted: false } })
  }
  const inbox = () => {
    const d = path.join(home, KEY, 'inbox')
    return fs.existsSync(d) ? fs.readdirSync(d).map((f) => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')) as Record<string, unknown>) : []
  }
  run('stage-prompt.ts', { hook_event_name: 'UserPromptSubmit', prompt: '/team-flow add a flag' })
  fs.mkdirSync(path.dirname(events), { recursive: true })
  fs.appendFileSync(events, JSON.stringify({ type: 'created', at: Date.now(), mode: 'interactive', title: 'flag', project: KEY }) + '\n')
  fs.appendFileSync(events, JSON.stringify({ type: 'spec', at: Date.now(), spec_id: SPEC, repo: main }) + '\n')
  bash('bake task new "add a flag"', `task: ${TASK}\n`)
  pre('Agent', { subagent_type: 'tasker' })
  // The file is outside the session's worktree, so only the layout path under the recorded repo matches it.
  pre('Edit', { file_path: specFile })
  assert.equal(inbox().length, 0)
  pre('Agent', { subagent_type: 'bake-implementer' })
  assert.deepEqual(
    inbox().map((i) => [i.kind, i.blocking]),
    [['mixed-flow', false]],
  )
})
