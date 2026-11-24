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
  // A3: the spec line names the toplevel the command ran in.
  assert.equal(fs.realpathSync(ev[1].repo), fs.realpathSync(w.repo))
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

// A112 (spec 2026-11-11-multi-spec-progress A-2): `bake task files` counts `<n>-<name>.md` in the calling
// worktree's `<specs>/<spec-id>/tasks/` and appends one `task-files` line; failures write nothing.
test('task files: counts task files, appends task-files lines, --done once per name and total (A112)', () => {
  const w = world()
  const id = idOf(w.bake('task', 'new', 'files').stdout)
  const s = JSON.parse(w.bake('spec', 'new', 'progress', '--task', id).stdout)
  for (const f of ['1-a.md', '2-b.md', '10-c.md', 'notes.md', 'x-1.md', '3-d.txt']) fs.writeFileSync(path.join(s.tasks, f), '')
  fs.mkdirSync(path.join(s.tasks, '4-dir.md'))
  const r = w.bake('task', 'files', id)
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, 'task-files: 0 of 3\n')
  let ev = w.events(id)
  assert.equal(ev.length, 3)
  assert.equal(ev[2].type, 'task-files')
  assert.equal(ev[2].total, 3)
  assert.equal('done' in ev[2], false)
  assert.equal(typeof ev[2].at, 'number')
  const d = w.bake('task', 'files', id, '--done', '2-b.md')
  assert.equal(d.status, 0, d.stderr)
  assert.equal(d.stdout, 'task-files: 1 of 3\n')
  ev = w.events(id)
  assert.equal(ev.length, 4)
  assert.deepEqual({ type: ev[3].type, total: ev[3].total, done: ev[3].done }, { type: 'task-files', total: 3, done: '2-b.md' })
  // Same name and same total: no new line, exit 0, current count.
  const again = w.bake('task', 'files', id, '--done', '2-b.md')
  assert.equal(again.status, 0, again.stderr)
  assert.equal(again.stdout, 'task-files: 1 of 3\n')
  assert.equal(w.events(id).length, 4)
  // The total changed: the same name is appended again with the new total.
  fs.writeFileSync(path.join(s.tasks, '5-e.md'), '')
  const grown = w.bake('task', 'files', id, '--done', '2-b.md')
  assert.equal(grown.stdout, 'task-files: 1 of 4\n')
  assert.equal(w.events(id).length, 5)
  assert.equal(w.bake('task', 'files', id, '--done', '1-a.md').stdout, 'task-files: 2 of 4\n')
})

test('task files: ended task, no spec, missing tasks folder, unknown or path-like --done exit 1 and write nothing (A112)', () => {
  const w = world()
  const id = idOf(w.bake('task', 'new', 'files').stdout)
  const file = path.join(w.tasks, id, 'events.jsonl')
  // No spec line and no --spec.
  let before = fs.readFileSync(file, 'utf8')
  const nospec = w.bake('task', 'files', id)
  assert.equal(nospec.status, 1)
  assert.match(nospec.stderr, new RegExp(`no spec for task ${id}`))
  assert.equal(fs.readFileSync(file, 'utf8'), before)
  const s = JSON.parse(w.bake('spec', 'new', 'progress', '--task', id).stdout)
  fs.writeFileSync(path.join(s.tasks, '1-a.md'), '')
  before = fs.readFileSync(file, 'utf8')
  for (const bad of ['2-b.md', '../1-a.md', 'tasks/1-a.md', '..\\1-a.md', '']) {
    const r = w.bake('task', 'files', id, '--done', bad)
    assert.equal(r.status, 1, `--done ${JSON.stringify(bad)}`)
    assert.equal(r.stdout, '')
  }
  assert.equal(fs.readFileSync(file, 'utf8'), before)
  // Missing tasks/ folder.
  fs.rmSync(s.tasks, { recursive: true })
  assert.equal(w.bake('task', 'files', id).status, 1)
  assert.equal(fs.readFileSync(file, 'utf8'), before)
  // Unknown and ended tasks.
  assert.equal(w.bake('task', 'files', '20260101-nope-0000').status, 1)
  assert.equal(w.bake('task', 'files').status, 1)
  const gone = idOf(w.bake('task', 'new', 'gone').stdout)
  w.bake('task', 'end', gone, 'abandoned')
  const gf = path.join(w.tasks, gone, 'events.jsonl')
  const gb = fs.readFileSync(gf, 'utf8')
  assert.equal(w.bake('task', 'files', gone, '--spec', s.id).status, 1)
  assert.equal(fs.readFileSync(gf, 'utf8'), gb)
})

test('task files --spec: adds the spec line when missing; must match an existing spec line (A112)', () => {
  const w = world()
  const a = JSON.parse(w.bake('spec', 'new', 'alpha').stdout)
  const b = JSON.parse(w.bake('spec', 'new', 'beta').stdout)
  fs.writeFileSync(path.join(a.tasks, '1-a.md'), '')
  fs.writeFileSync(path.join(a.tasks, '2-b.md'), '')
  const id = idOf(w.bake('task', 'new', 'unattended like').stdout)
  const file = path.join(w.tasks, id, 'events.jsonl')
  const before = fs.readFileSync(file, 'utf8')
  // A --spec that names no spec folder, or is not a spec id, writes nothing.
  assert.equal(w.bake('task', 'files', id, '--spec', '2026-01-01-nope').status, 1)
  assert.equal(w.bake('task', 'files', id, '--spec', '../x').status, 1)
  assert.equal(w.bake('task', 'files', id, '--spec').status, 1)
  assert.equal(fs.readFileSync(file, 'utf8'), before)
  // No spec line: the spec line comes first, then task-files.
  const r = w.bake('task', 'files', id, '--spec', a.id, '--done', '1-a.md')
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, 'task-files: 1 of 2\n')
  let ev = w.events(id)
  assert.deepEqual(
    ev.map((e) => e.type),
    ['created', 'spec', 'task-files'],
  )
  assert.equal(ev[1].spec_id, a.id)
  assert.equal(ev[2].total, 2)
  assert.equal(ev[2].done, '1-a.md')
  // A spec line exists: the same --spec is fine and adds no second spec line; a different one fails.
  assert.equal(w.bake('task', 'files', id, '--spec', a.id, '--done', '2-b.md').stdout, 'task-files: 2 of 2\n')
  ev = w.events(id)
  assert.equal(ev.filter((e) => e.type === 'spec').length, 1)
  const after = fs.readFileSync(file, 'utf8')
  const other = w.bake('task', 'files', id, '--spec', b.id)
  assert.equal(other.status, 1)
  assert.equal(fs.readFileSync(file, 'utf8'), after)
})

test('task files: project mode counts the calling worktree, not the main one (A112)', () => {
  const w = world()
  fs.mkdirSync(path.join(w.home, 'adapters'), { recursive: true })
  fs.writeFileSync(path.join(w.home, 'adapters', 'tool.json'), JSON.stringify({ project: 'tool', match: { remote: 'github.com/me/tool' }, status: 'approved', stage_map: [], graph: { nodes: [], routes: [] }, specs_dir: 'docs/specs' }))
  const g = (...a: string[]) => spawnSync('git', a, { cwd: w.repo, encoding: 'utf8' })
  g('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init')
  const wt = path.join(path.dirname(w.repo), 'tool-wt')
  assert.equal(g('worktree', 'add', '-q', '-b', 'side', wt).status, 0)
  const inWt = (...args: string[]) =>
    spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: wt, encoding: 'utf8', env: { ...process.env, BAKE_HOME: w.home, BAKE_NO_NOTIFY: '1', BAKE_HEADLESS: '' } })
  const id = idOf(inWt('task', 'new', 'wt').stdout)
  const s = JSON.parse(inWt('spec', 'new', 'side spec', '--task', id).stdout)
  assert.equal(fs.realpathSync(s.tasks), path.join(fs.realpathSync(wt), 'docs', 'specs', s.id, 'tasks'))
  fs.writeFileSync(path.join(s.tasks, '1-a.md'), '')
  fs.writeFileSync(path.join(s.tasks, '2-b.md'), '')
  const r = inWt('task', 'files', id, '--done', '1-a.md')
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, 'task-files: 1 of 2\n')
  // A3 (spec 2026-11-24-pane-workflow-docs D3, I3): the spec line keeps the worktree root it was made in, so a
  // session in the main checkout counts the same spec folder.
  const specLine = w.events(id).find((e) => e.type === 'spec')
  assert.equal(fs.realpathSync(specLine.repo), fs.realpathSync(wt))
  const fromMain = w.bake('task', 'files', id, '--done', '2-b.md')
  assert.equal(fromMain.status, 0, fromMain.stderr)
  assert.equal(fromMain.stdout, 'task-files: 2 of 2\n')
  // F1: the recorded worktree is gone, so the main checkout's toplevel is used; it has no such spec folder, so
  // the call fails and writes nothing. The spec line is not rewritten.
  assert.equal(g('worktree', 'remove', '--force', wt).status, 0)
  const n = w.events(id).length
  const gone = w.bake('task', 'files', id)
  assert.equal(gone.status, 1)
  assert.match(gone.stderr, new RegExp(`no spec ${s.id} at ${fs.realpathSync(w.repo)}`))
  assert.equal(w.events(id).length, n)
  assert.deepEqual(w.events(id).find((e) => e.type === 'spec'), specLine)
})

// A3: an old spec line has no repo (F1). The session toplevel is used and the record is not rewritten.
test('task files: an old spec line without repo uses the calling toplevel and is left as it is (A3, F1)', () => {
  const w = world()
  fs.mkdirSync(path.join(w.home, 'adapters'), { recursive: true })
  fs.writeFileSync(path.join(w.home, 'adapters', 'tool.json'), JSON.stringify({ project: 'tool', match: { remote: 'github.com/me/tool' }, status: 'approved', stage_map: [], graph: { nodes: [], routes: [] }, specs_dir: 'docs/specs' }))
  const id = idOf(w.bake('task', 'new', 'old').stdout)
  const s = JSON.parse(w.bake('spec', 'new', 'old spec').stdout)
  fs.writeFileSync(path.join(s.tasks, '1-a.md'), '')
  const file = path.join(w.tasks, id, 'events.jsonl')
  fs.appendFileSync(file, JSON.stringify({ type: 'spec', at: Date.now(), spec_id: s.id }) + '\n')
  const r = w.bake('task', 'files', id)
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, 'task-files: 0 of 1\n')
  const ev = w.events(id)
  assert.deepEqual(
    ev.map((e) => e.type),
    ['created', 'spec', 'task-files'],
  )
  assert.equal('repo' in ev[1], false)
})

// A3: `bake task files --spec` adds a spec line with the calling toplevel as repo.
test('task files --spec: the spec line it adds carries the calling toplevel as repo (A3)', () => {
  const w = world()
  const a = JSON.parse(w.bake('spec', 'new', 'alpha').stdout)
  fs.writeFileSync(path.join(a.tasks, '1-a.md'), '')
  const id = idOf(w.bake('task', 'new', 'late spec').stdout)
  assert.equal(w.bake('task', 'files', id, '--spec', a.id).status, 0)
  const line = w.events(id).find((e) => e.type === 'spec')
  assert.equal(fs.realpathSync(line.repo), fs.realpathSync(w.repo))
})

// spec 2026-11-24-pane-workflow-docs D10, F10, A11: `bake task docs` prints the same list workflowDocs gives,
// with every file in the tasks folder (D5). HOME is the temporary folder, so every path prints with `~`.
function docsWorld() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-docs-')))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo)
  const env = { ...process.env, HOME: dir, BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_HEADLESS: '' }
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8', env })
  g('init', '-q', '-b', 'main')
  g('remote', 'add', 'origin', 'https://github.com/me/tool.git')
  const adapter = {
    project: 'tool',
    match: { remote: 'github.com/me/tool' },
    status: 'approved',
    stage_map: [],
    graph: { nodes: [], routes: [] },
    layout: { spec: 'docs/specs/{id}/spec.md', tasks: 'docs/specs/{id}/tasks/{n}-{slug}.md', named: { Architecture: 'docs/ARCHITECTURE.md', Gone: 'docs/GONE.md' } },
  }
  fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
  fs.writeFileSync(path.join(home, 'adapters', 'tool.json'), JSON.stringify(adapter))
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'docs', 'ARCHITECTURE.md'), '')
  const bake = (...args: string[]) => spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: repo, encoding: 'utf8', env })
  return { dir, home, repo, adapter, bake, tasks: path.join(home, 'tool', 'tasks') }
}

// Every file under a folder with its contents, to show a command wrote nothing.
function tree(root: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const f of fs.readdirSync(root, { recursive: true }) as string[]) {
    const p = path.join(root, f)
    out[f] = fs.statSync(p).isDirectory() ? '<dir>' : fs.readFileSync(p, 'utf8')
  }
  return out
}

test('task docs: lines follow workflowDocs order, list every tasks-folder file, shorten HOME, mark missing (A11, D10, D5)', async () => {
  const { workflowDocs } = await import('../lib/record/docs.ts')
  const { foldRecord } = await import('../lib/record/fold.ts')
  const { effectiveLayout } = await import('../lib/speclayout.ts')
  const w = docsWorld()
  const id = idOf(w.bake('task', 'new', 'docs').stdout)
  const s = JSON.parse(w.bake('spec', 'new', 'pane docs', '--task', id).stdout)
  fs.mkdirSync(s.tasks, { recursive: true })
  for (const f of ['1-a.md', '2-b.md', '3-c.md']) fs.writeFileSync(path.join(s.tasks, f), '')
  assert.equal(w.bake('task', 'files', id, '--done', '2-b.md').status, 0)
  const before = tree(w.home)

  const r = w.bake('task', 'docs', id)
  assert.equal(r.status, 0, r.stderr)
  const j = w.bake('task', 'docs', id, '--json')
  assert.equal(j.status, 0, j.stderr)
  assert.deepEqual(tree(w.home), before)

  // --json is workflowDocs for the same record, with the tasks folder listed.
  const events = fs.readFileSync(path.join(w.tasks, id, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  const view = foldRecord(id, events)
  const specStatus = path.join(w.home, 'tool', 'specs')
  const expected = workflowDocs(view, effectiveLayout(w.adapter as never, specStatus), {
    taskDir: path.join(w.tasks, id),
    specStatus,
    repo: w.repo,
    taskFileNames: ['1-a.md', '2-b.md', '3-c.md'],
  })
  const docs = JSON.parse(j.stdout)
  assert.deepEqual(docs, expected)
  const taskFiles = docs.filter((d: { role: string }) => d.role === 'task-file').map((d: { label: string }) => d.label)
  assert.deepEqual(taskFiles, ['1-a.md', '2-b.md', '3-c.md'])

  // Text: a header per group, then one `<label>  <path>` line per entry in the same order.
  const lines = r.stdout.trimEnd().split('\n')
  const entries = lines.filter((l) => l.startsWith('  '))
  assert.equal(entries.length, expected.length)
  const tilde = (p: string) => (p.startsWith(w.dir + '/') ? '~' + p.slice(w.dir.length) : p)
  expected.forEach((e, i) => assert.ok(entries[i].startsWith(`  ${e.label}  ${e.kind === 'file' || e.kind === 'dir' ? tilde(e.path) : e.path}`), `${entries[i]} vs ${e.label}`))
  assert.deepEqual(
    lines.filter((l) => !l.startsWith('  ')),
    ['Task', 'Spec', 'Project'],
  )
  assert.ok(!r.stdout.includes(w.dir), r.stdout)
  // Paths that do not exist carry (missing); the ones that do, do not.
  const line = (label: string) => entries.find((l) => l.startsWith(`  ${label}  `)) ?? ''
  assert.match(line('Gone'), /  \(missing\)$/)
  assert.match(line('Brief'), /  \(missing\)$/)
  assert.doesNotMatch(line('Architecture'), /missing/)
  assert.doesNotMatch(line('1-a.md'), /missing/)
  assert.doesNotMatch(line('Task record'), /missing/)
})

test('task docs: an unknown task exits 1 with "no task <id>" and writes nothing (F10, A11)', () => {
  const w = docsWorld()
  w.bake('task', 'new', 'one')
  const before = tree(w.home)
  for (const bad of ['20260101-nope-0000', '../x']) {
    const r = w.bake('task', 'docs', bad)
    assert.equal(r.status, 1)
    assert.equal(r.stdout, '')
    assert.match(r.stderr, new RegExp(`bake task docs: no task ${bad.replace('.', '\\.')}`))
  }
  assert.equal(w.bake('task', 'docs').status, 1)
  assert.deepEqual(tree(w.home), before)
})
