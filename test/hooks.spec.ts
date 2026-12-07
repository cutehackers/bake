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
  assert.equal(hook('stage-prompt', { ...base, hook_event_name: 'UserPromptSubmit', prompt: '/team-flow 결제' }, env).code, 0)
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
  hook('stage-prompt', { session_id: 'S2', cwd: wt, hook_event_name: 'UserPromptSubmit', prompt: '/team-flow' }, env)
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
  const r = hook('stage-prompt', { session_id: 'S', cwd: s.repo, hook_event_name: 'UserPromptSubmit', prompt: '/team-flow' }, { BAKE_HOME: '/dev/null/nope' })
  assert.equal(r.code, 0)
  assert.equal(r.out, '')
  const g = spawnSync('node', [path.join(ROOT, 'hooks', 'stage-detect.ts')], { input: 'not json', encoding: 'utf8' })
  assert.equal(g.status, 0)
  // The hooks.json command form swallows a missing node.
  const cmd = spawnSync('/bin/sh', ['-c', 'nonexistent-node-binary x.ts 2>/dev/null || true'])
  assert.equal(cmd.status, 0)
})

test('A-14: stage.detect exits 0 when the inbox or the state file cannot be written; hooks.json events unchanged', () => {
  // Two implement calls with no slice call in a bound run give a mixed-flow warning (D69 (a)).
  const run = (s: ReturnType<typeof sandbox>) => {
    const env = { BAKE_HOME: s.home }
    const base = { session_id: 'S1', cwd: s.repo }
    const codes = [hook('stage-prompt', { ...base, hook_event_name: 'UserPromptSubmit', prompt: '/team-flow 결제' }, env).code]
    for (const agent of ['specifier', 'implementer', 'implementer']) {
      const r = hook('stage-detect', { ...base, hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: { subagent_type: agent } }, env)
      codes.push(r.code)
      assert.equal(r.out, '')
    }
    return codes
  }
  // The inbox folder is a file: the warning is lost, the state still records it.
  const s = sandbox()
  fs.mkdirSync(path.join(s.home, 'team-app'), { recursive: true })
  fs.writeFileSync(path.join(s.home, 'team-app', 'inbox'), '')
  assert.deepEqual(run(s), [0, 0, 0, 0])
  const st = JSON.parse(fs.readFileSync(path.join(s.home, 'team-app', 'state', 'S1.json'), 'utf8'))
  assert.equal(st.stage, 'implement')
  assert.deepEqual(st.flow.warned, ['a'])
  // The state folder is a file: nothing can be kept, every call still exits 0.
  const t = sandbox()
  fs.mkdirSync(path.join(t.home, 'team-app'), { recursive: true })
  fs.writeFileSync(path.join(t.home, 'team-app', 'state'), '')
  assert.deepEqual(run(t), [0, 0, 0, 0])
  // No hook event was added (D71: no SessionEnd).
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'hooks', 'hooks.json'), 'utf8'))
  assert.deepEqual(Object.keys(cfg.hooks).sort(), ['PostToolUse', 'PostToolUseFailure', 'PreToolUse', 'SessionStart', 'Stop', 'SubagentStop', 'UserPromptSubmit'])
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

// candidate.record (D55): spec 2026-10-29-self-improve-candidates A-8–A-12, A-14, A-24.
function candEnv(s: ReturnType<typeof sandbox>, extra: Record<string, string> = {}) {
  // The tests may themselves run under claude -p, whose entrypoint marks a session nobody types into (D118).
  return { BAKE_HOME: s.home, BAKE_HEADLESS: '', BAKE_TASK_ID: '', CLAUDE_CODE_ENTRYPOINT: 'cli', ...extra }
}

function candidates(s: ReturnType<typeof sandbox>): Record<string, unknown>[] {
  const f = path.join(s.home, 'team-app', 'candidates.jsonl')
  if (!fs.existsSync(f)) return []
  return fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
}

// D123: the `prompt` source is off unless the adapter turns it on.
function promptSignalsOn(s: ReturnType<typeof sandbox>) {
  const f = path.join(s.home, 'adapters', 'team-app.json')
  const a = JSON.parse(fs.readFileSync(f, 'utf8'))
  fs.writeFileSync(f, JSON.stringify({ ...a, candidates: { prompt_signals: true } }))
}

function snapshot(dir: string, skip: string): Map<string, string> {
  const out = new Map<string, string>()
  const walk = (d: string) => {
    if (!fs.existsSync(d)) return
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name)
      if (e.isDirectory()) {
        out.set(f + '/', '')
        walk(f)
      } else if (f !== skip) out.set(f, fs.readFileSync(f, 'utf8'))
    }
  }
  walk(dir)
  return out
}

test('candidate.record: a correcting prompt -> one masked prompt line; bake commands, plain prompts and headless runs none (A-8, A-24)', () => {
  const s = sandbox()
  promptSignalsOn(s)
  const base = { session_id: 'S', cwd: s.repo, hook_event_name: 'UserPromptSubmit' }
  const token = 'ghp_' + 'a'.repeat(36)
  assert.equal(hook('candidate-record', { ...base, prompt: `아니 그 파일 말고 ${token}` }, candEnv(s)).code, 0)
  const lines = candidates(s)
  assert.equal(lines.length, 1)
  const c = lines[0]
  for (const k of ['id', 'at', 'project', 'session_id', 'task_id', 'stage', 'uncertain', 'source', 'signal', 'key', 'summary', 'text', 'refs']) assert.ok(k in c, k)
  assert.equal(c.source, 'prompt')
  assert.equal(c.project, 'team-app')
  assert.equal(c.session_id, 'S')
  assert.equal(c.task_id, null)
  assert.equal(c.stage, null)
  assert.equal(c.uncertain, false)
  assert.equal(typeof c.signal, 'string')
  assert.match(String(c.key), /^prompt:S:\d+$/)
  assert.deepEqual(c.refs, [])
  assert.ok(!String(c.text).includes(token))
  assert.match(String(c.text), /\[REDACTED:/)
  assert.ok(String(c.summary).length > 0)
  hook('candidate-record', { ...base, prompt: '/bake-note 아니' }, candEnv(s))
  hook('candidate-record', { ...base, prompt: '좋아' }, candEnv(s))
  hook('candidate-record', { ...base, prompt: '아니 다시 해' }, candEnv(s, { BAKE_HEADLESS: '1' }))
  assert.equal(candidates(s).length, 1)
})

test('candidate.record: task notifications and claude -p sessions give no prompt line (D118)', () => {
  const s = sandbox()
  promptSignalsOn(s)
  const base = { session_id: 'S', cwd: s.repo, hook_event_name: 'UserPromptSubmit' }
  hook('candidate-record', { ...base, prompt: '<task-notification>\n<result>wrong file, use the other one instead</result>\n</task-notification>' }, candEnv(s))
  hook('candidate-record', { ...base, prompt: 'Another Claude session sent a message:\n<cross-session-message>그거 말고</cross-session-message>' }, candEnv(s))
  hook('candidate-record', { ...base, prompt: 'Extract facts. Do not invent anything.' }, candEnv(s, { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }))
  assert.equal(candidates(s).length, 0)
  hook('candidate-record', { ...base, prompt: '아니 다시 해' }, candEnv(s))
  assert.equal(candidates(s).length, 1)
})

test('candidate.record: no adapter -> nothing written and no project folder (D123)', () => {
  const s = sandbox('git@github.com:acme/other-app.git')
  const base = { session_id: 'S', cwd: s.repo }
  hook('candidate-record', { ...base, hook_event_name: 'UserPromptSubmit', prompt: '아니 그거 말고' }, candEnv(s))
  const ask = { ...base, hook_event_name: 'PostToolUse', tool_name: 'AskUserQuestion', tool_use_id: 'q1', tool_input: { questions: [{ question: 'Spec?', options: [{ label: 'Approve (Recommended)' }, { label: 'No' }] }], answers: { 'Spec?': 'No' } } }
  hook('candidate-record', ask, candEnv(s))
  hook('candidate-record', { ...base, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_use_id: 'b1', tool_input: { command: 'git revert HEAD --no-edit' }, tool_response: { stdout: '[main 1234567] Revert "x"' } }, candEnv(s))
  assert.deepEqual(fs.readdirSync(s.home), ['adapters'])
})

test('candidate.record: the prompt source is off unless the adapter turns it on (D123)', () => {
  const s = sandbox()
  const base = { session_id: 'S', cwd: s.repo, hook_event_name: 'UserPromptSubmit' }
  hook('candidate-record', { ...base, prompt: '아니 그 파일 말고' }, candEnv(s))
  assert.equal(candidates(s).length, 0)
  promptSignalsOn(s)
  hook('candidate-record', { ...base, prompt: '아니 그 파일 말고' }, candEnv(s))
  assert.equal(candidates(s).length, 1)
})

test('candidate.record: a failed bake verify and a git revert -> one line each; passing verify and revert --abort none (D123)', () => {
  const s = sandbox()
  const base = { session_id: 'S', cwd: s.repo, tool_name: 'Bash' }
  const sha = 'a'.repeat(40)
  hook('candidate-record', { ...base, hook_event_name: 'PostToolUse', tool_use_id: 'v0', tool_input: { command: 'bake verify' }, tool_response: { stdout: `verify: exit 0, 3 test(s) ran at ${sha} clean` } }, candEnv(s))
  hook('candidate-record', { ...base, hook_event_name: 'PostToolUse', tool_use_id: 'r0', tool_input: { command: 'git revert --abort' }, tool_response: { stdout: '' } }, candEnv(s))
  assert.equal(candidates(s).length, 0)
  hook('candidate-record', { ...base, hook_event_name: 'PostToolUse', tool_use_id: 'v1', tool_input: { command: 'bin/bake verify' }, tool_response: { stdout: `verify: exit 1, 3 test(s) ran at ${sha} clean` } }, candEnv(s))
  hook('candidate-record', { ...base, hook_event_name: 'PostToolUseFailure', tool_use_id: 'v2', tool_input: { command: 'bake verify' }, error: `Exit code 1\nverify: exit 2, 0 test(s) ran at ${sha} dirty` }, candEnv(s))
  hook('candidate-record', { ...base, hook_event_name: 'PostToolUse', tool_use_id: 'r1', agent_id: 'sub', tool_input: { command: 'git revert HEAD~1 --no-edit' }, tool_response: { stdout: '[feat 1234567] Revert "x"' } }, candEnv(s))
  hook('candidate-record', { ...base, hook_event_name: 'PostToolUse', tool_use_id: 'r1', tool_input: { command: 'git revert HEAD~1 --no-edit' }, tool_response: { stdout: '' } }, candEnv(s))
  const lines = candidates(s)
  assert.deepEqual(lines.map((l) => [l.source, l.key]), [['verify', 'verify:v1'], ['verify', 'verify:v2'], ['revert', 'revert:r1']])
  for (const l of lines) assert.ok(String(l.summary).length > 0)
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'hooks', 'hooks.json'), 'utf8'))
  const post = cfg.hooks.PostToolUse as { matcher?: string; hooks: { command: string }[] }[]
  const bash = post.find((e) => e.matcher === 'Bash' && e.hooks.some((h) => h.command.includes('candidate-record.ts')))
  assert.ok(bash, 'PostToolUse Bash runs candidate.record')
  assert.match(bash!.hooks[0].command, /bake verify/)
  assert.match(bash!.hooks[0].command, /git revert/)
})

test('candidate.record: a rework line carries the last human prompt from the transcript (D118)', () => {
  const s = sandbox()
  const stateDir = path.join(s.home, 'team-app', 'state')
  fs.mkdirSync(stateDir, { recursive: true })
  const state = { session_id: 'S', project: 'team-app', stage: 'verify', route: [], done: [], waiting: false, uncertain: false, actor: 'agent', rework: null, rounds: { 'handoff>verify': 1 }, task_id: null }
  fs.writeFileSync(path.join(stateDir, 'S.json'), JSON.stringify(state))
  const transcript = path.join(s.home, 'transcript.jsonl')
  fs.writeFileSync(
    transcript,
    [
      { type: 'user', origin: { kind: 'human' }, message: { role: 'user', content: '설정 화면 여백도 틀렸어' } },
      { type: 'user', isMeta: true, message: { role: 'user', content: '<task-notification>done</task-notification>' } },
    ].map((l) => JSON.stringify(l)).join('\n') + '\n',
  )
  hook('candidate-record', { session_id: 'S', cwd: s.repo, hook_event_name: 'Stop', transcript_path: transcript }, candEnv(s))
  const [c] = candidates(s)
  assert.equal(c.source, 'rework')
  assert.equal(c.summary, 'handoff에서 verify로 되돌아갔다(1회째). 직전 요청: "설정 화면 여백도 틀렸어"')
  assert.equal(c.text, 'rework handoff -> verify, round 1 / prompt: 설정 화면 여백도 틀렸어')
})

test('candidate.record: a gate answer that differs from the recommendation -> one gate line, once; subagent questions none (A-9, A-24)', () => {
  const s = sandbox()
  const ask = {
    session_id: 'S',
    cwd: s.repo,
    hook_event_name: 'PostToolUse',
    tool_name: 'AskUserQuestion',
    tool_use_id: 'q1',
    tool_input: { questions: [{ question: 'Spec?', options: [{ label: 'Approve (Recommended)' }, { label: 'Revise' }] }], answers: { 'Spec?': 'Revise' } },
  }
  hook('candidate-record', ask, candEnv(s))
  hook('candidate-record', ask, candEnv(s))
  let lines = candidates(s)
  assert.equal(lines.length, 1)
  assert.equal(lines[0].source, 'gate')
  assert.equal(lines[0].key, 'gate:q1:1')
  assert.ok(String(lines[0].summary).length > 0)
  hook('candidate-record', { ...ask, tool_use_id: 'q2', agent_id: 'sub' }, candEnv(s))
  lines = candidates(s)
  assert.equal(lines.length, 1)
})

test('candidate.record: a reviewer verdict that is not ready -> one review line from handback and stop; other agents none (A-10, A-24)', () => {
  const s = sandbox()
  const handback = { session_id: 'S', cwd: s.repo, hook_event_name: 'PreToolUse', tool_name: 'SubagentHandback', agent_type: 'bake:bake-reviewer', agent_id: 'r1', tool_input: { message: '요약\n판정: Changes required\n민감 변경: 없음' } }
  hook('candidate-record', handback, candEnv(s))
  hook('candidate-record', { session_id: 'S', cwd: s.repo, hook_event_name: 'SubagentStop', agent_type: 'bake:bake-reviewer', agent_id: 'r1', last_assistant_message: '판정: Changes required' }, candEnv(s))
  let lines = candidates(s)
  assert.equal(lines.length, 1)
  assert.equal(lines[0].source, 'review')
  assert.equal(lines[0].key, 'review:r1')
  assert.equal(lines[0].run_id, 'r1')
  assert.ok(String(lines[0].summary).length > 0)
  hook('candidate-record', { ...handback, agent_type: 'reviewer', agent_id: 'r2' }, candEnv(s))
  hook('candidate-record', { session_id: 'S', cwd: s.repo, hook_event_name: 'SubagentStop', agent_type: 'implementer', agent_id: 'r3', last_assistant_message: '판정: Changes required' }, candEnv(s))
  lines = candidates(s)
  assert.equal(lines.length, 1)
})

test('candidate.record: an interrupted tool call -> one interrupt line with a repo-relative ref (A-11, A-24)', () => {
  const s = sandbox()
  const fail = { session_id: 'S', cwd: s.repo, hook_event_name: 'PostToolUseFailure', tool_name: 'Edit', tool_use_id: 'e1', tool_input: { file_path: path.join(s.repo, 'src', 'x.ts'), old_string: 'a', new_string: 'b' }, error: 'interrupted' }
  hook('candidate-record', { ...fail, tool_use_id: 'e0' }, candEnv(s))
  hook('candidate-record', { ...fail, tool_use_id: 'e2', is_interrupt: false }, candEnv(s))
  assert.equal(candidates(s).length, 0)
  hook('candidate-record', { ...fail, is_interrupt: true }, candEnv(s))
  const lines = candidates(s)
  assert.equal(lines.length, 1)
  assert.equal(lines[0].source, 'interrupt')
  assert.equal(lines[0].key, 'interrupt:e1')
  assert.deepEqual(lines[0].refs, ['src/x.ts'])
  assert.match(String(lines[0].text), /^Edit: /)
  assert.ok(String(lines[0].summary).length > 0)
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'hooks', 'hooks.json'), 'utf8'))
  const entries = cfg.hooks.PostToolUseFailure as { matcher?: string; hooks: { command: string }[] }[]
  assert.ok(entries.some((e) => e.matcher === '*' && e.hooks.some((h) => h.command.includes('candidate-record.ts') && h.command.includes('2>/dev/null || true'))))
})

test('candidate.record: Stop writes one rework line per new round and changes no other bake file (A-12, A-24)', () => {
  const s = sandbox()
  promptSignalsOn(s)
  const stateDir = path.join(s.home, 'team-app', 'state')
  fs.mkdirSync(stateDir, { recursive: true })
  const stateFile = path.join(stateDir, 'S.json')
  const state = { session_id: 'S', project: 'team-app', stage: 'implement', route: [], done: [], waiting: false, uncertain: false, actor: 'agent', rework: null, rounds: { 'review>implement': 1 }, task_id: null }
  fs.writeFileSync(stateFile, JSON.stringify(state))
  fs.writeFileSync(path.join(s.home, 'team-app', 'gates.jsonl'), '{"x":1}\n')
  fs.writeFileSync(path.join(s.home, 'team-app', 'stage-log.jsonl'), '{"x":1}\n')
  fs.mkdirSync(path.join(s.home, 'team-app', 'reviews'), { recursive: true })
  fs.mkdirSync(path.join(s.home, 'team-app', 'corrections'), { recursive: true })
  const cand = path.join(s.home, 'team-app', 'candidates.jsonl')
  const before = snapshot(s.home, cand)
  const stop = { session_id: 'S', cwd: s.repo, hook_event_name: 'Stop' }
  hook('candidate-record', stop, candEnv(s))
  let lines = candidates(s)
  assert.equal(lines.length, 1)
  assert.equal(lines[0].source, 'rework')
  assert.equal(lines[0].stage, 'implement')
  assert.equal(lines[0].summary, 'review에서 implement로 되돌아갔다(1회째)')
  hook('candidate-record', stop, candEnv(s))
  assert.equal(candidates(s).length, 1)
  fs.writeFileSync(stateFile, JSON.stringify({ ...state, rounds: { 'review>implement': 2 } }))
  hook('candidate-record', stop, candEnv(s))
  lines = candidates(s)
  assert.equal(lines.length, 2)
  assert.equal(lines[1].summary, 'review에서 implement로 되돌아갔다(2회째)')
  // Other hooks' events change nothing but candidates.jsonl either.
  hook('candidate-record', { session_id: 'S', cwd: s.repo, hook_event_name: 'PostToolUse', tool_name: 'AskUserQuestion', tool_use_id: 'q1', tool_input: { questions: [{ question: 'Spec?', options: [{ label: 'Approve (Recommended)' }, { label: 'Revise' }] }], answers: { 'Spec?': 'Revise' } } }, candEnv(s))
  hook('candidate-record', { session_id: 'S', cwd: s.repo, hook_event_name: 'SubagentStop', agent_type: 'bake:bake-reviewer', agent_id: 'r1', last_assistant_message: '판정: Changes required' }, candEnv(s))
  hook('candidate-record', { session_id: 'S', cwd: s.repo, hook_event_name: 'UserPromptSubmit', prompt: '아니 다시 해' }, candEnv(s))
  assert.equal(candidates(s).length, 5)
  assert.equal(candidates(s)[2].stage, 'implement')
  const after = snapshot(s.home, cand)
  before.set(stateFile, JSON.stringify({ ...state, rounds: { 'review>implement': 2 } }))
  assert.deepEqual([...after.entries()].sort(), [...before.entries()].sort())
})

test('candidate.record: failures exit 0 with no output and leave an unreadable log alone (A-14)', () => {
  const s = sandbox()
  promptSignalsOn(s)
  const prompt = { session_id: 'S', cwd: s.repo, hook_event_name: 'UserPromptSubmit', prompt: '아니 다시 해' }
  const r = hook('candidate-record', prompt, { ...candEnv(s), BAKE_HOME: '/dev/null/nope' })
  assert.equal(r.code, 0)
  assert.equal(r.out, '')
  const g = spawnSync('node', [path.join(ROOT, 'hooks', 'candidate-record.ts')], { input: 'not json', encoding: 'utf8', env: { ...process.env, BAKE_HOME: s.home } })
  assert.equal(g.status, 0)
  assert.equal(g.stdout, '')
  const f = path.join(s.home, 'team-app', 'candidates.jsonl')
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, '{"key":"x"}\n')
  fs.chmodSync(f, 0o000)
  try {
    const u = hook('candidate-record', prompt, candEnv(s))
    assert.equal(u.code, 0)
    assert.equal(u.out, '')
  } finally {
    fs.chmodSync(f, 0o644)
  }
  assert.equal(fs.readFileSync(f, 'utf8'), '{"key":"x"}\n')
})

// Review 2026-11-12 (blocking): the guard takes the folders it lets an unattended run edit from the adapter layout
// (layoutRoots), not from specs_dir; and the worktree's .claude/ stays closed even when a layout folder is inside it.
function layoutAdapter(s: ReturnType<typeof sandbox>, layout: Record<string, unknown>) {
  fs.writeFileSync(path.join(s.home, 'adapters', 'tool.json'), JSON.stringify({ project: 'tool', match: { remote: 'github.com/me/tool' }, status: 'approved', stage_map: [], graph: { nodes: [{ id: 'intake', label: 'Intake' }], routes: [] }, layout }))
}

test('guard: an unattended run may edit the repository folders the layout names, and nothing beside them', () => {
  const s = sandbox('https://github.com/me/tool.git')
  layoutAdapter(s, { spec: 'docs/design/specs/{id}.md', tasks: '.tasks/{id}/vs-{n}-{slug}.md' })
  const { env } = taskEnv(s, 'tool')
  const wt = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-wt-'))
  const write = (f: string) => hook('headless-guard', { session_id: 'S', cwd: wt, hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: f, content: 'x' } }, { ...env, BAKE_WORKTREE: wt }).out
  assert.equal(write(path.join(s.repo, 'docs', 'design', 'specs', '2026-11-12-x.md')), '')
  assert.equal(write(path.join(s.repo, '.tasks', '2026-11-12-x', 'vs-1-a.md')), '')
  assert.match(write(path.join(s.repo, 'docs', 'other.md')), /continue/)
  assert.match(write(path.join(s.home, 'tool', 'specs', '2026-11-12-x', 'spec.md')), /continue/)
})

test('guard: the worktree .claude/ stays closed even when a layout folder is inside it', () => {
  const s = sandbox('https://github.com/me/tool.git')
  layoutAdapter(s, { spec: '.claude/specs/{id}.md' })
  const { env } = taskEnv(s, 'tool')
  const r = hook('headless-guard', { session_id: 'S', cwd: s.repo, hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: path.join(s.repo, '.claude', 'specs', '2026-11-12-x.md'), content: 'x' } }, { ...env, BAKE_WORKTREE: s.repo })
  assert.match(r.out, /\.claude/)
})
