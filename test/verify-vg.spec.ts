import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const TESTS_PASS = 'echo "ℹ pass 3"'
const ABSENCE = 'Absence\t2026-12-01-refund:D2\tsrc/refund.ts\tsrc/refund.ts#validate not found'
const SECOND = 'Invariant violation\t2026-12-01-refund:I1\ttest/refund.spec.ts\tno test named I1'
const FAILED_REPORT = ['ok    ontology', '', '0 failed, 0 warning(s)', '', '## Intent layer', '', 'Convergence\t2026-12-01-refund:D1\tsrc/pay.ts\tsrc/pay.ts', ABSENCE, SECOND, '', 'Intent layer: 2 failed, 0 unchecked'].join('\n')
const PASSED_REPORT = ['0 failed, 0 warning(s)', '', '## Intent layer', '', 'Convergence\t2026-12-01-refund:D1\tsrc/pay.ts\tsrc/pay.ts', '', 'Intent layer: 0 failed, 0 unchecked'].join('\n')

const FAKE_VG_SCRIPT = [
  '#!/bin/sh',
  'printf "%s\\n" "$*" >> "$FAKE_VG_LOG.args"',
  'pwd > "$FAKE_VG_LOG.cwd"',
  'if [ "${FAKE_VG_EXIT:-0}" = "signal" ]; then kill -TERM $$; fi',
  'if [ "${FAKE_VG_EXIT:-0}" = "sleep" ]; then sleep 5; fi',
  'if [ -n "${FAKE_VG_OUT:-}" ]; then printf "%s\\n" "$FAKE_VG_OUT"; fi',
  'if [ -n "${FAKE_VG_ERR:-}" ]; then printf "%s\\n" "$FAKE_VG_ERR" >&2; fi',
  'exit "${FAKE_VG_EXIT:-0}"',
  '',
].join('\n')

const hasVg = (dir: string) => {
  try {
    fs.accessSync(path.join(dir, 'vg'), fs.constants.X_OK)
    return true
  } catch {
    return false
  }
}
const PATH_WITHOUT_VG = (process.env.PATH ?? '').split(path.delimiter).filter((d) => d && !hasVg(d)).join(path.delimiter)

function makeWorld(options: { command?: string; intent?: boolean } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-verify-vg-')))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  const bin = path.join(dir, 'bin')
  const log = path.join(dir, 'vg')
  fs.mkdirSync(repo)
  fs.mkdirSync(bin)
  fs.writeFileSync(path.join(bin, 'vg'), FAKE_VG_SCRIPT, { mode: 0o755 })
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('config', 'user.email', 't@t')
  g('config', 'user.name', 't')
  g('remote', 'add', 'origin', 'https://github.com/me/tool.git')
  fs.writeFileSync(path.join(repo, 'README.md'), 'x\n')
  if (options.intent !== false) {
    fs.mkdirSync(path.join(repo, '.vg', 'ontology', 'intent'), { recursive: true })
    fs.writeFileSync(path.join(repo, '.vg', 'ontology', 'intent', '2026-12-01-refund.ttl'), '@prefix vg: <https://vg.dev/> .\n')
  }
  g('add', '.')
  g('commit', '-qm', 'init')
  fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
  const adapter = { project: 'tool', match: { remote: 'github.com/me/tool' }, status: 'approved', stage_map: [], graph: { nodes: [], routes: [] }, verify: { command: options.command ?? TESTS_PASS, approved: true } }
  fs.writeFileSync(path.join(home, 'adapters', 'tool.json'), JSON.stringify(adapter))
  const sha = g('rev-parse', 'HEAD').stdout.trim()
  const bake = (vg: Record<string, string> = {}, withVg = true, cwd = repo) =>
    spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), 'verify'], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_TASK_ID: '', BAKE_HEADLESS: '', PATH: withVg ? bin + path.delimiter + PATH_WITHOUT_VG : PATH_WITHOUT_VG, FAKE_VG_LOG: log, ...vg },
    })
  const readCalls = () => (fs.existsSync(log + '.args') ? fs.readFileSync(log + '.args', 'utf8').trim().split('\n') : [])
  const readVgCwd = () => fs.readFileSync(log + '.cwd', 'utf8').trim()
  const readRecord = () => JSON.parse(fs.readFileSync(path.join(home, 'tool', 'verify', sha + '.json'), 'utf8')) as { code: number; tests: number }
  return { repo, bin, sha, bake, readCalls, readVgCwd, readRecord }
}

test('vg D17/A11: vg verify ending with 1 fails the verification, shows the first failing line and records the failure', () => {
  const w = makeWorld()
  const r = w.bake({ FAKE_VG_OUT: FAILED_REPORT, FAKE_VG_EXIT: '1', FAKE_VG_ERR: 'Error: 2 check(s) failed' })
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.deepEqual(w.readCalls(), ['verify'])
  assert.equal(w.readVgCwd(), w.repo)
  const lines = r.stdout.trim().split('\n')
  assert.deepEqual(lines.slice(0, 2), ['vg verify failed: ' + ABSENCE, `verify: exit 1, 3 test(s) ran at ${w.sha} clean`])
  assert.ok(!r.stdout.includes(SECOND), r.stdout)
  assert.deepEqual([w.readRecord().code, w.readRecord().tests], [1, 3])
})

test('vg D17: vg verify runs from the repository top level even when bake verify starts in a subfolder', () => {
  const w = makeWorld()
  const sub = path.join(w.repo, 'src')
  fs.mkdirSync(sub)
  const r = w.bake({ FAKE_VG_OUT: PASSED_REPORT }, true, sub)
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(w.readVgCwd(), w.repo)
})

test('vg D17: a failure outside the Intent layer shows the first FAIL line, or the first line vg printed', () => {
  const w = makeWorld()
  const ontology = w.bake({ FAKE_VG_OUT: 'ok    a\nFAIL  ontology folder missing\n      fix: run vg init\n\n1 failed, 0 warning(s)', FAKE_VG_EXIT: '1' })
  assert.equal(ontology.status, 1)
  assert.match(ontology.stdout, /^vg verify failed: FAIL {2}ontology folder missing$/m)
  const bare = w.bake({ FAKE_VG_EXIT: '1', FAKE_VG_ERR: 'Error: no project here' })
  assert.equal(bare.status, 1)
  assert.match(bare.stdout, /^vg verify failed: Error: no project here$/m)
})

test('vg D17: vg verify ending with 0 keeps the verification passing and shows the Intent layer summary', () => {
  const w = makeWorld()
  const r = w.bake({ FAKE_VG_OUT: PASSED_REPORT })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /^Intent layer: 0 failed, 0 unchecked$/m)
  assert.match(r.stdout, new RegExp(`^verify: exit 0, 3 test\\(s\\) ran at ${w.sha} clean`, 'm'))
  assert.equal(w.readRecord().code, 0)
})

test('vg F13: vg missing from PATH prints one line and the test command alone decides', () => {
  const w = makeWorld()
  const r = w.bake({}, false)
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /^vg not found: Intent layer skipped$/m)
  assert.equal(w.readRecord().code, 0)
})

test('vg F13: no intent file prints one line and does not call vg', () => {
  const w = makeWorld({ intent: false })
  const r = w.bake({ FAKE_VG_EXIT: '1', FAKE_VG_OUT: FAILED_REPORT })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /^no intent file: Intent layer skipped$/m)
  assert.deepEqual(w.readCalls(), [])
})

test('vg D17: a vg that times out prints one line and the test command alone decides', () => {
  const w = makeWorld()
  const r = w.bake({ FAKE_VG_EXIT: 'sleep', BAKE_VG_VERIFY_TIMEOUT_MS: '300' })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /^vg timed out: Intent layer skipped$/m)
  assert.equal(w.readRecord().code, 0)
})

test('vg D17: a vg that dies on a signal fails the verification', () => {
  const w = makeWorld()
  const r = w.bake({ FAKE_VG_EXIT: 'signal' })
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.match(r.stdout, /vg verify died on SIGTERM/)
  assert.equal(w.readRecord().code, 1)
})

test('vg D17: a failing test command stays failed whatever vg verify says', () => {
  const w = makeWorld({ command: 'echo "ℹ pass 3"; exit 4' })
  const r = w.bake({ FAKE_VG_OUT: PASSED_REPORT })
  assert.equal(r.status, 1)
  assert.match(r.stdout, /^verify: exit 4, 3 test\(s\) ran/m)
  assert.equal(w.readRecord().code, 4)
})

test('vg D17: vg verify crashing with another exit code fails the verification and records it', () => {
  const w = makeWorld()
  const r = w.bake({ FAKE_VG_EXIT: '101', FAKE_VG_ERR: "thread 'main' panicked at src/main.rs" })
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.match(r.stdout, /vg verify ended with exit 101: thread 'main' panicked/)
  assert.equal(w.readRecord().code, 1)
})

test('vg D17: a vg that cannot start fails the verification and names the error', () => {
  const w = makeWorld()
  fs.chmodSync(path.join(w.bin, 'vg'), 0o644)
  const r = w.bake()
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.match(r.stdout + r.stderr, /vg verify could not start: EACCES/)
})
