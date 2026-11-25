// spec 2026-11-12 A16: stage.detect recognises artifacts from adapter `layout` templates (D9, main:D68).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { templateRegex } from '../lib/speclayout.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const KEY = 'my-tool'
const TASK = '20261112-layout-flag-ab12'
const FLAT = { spec: 'plans/specs/{id}.md', tasks: '.work/{id}/st-{n}-{slug}.md' }

test('A16: a flat template regex matches its paths only', () => {
  const spec = new RegExp(templateRegex(FLAT.spec))
  const tasks = new RegExp(templateRegex(FLAT.tasks))
  assert.ok(spec.test('plans/specs/2026-11-12-flag.md'))
  assert.ok(tasks.test('.work/2026-11-12-flag/st-3-add-it.md'))
  // A slash inside a placeholder.
  assert.ok(!spec.test('plans/specs/2026-11-12/flag.md'))
  assert.ok(!tasks.test('.work/2026/11-12/st-3-add-it.md'))
  assert.ok(!tasks.test('.work/2026-11-12-flag/st-3-add/it.md'))
  // Segments before or after.
  assert.ok(!spec.test('x/plans/specs/2026-11-12-flag.md'))
  assert.ok(!spec.test('plans/specs/2026-11-12-flag.md/more'))
  assert.ok(!tasks.test('.work/2026-11-12-flag/st-3-add-it.md/x'))
  assert.ok(!tasks.test('repo/.work/2026-11-12-flag/st-3-add-it.md'))
  // A literal `.` changed.
  assert.ok(!spec.test('plans/specs/2026-11-12-flagxmd'))
  assert.ok(!tasks.test('xwork/2026-11-12-flag/st-3-add-it.md'))
})

function sandbox(extra: Record<string, unknown>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-stagelayout-'))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'repo')
  fs.mkdirSync(repo)
  fs.mkdirSync(home)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo })
  g('init', '-q')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  g('remote', 'add', 'origin', 'https://github.com/me/my-tool.git')
  fs.writeFileSync(path.join(repo, 'a.txt'), 'a')
  g('add', '.')
  g('commit', '-qm', 'init')
  const a = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/adapters/team-app.json'), 'utf8'))
  fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
  fs.writeFileSync(path.join(home, 'adapters', `${KEY}.json`), JSON.stringify({ ...a, project: KEY, match: { remote: 'github.com/me/my-tool' }, ...extra }))
  const events = path.join(home, KEY, 'tasks', TASK, 'events.jsonl')
  const lines = (): Record<string, unknown>[] => (fs.existsSync(events) ? fs.readFileSync(events, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
  const artifacts = () => lines().filter((l) => l.type === 'artifact').map((l) => [l.kind, l.path])
  const created = () => {
    fs.mkdirSync(path.dirname(events), { recursive: true })
    fs.appendFileSync(events, JSON.stringify({ type: 'created', at: Date.now(), mode: 'interactive', title: 'flag', project: KEY }) + '\n')
  }
  const inbox = (): Record<string, unknown>[] => {
    const d = path.join(home, KEY, 'inbox')
    return fs.existsSync(d) ? fs.readdirSync(d).map((f) => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'))) : []
  }
  return { home, repo, artifacts, created, inbox }
}

function session(s: ReturnType<typeof sandbox>, sid: string) {
  const base = { session_id: sid, cwd: s.repo }
  const run = (input: Record<string, unknown>) => {
    const env: Record<string, string | undefined> = { ...process.env, BAKE_HOME: s.home, BAKE_NO_NOTIFY: '1' }
    delete env.BAKE_TASK_ID
    delete env.BAKE_ADAPTERS_DIR
    const r = spawnSync('node', [path.join(ROOT, 'hooks', 'stage-detect.ts')], { input: JSON.stringify({ ...base, ...input }), encoding: 'utf8', env: env as NodeJS.ProcessEnv })
    return { code: r.status, out: r.stdout, err: r.stderr }
  }
  const prompt = (text: string) => {
    const env: Record<string, string | undefined> = { ...process.env, BAKE_HOME: s.home, BAKE_NO_NOTIFY: '1' }
    delete env.BAKE_TASK_ID
    delete env.BAKE_ADAPTERS_DIR
    return spawnSync('node', [path.join(ROOT, 'hooks', 'stage-prompt.ts')], { input: JSON.stringify({ ...base, hook_event_name: 'UserPromptSubmit', prompt: text }), encoding: 'utf8', env: env as NodeJS.ProcessEnv })
  }
  return {
    prompt,
    pre: (tool: string, input: Record<string, unknown>) => run({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input }),
    sub: (tool: string, input: Record<string, unknown>) => run({ agent_id: 'agent-1', hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input }),
    bash: (command: string, stdout = '') => {
      run({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } })
      return run({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '', interrupted: false } })
    },
  }
}

test('A16: a layout adapter links the spec file and the task folder', () => {
  const s = sandbox({ layout: FLAT })
  const a = session(s, 'SA')
  a.prompt('/team-flow add a flag')
  s.created()
  a.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  a.pre('Write', { file_path: path.join(s.repo, 'plans/specs/2026-11-12-flag.md'), content: 'x' })
  a.sub('Write', { file_path: path.join(s.repo, '.work/2026-11-12-flag/st-1-a.md') })
  a.sub('Write', { file_path: path.join(s.repo, '.work/2026-11-12-flag/st-2-b.md') })
  // Not the layout's paths.
  a.pre('Write', { file_path: path.join(s.repo, 'plans/specs/2026-11-12/flag.md') })
  a.pre('Write', { file_path: path.join(s.repo, '.work/2026-11-12-flag/notes.md') })
  assert.deepEqual(s.artifacts(), [
    ['spec', 'plans/specs/2026-11-12-flag.md'],
    ['tasks', '.work/2026-11-12-flag'],
  ])
})

test('A16: past slice, a main-session write to the layout spec counts as an approved spec edit', () => {
  const s = sandbox({ layout: FLAT })
  const a = session(s, 'SA')
  a.prompt('/team-flow add a flag')
  s.created()
  a.bash('bake task new "add a flag"', `task: ${TASK}\n`)
  a.pre('Agent', { subagent_type: 'tasker' })
  a.pre('Edit', { file_path: path.join(s.repo, 'plans/specs/2026-11-12-flag.md') })
  assert.equal(s.inbox().length, 0)
  a.pre('Agent', { subagent_type: 'bake-implementer' })
  assert.deepEqual(s.inbox().map((i) => [i.kind, i.blocking]), [['mixed-flow', false]])
})

test('A17: with layout beside old fields, only layout paths link; the hook stays silent', () => {
  const OLD = { spec: '^old/specs/[^/]+\\.md$', tasks: '^old/tasks/[^/]+\\.md$' }
  for (const extra of [{ specs_dir: 'old/specs' }, { artifacts: { spec: OLD.spec } }, { artifacts: { tasks: OLD.tasks } }]) {
    const s = sandbox({ layout: FLAT, ...extra })
    const a = session(s, 'SA')
    a.prompt('/team-flow add a flag')
    s.created()
    a.bash('bake task new "add a flag"', `task: ${TASK}\n`)
    for (const f of ['old/specs/2026-11-12-flag.md', 'old/specs/2026-11-12-flag/spec.md', 'old/tasks/1-a.md']) {
      const r = a.pre('Write', { file_path: path.join(s.repo, f) })
      assert.equal(r.code, 0)
      assert.equal(r.out, '', JSON.stringify(extra))
      assert.equal(r.err, '', JSON.stringify(extra))
    }
    assert.deepEqual(s.artifacts(), [], JSON.stringify(extra))
    // stage_map from the same adapter still moves the stage.
    a.pre('Agent', { subagent_type: 'tasker' })
    const st = JSON.parse(fs.readFileSync(path.join(s.home, KEY, 'state', 'SA.json'), 'utf8'))
    assert.equal(st.stage, 'slice')
    assert.equal(st.skill, 'team-flow')
    a.pre('Write', { file_path: path.join(s.repo, 'plans/specs/2026-11-12-flag.md') })
    assert.deepEqual(s.artifacts(), [['spec', 'plans/specs/2026-11-12-flag.md']], JSON.stringify(extra))
  }
})
