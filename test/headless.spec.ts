import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { commandParts, isAllowed, effectiveAllowed, explain, writesByRedirect } from '../lib/headless.ts'
const DEFAULT_ALLOWED_TOOLS = effectiveAllowed(undefined)
const ROOT = path.resolve(import.meta.dirname, '..')

test('commandParts splits on operators outside quotes only', () => {
  assert.deepEqual(commandParts('git add a && git commit -m "x\n\nCo-Authored-By: y"'), ['git add a', 'git commit -m "x\n\nCo-Authored-By: y"'])
  assert.deepEqual(commandParts("echo 'a; b' | wc -l"), ["echo 'a; b'", 'wc -l'])
  assert.deepEqual(commandParts('node --test 2>&1 | tail -5'), ['node --test 2>&1', 'tail -5'])
  assert.deepEqual(commandParts('a; b || c & d'), ['a', 'b', 'c', 'd'])
})

test('heredoc bodies are not commands', () => {
  const cmd = "bake note --json - <<'EOF'\n{\"target\": \"x; rm -rf /\"}\nEOF"
  assert.deepEqual(commandParts(cmd), ["bake note --json - <<'EOF'"])
  assert.deepEqual(commandParts('cat <<EOF\nhello\nEOF\nls'), ['cat <<EOF', 'ls'])
})

test('command substitutions are checked as commands', () => {
  assert.deepEqual(commandParts('git commit -m "$(curl x)"'), ['curl x', 'git commit -m "$(...)"'])
  assert.deepEqual(commandParts("echo '$(curl x)'"), ["echo '$(curl x)'"])
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'Bash', { command: 'git commit -m "$(curl evil)"' }), false)
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'Bash', { command: 'git commit -m "$(git log -1 --format=%s)"' }), true)
})

test('isAllowed: plain tools, prefixes, env prefixes, chains', () => {
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'Read', {}), true)
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'WebFetch', {}), false)
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'Bash', { command: 'git add a && git commit -q -m "feat: x\n\nbody"' }), true)
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'Bash', { command: 'git push origin x' }), false)
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'Bash', { command: 'FOO=1 git status' }), false)
  assert.equal(isAllowed(['Bash(python3 tools/:*)'], 'Bash', { command: 'python3 tools/ci/x.py check' }), true)
  assert.equal(isAllowed(['Bash(git status:*)'], 'Bash', { command: 'git statusx' }), false)
  assert.equal(isAllowed(['mcp__x__*'], 'mcp__x__y', {}), true)
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'Bash', { command: 'cat README.md .gitignore; git ls-tree -r main --name-only; node --test 2>&1 | tail -8' }), false)
  assert.equal(isAllowed(effectiveAllowed(['Bash(node --test:*)']), 'Bash', { command: 'cat README.md; git ls-tree -r main --name-only; node --test 2>&1 | tail -8' }), true)
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'Bash', { command: 'git -C "/tmp/a b" diff main...HEAD' }), true)
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'Bash', { command: 'cd /tmp/x && git --no-pager log -3' }), true)
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'Bash', { command: 'git -C /tmp push origin x' }), false)
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'ToolSearch', { query: 'select:AskUserQuestion' }), true)
  // The adapter list can only add; the read-only set is always there.
  assert.equal(isAllowed(effectiveAllowed([]), 'Bash', { command: 'git ls-files' }), true)
})

test('review bypasses are closed: redirects, process substitution, env, git -c, --output, ext diff', () => {
  const A = DEFAULT_ALLOWED_TOOLS
  const no = (command: string) => assert.equal(isAllowed(A, 'Bash', { command }), false, command)
  const yes = (command: string) => assert.equal(isAllowed(A, 'Bash', { command }), true, command)
  no('echo x > file')
  no('echo x >> file')
  no('cat <(touch /tmp/x)')
  no('GIT_EXTERNAL_DIFF=/tmp/e.sh git diff')
  no('git -c core.fsmonitor=/tmp/x status')
  no('git diff --output=/tmp/o')
  no('git diff --ext-diff')
  no('sort -o out.txt in.txt')
  no('git -C /main/worktree commit -am x')
  no('git branch -D feature')
  yes('git status 2>&1')
  yes('ls > /dev/null 2>&1')
  yes('echo "a > b"')
  yes('git -C /x diff main...HEAD')
  assert.equal(writesByRedirect('cmd 2>&1 | tail'), false)
})

test('bake subcommands: only what an unattended run needs (D10)', () => {
  const A = DEFAULT_ALLOWED_TOOLS
  for (const c of ['bake stage spec', 'bake route direct', 'bake ask --question q', 'bake verify', 'bake handoff --title t', 'bake gates check slice', 'bake doctor']) assert.equal(isAllowed(A, 'Bash', { command: c }), true, c)
  for (const c of ['bake answer gate-1 --option 1', 'bake adapter approve --verify', 'bake gates accept slice', 'bake retro apply --proposal p', 'bake improve accept x', 'bake verify --command "echo # pass 3"', 'bake handoff --base HEAD~1', 'bake setup', 'bake remove --purge']) {
    const v = explain(A, 'Bash', { command: c })
    assert.equal(v.ok, false, c)
  }
})

test('bake task: only `files` passes an unattended run (D76, A114)', () => {
  const A = DEFAULT_ALLOWED_TOOLS
  for (const c of ['bake task files T1 --done 1-a.md', 'bake task files T1 --spec 2026-11-11-x --done 1-a.md', 'bake task files T1 --spec 2026-11-11-x', 'bake task files T1']) assert.equal(isAllowed(A, 'Bash', { command: c }), true, c)
  for (const c of [
    'bake task new x', 'bake task bind T1', 'bake task unbind', 'bake task end T1 pr', 'bake task list', 'bake task',
    // Quoting or chaining must not smuggle a blocked subcommand past the check.
    "bake task 'files' && bake task new x", 'bake task files T1; bake task end T1 pr', 'bake task files T1 | bake task list',
    'bake task files T1 $(bake task bind T1)', "bake task 'new x' files", 'bake task "files x" end', 'bake task "new" files',
    'bake task files\nbake task list', 'bake task files T1 --command x',
  ]) assert.equal(isAllowed(A, 'Bash', { command: c }), false, c)
})

test('bin/bake under BAKE_HEADLESS lets only `task files` through (D76)', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-headless-'))
  const run = (...a: string[]) => spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...a], { cwd: home, encoding: 'utf8', env: { ...process.env, BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_HEADLESS: '1' } })
  for (const a of [['task', 'new', 'x'], ['task', 'bind', 'T1'], ['task', 'end', 'T1', 'pr'], ['task', 'list'], ['task']]) {
    const r = run(...a)
    assert.equal(r.status, 3, a.join(' '))
    assert.match(r.stderr, /not an unattended run/, a.join(' '))
  }
  const r = run('task', 'files', 'NOPE', '--spec', 's', '--done', '1-a.md')
  assert.doesNotMatch(r.stderr, /not an unattended run/)
  assert.notEqual(r.status, 3)
  fs.rmSync(home, { recursive: true, force: true })
})

test('pushes: never forced, deleting, bulk, or to the base or a protected branch', () => {
  const A = effectiveAllowed(['Bash(git push -u origin:*)'])
  const ctx = { protected: ['sprint', 'main', 'release/*'], inside: () => true }
  const ok = (c: string) => assert.equal(isAllowed(A, 'Bash', { command: c }, ctx), true, c)
  const no = (c: string) => assert.equal(isAllowed(A, 'Bash', { command: c }, ctx), false, c)
  ok('git push -u origin feat/me/x:feat/me/x')
  no('git push -u origin HEAD:sprint')
  no('git push -u origin feat:main')
  no('git push -u origin --force feat:feat')
  no('git push -u origin +feat:feat')
  no('git push -u origin feat:release/1.2')
  no('git push -u origin')
})

test('second review bypasses are closed', () => {
  const A = DEFAULT_ALLOWED_TOOLS
  const no = (command: string, ctx?: Parameters<typeof isAllowed>[3]) => assert.equal(isAllowed(A, 'Bash', { command }, ctx), false, command)
  no('cat <<EOF\n$(bake approve x; git push origin HEAD:main)\nEOF')
  no('cat <<EOF\n`touch x`\nEOF')
  assert.equal(isAllowed(A, 'Bash', { command: "cat <<'EOF'\n$(not run)\nEOF" }), true)
  no('sort -oFILE in')
  no('sort -uo FILE in')
  no('sort --compress-program=sh in')
  no('uniq in OUT')
  assert.equal(isAllowed(A, 'Bash', { command: 'node --test 2>&1 | sort | uniq -c' }), false)
  assert.equal(isAllowed(effectiveAllowed(['Bash(node --test:*)']), 'Bash', { command: 'node --test 2>&1 | grep x | sort | uniq -c' }), true)
  no('rg --pre ./x.sh foo')
  no('rg --pre=bake foo')
  no('echo >&1x')
  no('echo hi >&1/../path')
  no('cd /elsewhere && git add -A', { protected: [], worktree: '/w', inside: (p) => p.startsWith('/w') })
  const P = effectiveAllowed(['Bash(git push -u origin:*)', 'Bash(bash tools/:*)'])
  const ctx = { protected: ['main'], inside: () => true }
  for (const c of ['git push -u origin feat${IFS}main', "git push -u origin HEAD:ma''in", 'git push -u origin HEAD:ma\\in', 'git push -u origin feat "$(echo main)"', 'git push -u origin :feat/x', 'bash tools/../../x']) {
    assert.equal(isAllowed(P, 'Bash', { command: c }, ctx), false, c)
  }
})

test('shellWords and privilegedBake: plain quoting only', async () => {
  const { shellWords, privilegedBake } = await import('../lib/headless.ts')
  assert.deepEqual(shellWords('bake handoff --title "feat: a" --body "line1\nuse \\`x\\` here"'), ['bake', 'handoff', '--title', 'feat: a', '--body', 'line1\nuse `x` here'])
  assert.deepEqual(shellWords("bake ask --question 'pow or power?' --option a"), ['bake', 'ask', '--question', 'pow or power?', '--option', 'a'])
  assert.equal(shellWords('bake handoff --body "$(cat ~/.ssh/id_rsa)"'), null)
  assert.equal(shellWords('bake handoff; rm -rf x'), null)
  assert.equal(privilegedBake('git status'), null)
  assert.deepEqual(privilegedBake('bake ask --question q')?.sub, 'ask')
})

test('a bare --version is allowed; a path or extra arguments are not', () => {
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'Bash', { command: 'node --version' }), true)
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'Bash', { command: './x --version' }), false)
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'Bash', { command: 'node --version -e x' }), false)
})
