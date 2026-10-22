import { test } from 'node:test'
import assert from 'node:assert/strict'
import { commandParts, isAllowed, effectiveAllowed } from '../lib/headless.ts'
const DEFAULT_ALLOWED_TOOLS = effectiveAllowed(undefined)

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
  assert.equal(isAllowed(DEFAULT_ALLOWED_TOOLS, 'Bash', { command: 'FOO=1 git status' }), true)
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
