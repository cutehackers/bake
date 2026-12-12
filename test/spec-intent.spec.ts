import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { run } from '../lib/node/git.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const FAKE_VG = path.join(ROOT, 'test/fixtures/fake-vg')
const SPEC_ID = '2026-12-09-refund'
const SPEC_HTML = fs.readFileSync(path.join(ROOT, 'test/fixtures/specexport/spec.html'), 'utf8')

const hasVg = (dir: string) => {
  try {
    fs.accessSync(path.join(dir, 'vg'), fs.constants.X_OK)
    return true
  } catch {
    return false
  }
}
const PATH_WITHOUT_VG = (process.env.PATH ?? '').split(path.delimiter).filter((d) => d && !hasVg(d)).join(path.delimiter)

function world(where: 'repo' | 'user' = 'repo') {
  fs.chmodSync(path.join(FAKE_VG, 'vg'), 0o755)
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-spec-intent-')))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  const log = path.join(dir, 'vg')
  fs.mkdirSync(repo)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('remote', 'add', 'origin', 'https://github.com/me/tool.git')
  let specDir: string
  if (where === 'repo') {
    fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
    fs.writeFileSync(path.join(home, 'adapters', 'tool.json'), JSON.stringify({ project: 'tool', match: { remote: 'github.com/me/tool' }, status: 'approved', stage_map: [], graph: { nodes: [], routes: [] }, layout: { spec: 'docs/specs/{id}/spec.html', research: 'docs/specs/{id}/research/{topic}.md', tasks: 'docs/specs/{id}/tasks/{n}-{slug}.md' } }))
    specDir = path.join(repo, 'docs', 'specs', SPEC_ID)
  } else {
    specDir = path.join(home, 'tool', 'specs', SPEC_ID)
  }
  fs.mkdirSync(specDir, { recursive: true })
  fs.writeFileSync(path.join(specDir, 'spec.html'), SPEC_HTML)
  if (where === 'repo') {
    fs.mkdirSync(path.join(specDir, 'research'))
    fs.writeFileSync(path.join(specDir, 'research', 'today.md'), '# today\n\n### X9. 다른 파일의 사실\n- source: a.ts:1-2@abc1234\n\n본문\n')
  }
  const bake = (args: string[], vg: Record<string, string> = {}, withVg = true) =>
    spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, BAKE_HOME: home, BAKE_NO_NOTIFY: '1', PATH: withVg ? FAKE_VG + path.delimiter + PATH_WITHOUT_VG : PATH_WITHOUT_VG, FAKE_VG_LOG: log, ...vg },
    })
  const called = () => fs.existsSync(log + '.args')
  const args = () => fs.readFileSync(log + '.args', 'utf8').trim().split('\n')
  const stdin = () => fs.readFileSync(log + '.stdin', 'utf8')
  const vgCwd = () => fs.readFileSync(log + '.cwd', 'utf8').trim()
  const status = () => fs.readFileSync(path.join(home, 'tool', 'specs', SPEC_ID, 'status.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  const writeTask = (name: string, body: string) => {
    fs.mkdirSync(path.join(specDir, 'tasks'), { recursive: true })
    fs.writeFileSync(path.join(specDir, 'tasks', name), body)
  }
  const newTask = () => {
    const r = bake(['task', 'new', 'reach the file'])
    const id = /task: (\S+)/.exec(r.stdout)![1]
    fs.appendFileSync(path.join(home, 'tool', 'tasks', id, 'events.jsonl'), JSON.stringify({ type: 'spec', at: Date.now(), spec_id: SPEC_ID, repo }) + '\n')
    return id
  }
  const forgetVg = () => fs.rmSync(log + '.args', { force: true })
  return { home, repo, bake, called, args, stdin, vgCwd, status, writeTask, newTask, forgetVg }
}

test('spec export prints the SpecExport JSON with the repository path of the spec', () => {
  const w = world()
  const r = w.bake(['spec', 'export', SPEC_ID])
  assert.equal(r.status, 0, r.stderr)
  const json = JSON.parse(r.stdout)
  assert.equal(json.format, 1)
  assert.equal(json.spec, SPEC_ID)
  assert.equal(json.file, `docs/specs/${SPEC_ID}/spec.html`)
  assert.ok(json.blocks.length > 0)
  const x9 = json.blocks.at(-1)
  assert.deepEqual([x9.id, x9.file, x9.line], ['X9', `docs/specs/${SPEC_ID}/research/today.md`, 3])
  assert.ok(json.blocks.slice(0, -1).every((b: { file: string }) => b.file === json.file))
  assert.equal(w.bake(['spec', 'export']).status, 1)
  assert.equal(w.bake(['spec', 'export', '2026-01-01-none']).status, 1)
})

test('A14: intent check and import pass the export JSON on stdin to vg intent <action> - and show its lines', () => {
  for (const action of ['check', 'import']) {
    const w = world()
    const exported = w.bake(['spec', 'export', SPEC_ID]).stdout
    const r = w.bake(['spec', 'intent', SPEC_ID, action], { FAKE_VG_OUT: 'intent: 3 items\nframe: M1 reversed' })
    assert.equal(r.status, 0, r.stderr)
    assert.deepEqual(w.args(), [`intent ${action} -`])
    assert.equal(w.stdin(), exported)
    assert.equal(w.vgCwd(), w.repo)
    assert.equal(r.stdout, 'intent: 3 items\nframe: M1 reversed\n')
  }
})

test('A14: a failing vg shows its first line with (Intent layer skipped) and bake ends with 0', () => {
  const w = world()
  const r = w.bake(['spec', 'intent', SPEC_ID, 'check'], { FAKE_VG_EXIT: '1', FAKE_VG_ERR: 'no .vg here: run vg init\nmore detail' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, 'no .vg here: run vg init (Intent layer skipped)\n')
})

test('A14/F10: vg missing from PATH prints vg not found, a killed vg prints vg timed out, both exit 0', () => {
  const w = world()
  const missing = w.bake(['spec', 'intent', SPEC_ID, 'import'], {}, false)
  assert.equal(missing.status, 0, missing.stderr)
  assert.equal(missing.stdout, 'vg not found: Intent layer skipped\n')
  const killed = w.bake(['spec', 'intent', SPEC_ID, 'import'], { FAKE_VG_EXIT: 'signal' })
  assert.equal(killed.status, 0, killed.stderr)
  assert.equal(killed.stdout, 'vg timed out: Intent layer skipped\n')
})

test('spec intent: usage errors and an unknown spec end with 1 and do not call vg', () => {
  const w = world()
  assert.equal(w.bake(['spec', 'intent', SPEC_ID]).status, 1)
  assert.equal(w.bake(['spec', 'intent', SPEC_ID, 'write']).status, 1)
  assert.equal(w.bake(['spec', 'intent', '2026-01-01-none', 'check']).status, 1)
  assert.equal(w.called(), false)
})

test('A15/F12: mark approved writes the status line, then calls vg intent import -; a failing import keeps exit 0', () => {
  const w = world()
  const r = w.bake(['spec', 'mark', SPEC_ID, 'approved'], { FAKE_VG_EXIT: '1', FAKE_VG_ERR: 'lock held by another vg' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(w.status().at(-1).status, 'approved')
  assert.deepEqual(w.args(), ['intent import -'])
  assert.equal(r.stdout, `${SPEC_ID}: approved\nlock held by another vg (Intent layer skipped)\n`)
})

test('A15: mark with another status does not call vg', () => {
  const w = world()
  for (const s of ['implemented', 'draft', 'abandoned']) {
    const r = w.bake(['spec', 'mark', SPEC_ID, s])
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.stdout, `${SPEC_ID}: ${s}\n`)
  }
  assert.equal(w.called(), false)
})

test('A19/F13: a spec outside the repository skips vg for intent and mark; export ends with 1', () => {
  const w = world('user')
  for (const action of ['check', 'import']) {
    const r = w.bake(['spec', 'intent', SPEC_ID, action])
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.stdout, 'spec outside the repository: Intent layer skipped\n')
  }
  const m = w.bake(['spec', 'mark', SPEC_ID, 'approved'])
  assert.equal(m.status, 0, m.stderr)
  assert.equal(m.stdout, `${SPEC_ID}: approved\nspec outside the repository: Intent layer skipped\n`)
  assert.equal(w.status().at(-1).status, 'approved')
  const e = w.bake(['spec', 'export', SPEC_ID])
  assert.equal(e.status, 1)
  assert.match(e.stdout, /outside the repository/)
  assert.equal(w.called(), false)
})

test('D25: with an adapter that names no vg setting, approval calls vg and leaves the adapter file as it was', () => {
  const w = world()
  const adapterFile = path.join(w.home, 'adapters', 'tool.json')
  const before = fs.readFileSync(adapterFile, 'utf8')
  assert.doesNotMatch(before, /vg|intent/i)
  for (const args of [['spec', 'export', SPEC_ID], ['spec', 'intent', SPEC_ID, 'check'], ['spec', 'mark', SPEC_ID, 'approved']]) {
    const r = w.bake(args)
    assert.equal(r.status, 0, r.stderr)
  }
  assert.deepEqual(w.args(), ['intent check -', 'intent import -'])
  assert.equal(fs.readFileSync(adapterFile, 'utf8'), before)
  assert.deepEqual(fs.readdirSync(path.join(w.home, 'adapters')), ['tool.json'])
})

test('F10: run stops a command that outlives its timeout and returns 124, the code bake reads as vg timed out', () => {
  const started = Date.now()
  const r = run('sh', ['-c', 'sleep 5'], { timeoutMs: 300 })
  assert.equal(r.code, 124)
  assert.ok(Date.now() - started < 3000, 'run waited for the command instead of stopping it')
})

test('spec export piped to another program arrives whole, also over 64 KiB', () => {
  const w = world()
  const big = '# big\n\n### X10. 긴 사실\n- source: a.ts:1-2@abc1234\n\n' + '긴 본문 줄이다. '.repeat(12000) + '\n'
  fs.writeFileSync(path.join(w.repo, 'docs', 'specs', SPEC_ID, 'research', 'big.md'), big)
  const whole = w.bake(['spec', 'export', SPEC_ID]).stdout
  assert.ok(Buffer.byteLength(whole) > 65536)
  const env = { ...process.env, BAKE_HOME: w.home, BAKE_NO_NOTIFY: '1' }
  const piped = spawnSync('sh', ['-c', `node "${path.join(ROOT, 'bin', 'bake.ts')}" spec export ${SPEC_ID} | cat`], { cwd: w.repo, encoding: 'utf8', env, maxBuffer: 16 * 1024 * 1024 })
  assert.equal(piped.status, 0, piped.stderr)
  assert.equal(piped.stdout, whole)
  assert.ok(JSON.parse(piped.stdout).blocks.some((b: { id: string }) => b.id === 'X10'))
})

const TASK_ONE = '# 1\n\n## units\nD1, I1, D99, D1\n\n## files\n- `src/order.rs`\n- src/order.rs\n- test/order.spec.ts\n'
const TASK_TWO = '# 2\n\n## units\nD2\n\n## files\n- src/refund.rs\n'
const TASK_TEN = '# 10\n\n## units\nA1\n\n## files\n- docs/refund.md\n'
const WORK = [
  { items: ['D1', 'I1'], files: ['src/order.rs', 'test/order.spec.ts'] },
  { items: ['D2'], files: ['src/refund.rs'] },
  { items: ['A1'], files: ['docs/refund.md'] },
]

function withTaskFiles(where: 'repo' | 'user' = 'repo') {
  const w = world(where)
  w.writeTask('10-docs.md', TASK_TEN)
  w.writeTask('2-refund.md', TASK_TWO)
  w.writeTask('1-order.md', TASK_ONE)
  w.writeTask('3-no-files.md', '# 3\n\n## units\nF1\n')
  return w
}

test('D142: export and intent import carry work from the task files in the order of their numbers', () => {
  const bare = world()
  const before = bare.bake(['spec', 'export', SPEC_ID]).stdout
  assert.deepEqual(Object.keys(JSON.parse(before)), ['format', 'spec', 'file', 'blocks'])
  const w = withTaskFiles()
  const exported = w.bake(['spec', 'export', SPEC_ID])
  assert.equal(exported.status, 0, exported.stderr)
  const json = JSON.parse(exported.stdout)
  assert.equal(json.format, 1)
  assert.deepEqual(json.work, WORK)
  assert.equal(JSON.stringify({ ...json, work: undefined }, null, 2) + '\n', before)
  assert.equal(w.bake(['spec', 'intent', SPEC_ID, 'import']).status, 0)
  assert.equal(w.stdin(), exported.stdout)
})

test('D142: task files passes an approved spec to vg intent import - again, with and without --done', () => {
  const w = withTaskFiles()
  const id = w.newTask()
  const draft = w.bake(['task', 'files', id])
  assert.equal(draft.status, 0, draft.stderr)
  assert.equal(draft.stdout, 'task-files: 0 of 4\n')
  assert.equal(w.called(), false)
  for (const status of ['approved', 'implemented']) {
    assert.equal(w.bake(['spec', 'mark', SPEC_ID, status]).status, 0)
    w.forgetVg()
    const plain = w.bake(['task', 'files', id], { FAKE_VG_OUT: 'intent: 9 items, 3 work' })
    assert.equal(plain.status, 0, plain.stderr)
    assert.equal(plain.stdout, 'task-files: 0 of 4\nintent: 9 items, 3 work\n')
    assert.deepEqual(w.args(), ['intent import -'])
    assert.equal(w.vgCwd(), w.repo)
    assert.deepEqual(JSON.parse(w.stdin()).work, WORK)
    assert.equal(w.stdin(), w.bake(['spec', 'export', SPEC_ID]).stdout)
  }
  w.forgetVg()
  const done = w.bake(['task', 'files', id, '--done', '1-order.md'])
  assert.equal(done.status, 0, done.stderr)
  assert.equal(done.stdout, 'task-files: 1 of 4\n')
  assert.deepEqual(w.args(), ['intent import -'])
  w.forgetVg()
  const again = w.bake(['task', 'files', id, '--done', '1-order.md'])
  assert.equal(again.stdout, 'task-files: 1 of 4\n')
  assert.equal(w.called(), false)
})

test('D142: task files keeps its exit code and count line when vg fails, is missing, or times out', () => {
  const w = withTaskFiles()
  const id = w.newTask()
  w.bake(['spec', 'mark', SPEC_ID, 'approved'])
  const failing = w.bake(['task', 'files', id], { FAKE_VG_EXIT: '1', FAKE_VG_ERR: 'intent: work names D9, not in the spec' })
  assert.equal(failing.status, 0, failing.stderr)
  assert.equal(failing.stdout, 'task-files: 0 of 4\nintent: work names D9, not in the spec (Intent layer skipped)\n')
  const missing = w.bake(['task', 'files', id], {}, false)
  assert.equal(missing.status, 0, missing.stderr)
  assert.equal(missing.stdout, 'task-files: 0 of 4\nvg not found: Intent layer skipped\n')
  const killed = w.bake(['task', 'files', id, '--done', '2-refund.md'], { FAKE_VG_EXIT: 'signal' })
  assert.equal(killed.status, 0, killed.stderr)
  assert.equal(killed.stdout, 'task-files: 1 of 4\nvg timed out: Intent layer skipped\n')
})

test('D142: task files skips vg for an approved spec outside the repository', () => {
  const w = world('user')
  w.writeTask('1-order.md', TASK_ONE)
  const id = w.newTask()
  w.bake(['spec', 'mark', SPEC_ID, 'approved'])
  const r = w.bake(['task', 'files', id])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, 'task-files: 0 of 1\nspec outside the repository: Intent layer skipped\n')
  assert.equal(w.called(), false)
})
