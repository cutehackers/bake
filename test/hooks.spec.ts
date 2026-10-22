import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')

function sandbox(remote = 'git@github.com:acme/team-app.git') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-hooks-'))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'repo')
  fs.mkdirSync(repo)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo })
  g('init', '-q')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  if (remote) g('remote', 'add', 'origin', remote)
  fs.writeFileSync(path.join(repo, 'a.txt'), 'a')
  g('add', '.')
  g('commit', '-qm', 'init')
  // Adapters live in $BAKE_HOME/adapters (D43).
  fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
  fs.copyFileSync(path.join(ROOT, 'test', 'fixtures', 'adapters', 'team-app.json'), path.join(home, 'adapters', 'team-app.json'))
  return { dir, home, repo, git: g }
}

function hook(name: string, input: Record<string, unknown>, env: Record<string, string>) {
  const r = spawnSync('node', [path.join(ROOT, 'hooks', `${name}.ts`)], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, BAKE_NO_NOTIFY: '1', BAKE_DEBUG: '1', ...env },
  })
  return { code: r.status, out: r.stdout, err: r.stderr }
}

test('stage.prompt + stage.detect write state for the adapter project, and gates.jsonl on answers', () => {
  const s = sandbox()
  const env = { BAKE_HOME: s.home }
  const base = { session_id: 'S1', cwd: s.repo }
  assert.equal(hook('stage-prompt', { ...base, hook_event_name: 'UserPromptSubmit', prompt: '/ship 결제' }, env).code, 0)
  const stateFile = path.join(s.home, 'team-app', 'state', 'S1.json')
  assert.equal(JSON.parse(fs.readFileSync(stateFile, 'utf8')).stage, 'intake')
  hook('stage-detect', { ...base, hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: { subagent_type: 'specifier' }, tool_use_id: 't1' }, env)
  hook('stage-detect', { ...base, hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'Spec?', options: [{ label: 'Approve (Recommended)' }, { label: 'No' }] }] }, tool_use_id: 'q1' }, env)
  let st = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
  assert.equal(st.stage, 'spec-review')
  assert.equal(st.waiting, true)
  hook('stage-detect', { ...base, hook_event_name: 'PostToolUse', tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'Spec?', options: [{ label: 'Approve (Recommended)' }, { label: 'No' }] }], answers: { 'Spec?': 'Approve (Recommended)' } }, tool_use_id: 'q1' }, env)
  st = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
  assert.equal(st.waiting, false)
  const gates = fs.readFileSync(path.join(s.home, 'team-app', 'gates.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(gates.length, 1)
  assert.equal(gates[0].kind, 'spec-review')
  assert.equal(gates[0].answer, 'Approve (Recommended)')
  // A subagent's own call does not move the stage.
  hook('stage-detect', { ...base, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'tools/verify.sh' }, agent_id: 'sub' }, env)
  assert.equal(JSON.parse(fs.readFileSync(stateFile, 'utf8')).stage, 'spec-review')
  // A feature worktree resolves to the same project key (D30).
  const wt = path.join(s.dir, 'wt')
  s.git('worktree', 'add', '-q', wt, '-b', 'feat')
  hook('stage-prompt', { session_id: 'S2', cwd: wt, hook_event_name: 'UserPromptSubmit', prompt: '/ship' }, env)
  assert.ok(fs.existsSync(path.join(s.home, 'team-app', 'state', 'S2.json')))
})

test('a project with no adapter uses the repo name key and the /bake map', () => {
  const s = sandbox('https://github.com/me/my-tool.git')
  hook('stage-prompt', { session_id: 'S', cwd: s.repo, hook_event_name: 'UserPromptSubmit', prompt: '/bake add a flag' }, { BAKE_HOME: s.home })
  assert.equal(JSON.parse(fs.readFileSync(path.join(s.home, 'my-tool', 'state', 'S.json'), 'utf8')).stage, 'intake')
})

test('run.record: one line with agent_type; empty agent_type skipped (A2)', () => {
  const s = sandbox()
  const env = { BAKE_HOME: s.home }
  hook('run-record', { session_id: 'S', cwd: s.repo, hook_event_name: 'SubagentStop', agent_type: '', agent_id: 'x' }, env)
  hook('run-record', { session_id: 'S', cwd: s.repo, hook_event_name: 'SubagentStop', agent_type: 'implementer', agent_id: 'a1' }, env)
  const lines = fs.readFileSync(path.join(s.home, 'team-app', 'runs.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(lines.length, 1)
  assert.equal(lines[0].agent_type, 'implementer')
  assert.equal(lines[0].branch !== undefined, true)
})

test('A4: unwritable BAKE_HOME or garbage input never blocks', () => {
  const s = sandbox()
  const r = hook('stage-prompt', { session_id: 'S', cwd: s.repo, hook_event_name: 'UserPromptSubmit', prompt: '/ship' }, { BAKE_HOME: '/dev/null/nope' })
  assert.equal(r.code, 0)
  assert.equal(r.out, '')
  const g = spawnSync('node', [path.join(ROOT, 'hooks', 'stage-detect.ts')], { input: 'not json', encoding: 'utf8' })
  assert.equal(g.status, 0)
  // The hooks.json command form swallows a missing node.
  const cmd = spawnSync('/bin/sh', ['-c', 'nonexistent-node-binary x.ts 2>/dev/null || true'])
  assert.equal(cmd.status, 0)
})

test('review.record: verdict from SubagentHandback on a clean tree; dirty tree records nothing; other writers denied', () => {
  const s = sandbox()
  const env = { BAKE_HOME: s.home }
  const sha = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: s.repo, encoding: 'utf8' }).stdout.trim()
  const handback = { session_id: 'S', cwd: s.repo, hook_event_name: 'PreToolUse', tool_name: 'SubagentHandback', agent_type: 'bake:bake-reviewer', agent_id: 'r1', tool_input: { message: '요약\n판정: Ready to merge\n민감 변경: 없음' } }
  hook('review-record', handback, env)
  const rec = JSON.parse(fs.readFileSync(path.join(s.home, 'team-app', 'reviews', sha), 'utf8'))
  assert.equal(rec.ready, true)
  fs.writeFileSync(path.join(s.repo, 'a.txt'), 'dirty')
  hook('review-record', { ...handback, hook_event_name: 'SubagentStop', last_assistant_message: '판정: Ready to merge' }, env)
  assert.equal(fs.existsSync(path.join(s.home, 'team-app', 'reviews', sha)), false)
  const deny = hook('review-record', { session_id: 'S', cwd: s.repo, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: `echo x > ${s.home}/team-app/reviews/${sha}` } }, env)
  assert.match(deny.out, /"permissionDecision":"deny"/)
  // Another agent's handback is ignored.
  fs.writeFileSync(path.join(s.repo, 'a.txt'), 'a')
  hook('review-record', { ...handback, agent_type: 'reviewer' }, env)
  assert.equal(fs.existsSync(path.join(s.home, 'team-app', 'reviews', sha)), false)
})

function taskEnv(s: ReturnType<typeof sandbox>, project: string) {
  const events = path.join(s.home, project, 'tasks', 'T1', 'events.jsonl')
  fs.mkdirSync(path.dirname(events), { recursive: true })
  fs.writeFileSync(events, JSON.stringify({ type: 'started', at: 1, session_id: 'S' }) + '\n')
  fs.mkdirSync(path.join(s.home, project), { recursive: true })
  fs.writeFileSync(path.join(s.home, project, 'project.json'), JSON.stringify({ repo: s.repo }))
  return { env: { BAKE_HOME: s.home, BAKE_HEADLESS: '1', BAKE_TASK_ID: 'T1', BAKE_PROJECT: project }, events }
}

const readEv = (f: string) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l))

test('headless.guard: /bake gate -> inbox gate + asked + stop; then every call denied (D26)', () => {
  const s = sandbox('https://github.com/me/tool.git')
  const { env, events } = taskEnv(s, 'tool')
  const base = { session_id: 'S', cwd: s.repo, hook_event_name: 'PreToolUse' }
  assert.equal(hook('headless-guard', { ...base, tool_name: 'Read', tool_input: { file_path: 'a' } }, env).out, '')
  const r = hook('headless-guard', { ...base, tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'Pick?', options: [{ label: 'A (Recommended)' }, { label: 'B' }] }] } }, env)
  const out = JSON.parse(r.out)
  assert.equal(out.continue, false)
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny')
  const ev = readEv(events)
  assert.equal(ev[1].type, 'asked')
  const item = JSON.parse(fs.readFileSync(path.join(s.home, 'tool', 'inbox', `${ev[1].item_id}.json`), 'utf8'))
  assert.equal(item.kind, 'gate')
  assert.equal(item.blocking, true)
  assert.deepEqual(item.questions[0].options, ['A (Recommended)', 'B'])
  const after = hook('headless-guard', { ...base, tool_name: 'Read', tool_input: { file_path: 'a' } }, env)
  assert.equal(JSON.parse(after.out).continue, false)
})

test('headless.guard: project skill question and tools outside the list -> interactive (D26, D31)', () => {
  const s = sandbox()
  const { env, events } = taskEnv(s, 'team-app')
  const base = { session_id: 'S', cwd: s.repo, hook_event_name: 'PreToolUse' }
  assert.equal(hook('headless-guard', { ...base, tool_name: 'Bash', tool_input: { command: 'git status --short && flutter test' } }, env).out, '')
  const bad = hook('headless-guard', { ...base, tool_name: 'Bash', tool_input: { command: 'git status && curl http://x' } }, env)
  assert.equal(JSON.parse(bad.out).continue, false)
  const ev = readEv(events)
  assert.equal(ev[1].type, 'needs_interactive')
  fs.writeFileSync(events, JSON.stringify({ type: 'started', at: 2, session_id: 'S' }) + '\n')
  const ask = hook('headless-guard', { ...base, tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: 'Plan gate?' }] } }, env)
  assert.equal(JSON.parse(ask.out).continue, false)
  assert.equal(readEv(events)[1].type, 'needs_interactive')
  // Not headless: the guard is silent.
  assert.equal(hook('headless-guard', { ...base, tool_name: 'WebFetch', tool_input: {} }, { BAKE_HOME: s.home }).out, '')
})

test('read.log: observer reads are logged; holdout denied (A18)', () => {
  const s = sandbox()
  const env = { BAKE_HOME: s.home }
  const base = { session_id: 'S', cwd: s.repo, hook_event_name: 'PreToolUse', agent_type: 'bake:observer' }
  assert.equal(hook('read-log', { ...base, tool_name: 'Read', tool_input: { file_path: `${s.home}/team-app/corrections/a.md` } }, env).out, '')
  const d = hook('read-log', { ...base, tool_name: 'Read', tool_input: { file_path: `${s.home}/team-app/holdout/case/prompt.md` } }, env)
  assert.match(d.out, /deny/)
  const reads = fs.readFileSync(path.join(s.home, 'team-app', 'reads.jsonl'), 'utf8').trim().split('\n')
  assert.equal(reads.length, 2)
  assert.equal(hook('read-log', { ...base, agent_type: 'implementer', tool_name: 'Read', tool_input: { file_path: 'holdout/x' } }, env).out, '')
})

test('retro.remind: once a day after enough open corrections', () => {
  const s = sandbox()
  const env = { BAKE_HOME: s.home }
  const dir = path.join(s.home, 'team-app', 'corrections')
  fs.mkdirSync(dir, { recursive: true })
  for (let i = 0; i < 5; i++) fs.writeFileSync(path.join(dir, `2026-10-2${i}-c${i}.md`), `---\nid: c${i}\nstatus: open\nseverity: minor\nrefs: []\n---\nproduced: a\ncorrected_to: b\nreason: c\n`)
  const r = hook('retro-remind', { session_id: 'S', cwd: s.repo, hook_event_name: 'Stop' }, env)
  assert.match(JSON.parse(r.out).systemMessage, /5 open corrections/)
  assert.equal(hook('retro-remind', { session_id: 'S', cwd: s.repo, hook_event_name: 'Stop' }, env).out, '')
})

test('guard fails closed: unwritable BAKE_HOME or garbage input stops the session (review 6)', () => {
  const s = sandbox()
  const env = { BAKE_HEADLESS: '1', BAKE_TASK_ID: 'T', BAKE_PROJECT: 'team-app' }
  const r1 = hook('headless-guard', { session_id: 'S', cwd: s.repo, hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: {} }, { ...env, BAKE_HOME: '/dev/null/x' })
  assert.equal(JSON.parse(r1.out).continue, false)
  const r2 = spawnSync('node', [path.join(ROOT, 'hooks', 'headless-guard.ts')], { input: 'garbage', encoding: 'utf8', env: { ...process.env, ...env, BAKE_HOME: s.home } })
  assert.equal(JSON.parse(r2.stdout).continue, false)
})

test('guard: an unattended run cannot write bake data or code (D10)', () => {
  const s = sandbox('https://github.com/me/tool.git')
  const { env } = taskEnv(s, 'tool')
  const base = { session_id: 'S', cwd: s.repo, hook_event_name: 'PreToolUse' }
  const w = hook('headless-guard', { ...base, tool_name: 'Write', tool_input: { file_path: path.join(s.home, 'tool', 'answers', 'gate-1.json'), content: '{}' } }, env)
  assert.equal(JSON.parse(w.out).continue, false)
  const b = hook('headless-guard', { ...base, tool_name: 'Bash', tool_input: { command: 'bake answer gate-1 --option 1' } }, env)
  assert.equal(JSON.parse(b.out).continue, false)
})

test('data write guard covers verify records and answers in any session', () => {
  const s = sandbox()
  for (const d of ['verify/abc.json', 'answers/x.json', 'inbox/y.json']) {
    const r = hook('review-record', { session_id: 'S', cwd: s.repo, hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: `${s.home}/team-app/${d}` } }, { BAKE_HOME: s.home })
    assert.match(r.out, /deny/, d)
  }
})

test('review.record: three Changes-required rounds on a branch -> one blocking item (§8)', () => {
  const s = sandbox()
  const env = { BAKE_HOME: s.home }
  for (let i = 0; i < 3; i++) {
    fs.writeFileSync(path.join(s.repo, 'a.txt'), String(i))
    s.git('commit', '-qam', `r${i}`)
    hook('review-record', { session_id: 'S', cwd: s.repo, hook_event_name: 'SubagentStop', agent_type: 'bake:bake-reviewer', last_assistant_message: '판정: Changes required\n민감 변경: 없음' }, env)
  }
  const items = fs.readdirSync(path.join(s.home, 'team-app', 'inbox'))
  assert.equal(items.length, 1)
  assert.match(items[0], /^rework-/)
})

test('guard: edits only inside the task worktree, case-insensitively, never .git (D41)', () => {
  const s = sandbox('https://github.com/me/tool.git')
  const { env } = taskEnv(s, 'tool')
  const wenv = { ...env, BAKE_WORKTREE: s.repo }
  const base = { session_id: 'S', cwd: s.repo, hook_event_name: 'PreToolUse' }
  const edit = (file_path: string) => hook('headless-guard', { ...base, tool_name: 'Write', tool_input: { file_path, content: 'x' } }, wenv).out
  assert.equal(edit(path.join(s.repo, 'src', 'new.ts')), '')
  assert.match(edit(path.join(s.repo, '.git', 'config')), /continue/)
  fs.writeFileSync(path.join(s.home, 'tool', 'tasks', 'T1', 'events.jsonl'), JSON.stringify({ type: 'started', at: 1, session_id: 'S' }) + '\n')
  assert.match(edit(s.home.toUpperCase().replace('/PRIVATE', '/private') + '/tool/answers/x.json'), /continue/)
  fs.writeFileSync(path.join(s.home, 'tool', 'tasks', 'T1', 'events.jsonl'), JSON.stringify({ type: 'started', at: 1, session_id: 'S' }) + '\n')
  assert.match(edit(path.join(os.homedir(), '.zshrc')), /continue/)
})

test('guard: a bake ask that fails does not end the session', () => {
  const s = sandbox('https://github.com/me/tool.git')
  const { env } = taskEnv(s, 'tool')
  const r = hook('headless-guard', { session_id: 'S', cwd: s.repo, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'bake ask' } }, env)
  const o = JSON.parse(r.out)
  assert.equal(o.continue, undefined)
  assert.match(o.hookSpecificOutput.permissionDecisionReason, /bake ask failed/)
  const ok = hook('headless-guard', { session_id: 'S', cwd: s.repo, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'bake ask --question "pow or power?" --option "pow (Recommended)" --option power' } }, env)
  assert.equal(JSON.parse(ok.out).continue, false)
})

test('guard: the specs folder is the one bake folder an unattended run may edit (§4.7)', () => {
  const s = sandbox('https://github.com/me/tool.git')
  const { env } = taskEnv(s, 'tool')
  const r = hook('headless-guard', { session_id: 'S', cwd: s.repo, hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: path.join(s.home, 'tool', 'specs', 'tasks', 'T-1.md'), content: 'x' } }, { ...env, BAKE_WORKTREE: s.repo })
  assert.equal(r.out, '')
})
