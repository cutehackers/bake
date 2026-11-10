// D45 `bake task new|bind|unbind|end|list` and `bake spec new --task`. The commands only print the binding;
// `bound`/`unbound` lines are the hook's (D20), so no command here writes them.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { postInput } from '../lib/stage.ts'

const ROOT = path.resolve(import.meta.dirname, '..')

function world() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-task-'))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('remote', 'add', 'origin', 'https://github.com/me/tool.git')
  const bake = (...args: string[]) =>
    spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: repo, encoding: 'utf8', env: { ...process.env, BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_HEADLESS: '' } })
  const tasks = path.join(home, 'tool', 'tasks')
  const events = (id: string) =>
    fs
      .readFileSync(path.join(tasks, id, 'events.jsonl'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l))
  return { home, repo, bake, tasks, events }
}

const idOf = (stdout: string) => /^task: (\S+)\n/.exec(stdout)?.[1] ?? ''

test('task new: makes the folder and appends created; first line is the binding the hook reads', () => {
  const w = world()
  const r = w.bake('task', 'new', 'Fix', 'the', 'pane')
  assert.equal(r.status, 0, r.stderr)
  const id = idOf(r.stdout)
  assert.match(id, /^\d{8}-fix-the-pane-[0-9a-f]{4}$/)
  assert.equal(r.stdout, `task: ${id}\n`)
  assert.deepEqual(fs.readdirSync(path.join(w.tasks, id)), ['events.jsonl'])
  const ev = w.events(id)
  assert.equal(ev.length, 1)
  assert.equal(ev[0].type, 'created')
  assert.equal(ev[0].mode, 'interactive')
  assert.equal(ev[0].title, 'Fix the pane')
  assert.equal(ev[0].project, 'tool')
  assert.equal(typeof ev[0].at, 'number')
  // The hook's parser binds from this output.
  assert.equal(postInput({ command: 'bake task new "Fix the pane"' }, { stdout: r.stdout })._task, id)
  // Two calls never share a folder.
  const id2 = idOf(w.bake('task', 'new', 'Fix the pane').stdout)
  assert.notEqual(id2, id)
  assert.notEqual(w.bake('task', 'new').status, 0)
})

test('task new: secrets in the title are masked before writing', () => {
  const w = world()
  const secret = 'ghp_' + 'a'.repeat(36)
  const r = w.bake('task', 'new', `rotate ${secret}`)
  assert.equal(r.status, 0, r.stderr)
  const ev = w.events(idOf(r.stdout))
  assert.ok(!JSON.stringify(ev).includes(secret))
  assert.match(ev[0].title, /\[REDACTED:/)
})

test('task new: an unwritable BAKE_HOME fails without a task line', () => {
  const w = world()
  fs.writeFileSync(w.home, 'not a dir')
  const r = w.bake('task', 'new', 'x')
  assert.notEqual(r.status, 0)
  assert.doesNotMatch(r.stdout, /task:/)
})

test('task bind: prints the id for an open task; unknown, ended and malformed ids fail; nothing is written', () => {
  const w = world()
  const id = idOf(w.bake('task', 'new', 'one').stdout)
  const before = fs.readFileSync(path.join(w.tasks, id, 'events.jsonl'), 'utf8')
  const r = w.bake('task', 'bind', id)
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, `task: ${id}\n`)
  assert.equal(fs.readFileSync(path.join(w.tasks, id, 'events.jsonl'), 'utf8'), before)
  for (const bad of ['20260101-nope-0000', '../x', '']) {
    const b = w.bake('task', 'bind', bad)
    assert.notEqual(b.status, 0, bad)
    assert.doesNotMatch(b.stdout, /task:/)
  }
  assert.equal(w.bake('task', 'end', id, 'abandoned').status, 0)
  const e = w.bake('task', 'bind', id)
  assert.notEqual(e.status, 0)
  assert.doesNotMatch(e.stdout, /task:/)
  assert.match(e.stderr, /ended/)
})

test('task unbind: prints task: none and writes nothing', () => {
  const w = world()
  const r = w.bake('task', 'unbind')
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, 'task: none\n')
  assert.equal(fs.existsSync(w.tasks), false)
  assert.equal(postInput({ command: 'bake task unbind' }, r.stdout)._task, 'none')
})

test('task end pr: appends pushed, pr, ended in that order; a second end fails', () => {
  const w = world()
  const id = idOf(w.bake('task', 'new', 'two').stdout)
  const url = 'https://github.com/me/tool/pull/7'
  const r = w.bake('task', 'end', id, 'pr', '--branch', 'bake/two', '--pr', url)
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, `task: ${id} ended pr\n`)
  // Not a binding for the hook.
  assert.equal(postInput({ command: `bake task end ${id} pr` }, r.stdout)._task, undefined)
  const ev = w.events(id)
  assert.deepEqual(
    ev.map((e) => e.type),
    ['created', 'pushed', 'pr', 'ended'],
  )
  assert.equal(ev[1].branch, 'bake/two')
  assert.equal(ev[2].url, url)
  assert.deepEqual({ reason: ev[3].reason, branch: ev[3].branch, pr: ev[3].pr }, { reason: 'pr', branch: 'bake/two', pr: url })
  assert.notEqual(w.bake('task', 'end', id, 'abandoned').status, 0)
  assert.equal(w.events(id).length, 4)
})

test('task end abandoned: only ended; bad reason or unknown id fails', () => {
  const w = world()
  const id = idOf(w.bake('task', 'new', 'three').stdout)
  const r = w.bake('task', 'end', id, 'abandoned')
  assert.equal(r.stdout, `task: ${id} ended abandoned\n`)
  assert.deepEqual(
    w.events(id).map((e) => [e.type, e.reason]),
    [
      ['created', undefined],
      ['ended', 'abandoned'],
    ],
  )
  const id2 = idOf(w.bake('task', 'new', 'four').stdout)
  assert.notEqual(w.bake('task', 'end', id2, 'done').status, 0)
  assert.notEqual(w.bake('task', 'end', '20260101-nope-0000', 'pr').status, 0)
  assert.equal(w.events(id2).length, 1)
})

test('task list: open tasks with stage, holder and last time; ended tasks are left out', () => {
  const w = world()
  assert.equal(w.bake('task', 'list').stdout, 'no open tasks\n')
  const a = idOf(w.bake('task', 'new', 'alpha').stdout)
  const b = idOf(w.bake('task', 'new', 'beta').stdout)
  // Lines the hook would write.
  const at = Math.ceil(Date.now() / 1000) * 1000 + 60_000
  const when = new Date(at).toISOString().replace('.000Z', 'Z')
  fs.appendFileSync(path.join(w.tasks, a, 'events.jsonl'), JSON.stringify({ type: 'bound', at, session_id: 'abcdef1234567890' }) + '\n')
  fs.appendFileSync(
    path.join(w.tasks, a, 'events.jsonl'),
    JSON.stringify({ type: 'stage', at, session_id: 'abcdef1234567890', stage: 'implement', route: 'direct', done: [], waiting: false, uncertain: false, actor: null }) + '\n',
  )
  w.bake('task', 'end', b, 'abandoned')
  const r = w.bake('task', 'list')
  assert.equal(r.status, 0, r.stderr)
  const lines = r.stdout.trim().split('\n')
  assert.equal(lines.length, 1)
  assert.equal(lines[0], `${a}  implement  abcdef12  ${when}  alpha`)
})

test('task list: linked artifact paths go on an indented line after the first line (A-7, D68)', () => {
  const w = world()
  const a = idOf(w.bake('task', 'new', 'alpha').stdout)
  const b = idOf(w.bake('task', 'new', 'beta').stdout)
  const c = idOf(w.bake('task', 'new', 'gamma').stdout)
  const add = (id: string, e: object) => fs.appendFileSync(path.join(w.tasks, id, 'events.jsonl'), JSON.stringify({ at: Date.now(), ...e }) + '\n')
  add(a, { type: 'artifact', kind: 'spec', path: 'docs/specs/x/spec.md' })
  add(a, { type: 'artifact', kind: 'tasks', path: 'docs/specs/x/tasks' })
  add(b, { type: 'artifact', kind: 'spec', path: 'docs/specs/y/spec.md' })
  const r = w.bake('task', 'list')
  assert.equal(r.status, 0, r.stderr)
  const lines = r.stdout.trimEnd().split('\n')
  const at = (id: string) => lines.findIndex((l) => l.startsWith(`${id}  `))
  // First line format unchanged.
  assert.match(lines[at(a)], new RegExp(`^${a}  -  -  \\S+  alpha$`))
  assert.equal(lines[at(a) + 1], '  spec: docs/specs/x/spec.md  tasks: docs/specs/x/tasks')
  assert.equal(lines[at(b) + 1], '  spec: docs/specs/y/spec.md')
  // No paths, no extra line: three first lines plus two path lines.
  assert.ok(at(c) >= 0)
  assert.equal(lines.length, 5)
})

test('task list: a left-behind task shows the cleanup line, implement and triage alike (A-12, D71)', () => {
  const w = world()
  const old = Date.now() - 13 * 60 * 60_000
  // Tasks whose lines are 13 hours old, written as the hook and commands would.
  const write = (title: string, stage: string, extra: object[] = []) => {
    const id = `20260101-${title}-0000`
    fs.mkdirSync(path.join(w.tasks, id), { recursive: true })
    const evs: object[] = [
      { type: 'created', at: old, mode: 'interactive', title, project: 'tool' },
      { type: 'stage', at: old, session_id: 's1', stage, route: 'direct', done: [], waiting: false, uncertain: false, actor: null },
      ...extra,
    ]
    fs.writeFileSync(path.join(w.tasks, id, 'events.jsonl'), evs.map((e) => JSON.stringify(e) + '\n').join(''))
    return id
  }
  const impl = write('impl', 'implement', [{ type: 'artifact', at: old, kind: 'spec', path: 'docs/specs/z/spec.md' }])
  const tri = write('tri', 'triage')
  const pushed = write('pushed', 'implement', [{ type: 'pushed', at: old, branch: 'feat/x' }])
  const fresh = idOf(w.bake('task', 'new', 'fresh').stdout)
  const r = w.bake('task', 'list')
  assert.equal(r.status, 0, r.stderr)
  const out = r.stdout.trimEnd().split('\n')
  const at = (id: string) => out.findIndex((l) => l.startsWith(`${id}  `))
  // implement: first line, path line, then cleanup line.
  assert.match(out[at(impl)], new RegExp(`^${impl}  implement  -  \\S+  impl$`))
  assert.equal(out[at(impl) + 1], '  spec: docs/specs/z/spec.md')
  assert.equal(out[at(impl) + 2], `  정리 필요: bake task end ${impl} abandoned`)
  // triage: cleanup line right after the first line.
  assert.equal(out[at(tri) + 1], `  정리 필요: bake task end ${tri} abandoned`)
  // Pushed and fresh tasks are not flagged.
  assert.ok(!r.stdout.includes(`bake task end ${pushed} abandoned`))
  assert.ok(!r.stdout.includes(`bake task end ${fresh} abandoned`))
  assert.equal(out.length, 7)
})

test('task list: hooks/hooks.json is unchanged by D71 (no new hook event)', () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, 'hooks', 'hooks.json'), 'utf8'))
  assert.equal(Object.keys(hooks.hooks).includes('SessionEnd'), false)
})

test('spec new --task: appends a spec line to the task; unknown task fails before making a folder', () => {
  const w = world()
  const id = idOf(w.bake('task', 'new', 'five').stdout)
  const r = w.bake('spec', 'new', 'pane fix', '--task', id)
  assert.equal(r.status, 0, r.stderr)
  const s = JSON.parse(r.stdout)
  const ev = w.events(id)
  assert.deepEqual(
    ev.map((e) => e.type),
    ['created', 'spec'],
  )
  assert.equal(ev[1].spec_id, s.id)
  const specs = path.join(w.home, 'tool', 'specs')
  const before = fs.readdirSync(specs).length
  assert.notEqual(w.bake('spec', 'new', 'other', '--task', '20260101-nope-0000').status, 0)
  assert.equal(fs.readdirSync(specs).length, before)
  // Without --task the task record is untouched.
  w.bake('spec', 'new', 'plain')
  assert.equal(w.events(id).length, 2)
})

// A33 (spec A-3): a task with a spec line binds with a second line `spec: <spec-id>`; the first line and the
// hook's binding stay the same.
test('task bind: second line spec: <spec-id> after spec new --task; one line without it (A33)', () => {
  const w = world()
  const plain = idOf(w.bake('task', 'new', 'no spec').stdout)
  const one = w.bake('task', 'bind', plain)
  assert.equal(one.status, 0, one.stderr)
  assert.equal(one.stdout, `task: ${plain}\n`)
  const id = idOf(w.bake('task', 'new', 'with spec').stdout)
  const s = JSON.parse(w.bake('spec', 'new', 'resume me', '--task', id).stdout)
  const two = w.bake('task', 'bind', id)
  assert.equal(two.status, 0, two.stderr)
  assert.equal(two.stdout, `task: ${id}\nspec: ${s.id}\n`)
  for (const [tid, r] of [
    [plain, one],
    [id, two],
  ] as const) {
    assert.equal(postInput({ command: `bake task bind ${tid}` }, { stdout: r.stdout })._task, tid)
    assert.equal(postInput({ command: `bake task bind ${tid}` }, r.stdout)._task, tid)
  }
})

test('task is refused in an unattended run (D38 list unchanged)', () => {
  const w = world()
  const r = spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'task', 'new', 'x'], { cwd: w.repo, encoding: 'utf8', env: { ...process.env, BAKE_HOME: w.home, BAKE_HEADLESS: '1' } })
  assert.notEqual(r.status, 0)
  assert.equal(fs.existsSync(w.tasks), false)
})
