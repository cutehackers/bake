// Delivery commands: verification (D25), the push gate and the handoff (D19).

import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { BAKE_ROOT } from '../home.ts'
import type { Project } from '../project.ts'
import { readJson, writeJsonAtomic } from '../fsx.ts'
import { appendEvent } from '../tasks.ts'
import { answeredIds, createItem, listItems } from '../inbox.ts'
import type { InboxItem } from '../inbox.ts'
import { blockedLine, prLine, pushedLine, verifyLine } from '../../record/lines.ts'
import { defaultBranch, gh, git, headSha, isClean, run } from '../git.ts'
import { remoteUrl, topLevel } from '../probe.ts'
import { repoSlug } from '../../github.ts'
import { protectedBranches } from '../../headless.ts'
import { parseDiff, scan, formatFindings } from '../../pushgate.ts'
import { assertionChanges, formatAssertionChanges } from '../../testguard.ts'
import { findSecrets, sanitize } from '../../mask.ts'
import { realish } from '../paths.ts'
import { gitOps, readTrusted, trustedEnv } from '../trusted.ts'
import { evidenceParent, readReview } from '../reviews.ts'
import { layoutOf } from '../specs.ts'
import { matchLayout } from '../../speclayout.ts'
import { isSpecId } from '../../spec.ts'
import { notify } from '../notify.ts'
import { projectFor } from '../projectfor.ts'
import { verifyFile } from '../verifyfile.ts'
import type { VerifyRecord } from '../verifyfile.ts'
import { CliError, flag, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import type { Command } from './types.ts'

// ---------- verify (D25) ----------

const GENERIC_TEST_COUNT = [
  /\+(\d+)(?: ~\d+)?(?: -\d+)?: All tests passed/, // flutter / dart
  /# pass (\d+)/, // node --test
  /ℹ pass (\d+)/, // node --test spec reporter
  /Tests:\s+(?:\d+ \w+, )*(\d+) passed/, // jest
  /(\d+) passed/, // pytest, vitest
  /test result: ok\. (\d+) passed/, // cargo
  /Executed (\d+) tests?, with 0 failures/, // xcodebuild
  /OK \((\d+) tests?\)/, // junit, unittest
]

export function countTests(output: string, pattern?: string): number {
  const res = pattern ? [new RegExp(pattern, 'g')] : GENERIC_TEST_COUNT.map((r) => new RegExp(r.source, 'g'))
  let best = 0
  for (const re of res) {
    let total = 0
    for (const m of output.matchAll(re)) total += Number(m[1] ?? 0)
    best = Math.max(best, total)
    if (pattern) break
  }
  return best
}

const VG_VERIFY_TIMEOUT_MS = Number(process.env.BAKE_VG_VERIFY_TIMEOUT_MS) || 5 * 60_000
const PASSING_INTENT_RESULTS = new Set(['Convergence', 'Divergence', 'Unchecked'])

type IntentLayerResult = { failed: boolean; line: string; output: string }

function hasIntentFile(cwd: string): boolean {
  try {
    return fs.readdirSync(path.join(cwd, '.vg', 'ontology', 'intent')).some((name) => name.endsWith('.ttl'))
  } catch {
    return false
  }
}

function findFirstFailingLine(stdout: string, stderr: string): string {
  const lines = stdout.split('\n')
  const sectionStart = lines.indexOf('## Intent layer')
  const intentFailure = sectionStart < 0 ? undefined : lines.slice(sectionStart + 1).find((l) => l.includes('\t') && !PASSING_INTENT_RESULTS.has(l.split('\t')[0]))
  const checkFailure = lines.find((l) => l.startsWith('FAIL '))
  const firstPrinted = (stderr.trim() || stdout.trim()).split('\n')[0].trim()
  return intentFailure ?? checkFailure ?? (firstPrinted || 'vg verify exited 1')
}

function runIntentLayer(cwd: string): IntentLayerResult {
  if (!hasIntentFile(cwd)) return { failed: false, line: 'no intent file: Intent layer skipped', output: '' }
  const s = spawnSync('vg', ['verify'], { cwd, encoding: 'utf8', timeout: VG_VERIFY_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 })
  const errorCode = (s.error as NodeJS.ErrnoException | undefined)?.code
  const r = { code: s.status, stdout: s.stdout ?? '', stderr: s.stderr ?? '' }
  const output = r.stdout + r.stderr
  if (errorCode === 'ENOENT') return { failed: false, line: 'vg not found: Intent layer skipped', output }
  if (errorCode === 'ETIMEDOUT') return { failed: false, line: 'vg timed out: Intent layer skipped', output }
  if (errorCode) return { failed: true, line: `vg verify could not start: ${errorCode}`, output }
  if (r.code === null) return { failed: true, line: `vg verify died on ${s.signal ?? 'a signal'}: ${(r.stderr.trim() || r.stdout.trim()).split('\n')[0].trim() || 'no output'}`, output }
  if (r.code === 1) return { failed: true, line: `vg verify failed: ${findFirstFailingLine(r.stdout, r.stderr)}`, output }
  if (r.code !== 0) return { failed: true, line: `vg verify ended with exit ${r.code}: ${(r.stderr.trim() || r.stdout.trim()).split('\n')[0].trim() || 'no output'}`, output }
  const summary = r.stdout.split('\n').find((l) => l.startsWith('Intent layer: '))
  return { failed: false, line: summary ?? 'vg verify: no Intent layer', output }
}

export function verify(a: Args): number {
  const p = projectFor(a, { repo: true })
  // Always the repository's top level, so a nested folder with easy tests is not what gets verified.
  const cwd = topLevel(process.cwd()) ?? process.cwd()
  const command = flag(a, 'command') ?? p.adapter.verify?.command
  if (!command) throw new CliError('no verify.command in the adapter; pass --command or set one with bake adapter infer')
  const r = run('/bin/sh', ['-c', command], { cwd, timeoutMs: 60 * 60_000 })
  const testOutput = r.stdout + '\n' + r.stderr
  const tests = countTests(testOutput, p.adapter.verify?.test_count)
  const intent = runIntentLayer(cwd)
  const code = r.code === 0 && intent.failed ? 1 : r.code
  const output = intent.output ? `${testOutput}\n${intent.output}` : testOutput
  const sha = headSha(cwd)
  const rec: VerifyRecord = { sha, at: new Date().toISOString(), command, code, tests, approved: Boolean(p.adapter.verify?.approved), dirty: !isClean(cwd) }
  // In an unattended (sandboxed) run the verify.record hook writes the record from this command's
  // output, outside the sandbox (D41); nothing the sandbox can write is trusted as a record.
  if (sha && process.env.BAKE_HEADLESS !== '1') {
    try {
      writeJsonAtomic(verifyFile(p, sha), rec)
      if (process.env.BAKE_TASK_ID) appendEvent(p.key, process.env.BAKE_TASK_ID, verifyLine(Date.now(), code, tests))
    } catch {
      // sandboxed: handoff copies the record
    }
  }
  // The log stays in the worktree's git dir, not in $BAKE_HOME (D32).
  const gitDir = git(cwd, 'rev-parse', '--absolute-git-dir')
  if (gitDir) {
    try {
      fs.writeFileSync(path.join(gitDir, 'bake-verify.log'), output)
    } catch {
      // no log
    }
  }
  out(intent.line)
  out(`verify: exit ${code}, ${tests} test(s) ran at ${sha ?? 'none'} ${rec.dirty ? 'dirty' : 'clean'}${rec.approved ? '' : ' (verify.approved is false)'}`)
  // D126 (3): the review the handoff needs is checked here, before the handoff stops on it.
  if (code === 0 && sha) {
    out(readReview(p.dirs, sha)?.ready ? `review: bake-reviewer Ready record for ${sha.slice(0, 8)}` : `review: no bake-reviewer Ready record for ${sha.slice(0, 8)}: dispatch bake-reviewer on this commit before the handoff`)
  }
  return code === 0 ? 0 : 1
}

// ---------- push gate (D19 (2)) ----------

export function pushGateFindings(p: Project, cwd: string, base: string) {
  const range = `${base}..HEAD`
  const log = run('git', ['log', '-p', '--text', '--no-textconv', '--no-ext-diff', '--format=', '--no-color', range], { cwd })
  if (log.code !== 0) throw new CliError(`push gate: git log ${range} failed: ${log.stderr.trim()}`)
  return scan(parseDiff(log.stdout), p.adapter.git?.sensitive_paths ?? [])
}

function baseRef(p: Project, cwd: string, a?: Args): string {
  const explicit = a ? flag(a, 'base') : undefined
  if (explicit) return explicit
  const b = p.adapter.git?.base ?? defaultBranch(cwd) ?? 'main'
  return git(cwd, 'rev-parse', '--verify', '--quiet', `origin/${b}`) ? `origin/${b}` : b
}

// D125: assertions removed or changed in existing test files between the base and HEAD. Writes nothing.
function assertionDiff(cwd: string, base: string, head = 'HEAD'): ReturnType<typeof assertionChanges> {
  const r = run('git', ['diff', '--text', '--no-textconv', '--no-ext-diff', '--no-color', '--unified=0', `${base}...${head}`], { cwd })
  return r.code === 0 ? assertionChanges(r.stdout) : []
}

export function assertions(a: Args): number {
  const cwd = process.cwd()
  if (!topLevel(cwd)) throw new CliError('bake assertions runs inside a git repository')
  const p = projectFor(a, { repo: true, remember: false })
  const found = assertionDiff(cwd, baseRef(p, cwd, a))
  out(found.length ? formatAssertionChanges(found).join('\n') : 'assertions: none')
  return 0
}

export function pushGate(a: Args): number {
  const p = projectFor(a, { repo: true })
  const f = pushGateFindings(p, process.cwd(), baseRef(p, process.cwd(), a))
  if (!f.length) {
    out('push gate: no findings')
    return 0
  }
  out(formatFindings(f))
  return 1
}

// ---------- handoff (D19, D25) ----------

// Repository-relative paths the layout finds as spec files (spec 2026-11-12 D8, D9). A $BAKE_HOME layout
// (absolute template) has none in the repository.
export function specFileTest(p: Project): (rel: string) => boolean {
  const l = layoutOf(p)
  if (path.isAbsolute(l.spec)) return () => false
  return (rel) => {
    const id = matchLayout(l.spec, rel)?.id
    return Boolean(id) && isSpecId(id!)
  }
}


export function handoff(a: Args): number {
  const p = projectFor(a, { repo: true })
  const cwd = process.cwd()
  const taskId = process.env.BAKE_TASK_ID ?? null
  // D99: the branch the stop is about, once it is known.
  let stopBranch: string | null = null
  const block = (kind: InboxItem['kind'], title: string, body: string): number => {
    if (taskId) {
      createItem(p.key, { kind, task_id: taskId, title, body, branch: stopBranch, created_by: 'handoff' })
      appendEvent(p.key, taskId, blockedLine(Date.now(), kind, title))
    } else {
      // D98: a command does not know its session. stage.detect reads this line and writes the item only
      // when the session holds an open task; otherwise the stop stays in this output.
      out(`handoff item: ${JSON.stringify({ kind, title: sanitize(title).text, body: sanitize(body).text, branch: stopBranch })}`)
    }
    out(`handoff stopped: ${title}`)
    return 2
  }
  // D104: every stop names the branch it is about, the early ones included.
  stopBranch = git(cwd, 'branch', '--show-current') || null
  // D10: bake's own changes are never pushed by a run.
  if (p.mainWorktree && realish(p.mainWorktree) === realish(BAKE_ROOT)) return block('failed', 'refusing to hand off the bake repository itself', 'Changes to bake are committed by the person (D10).')
  // In a task, git paths and the base commit come from the record made outside the sandbox (D41).
  const trusted = taskId ? readTrusted(p.key, taskId) : null
  if (taskId && !trusted) return block('failed', 'no trusted worktree record for this task', 'The worktree record is missing; continue by hand.')
  const G = gitOps(cwd, trusted)
  const env = trusted ? trustedEnv(trusted) : process.env
  const branch = trusted ? trusted.branch : G.out('branch', '--show-current')
  stopBranch = branch || null
  if (trusted && G.out('branch', '--show-current') !== trusted.branch) return block('failed', `HEAD is not on the task branch ${trusted.branch}`, 'Switch back to the task branch.')
  const base = p.adapter.git?.base ?? defaultBranch(cwd) ?? 'main'
  // (1) never the default or a protected branch.
  const isProtected = (b: string) => protectedBranches({ ...p.adapter.git, base }).some((pat) => new RegExp('^' + pat.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$').test(b))
  if (!branch || isProtected(branch)) return block('failed', `refusing to hand off from ${branch ?? 'a detached HEAD'}`, 'bake commits, pushes and opens PRs only from feature branches (D19).')
  if (G.out('status', '--porcelain') !== '') return block('failed', 'working tree is not clean', 'Commit everything before the handoff.')
  const sha = G.out('rev-parse', 'HEAD')
  if (!sha) return block('failed', 'no HEAD commit', 'Commit first.')
  // (5) D25: weak verification means commit only. The record is written outside the sandbox (verify.record).
  const verified = (r: VerifyRecord | null) => Boolean(p.adapter.verify?.approved && r && p.adapter.verify.command && r.command === p.adapter.verify.command && !r.dirty && r.code === 0 && r.tests >= 1)
  // spec 2026-11-12 D8: a commit that only fills evidence lines in spec files may use its parent's records when the
  // parent has a passing verify and a Ready review. Each record kind falls back only when HEAD has none of its own:
  // a record on HEAD (a failing verify, a Changes-required review, or a passing one) always stands.
  let verifySha = sha
  let reviewSha = sha
  const headVerify = readJson<VerifyRecord>(verifyFile(p, sha))
  const headReview = readReview(p.dirs, sha)
  if (!headVerify || !headReview) {
    const parent = evidenceParent(G, sha, specFileTest(p))
    if (parent && verified(readJson<VerifyRecord>(verifyFile(p, parent))) && readReview(p.dirs, parent)?.ready) {
      if (!headVerify) verifySha = parent
      if (!headReview) reviewSha = parent
    }
  }
  const v = readJson<VerifyRecord>(verifyFile(p, verifySha))
  // §8: three Changes-required rounds put a person in charge of this branch.
  if (listItems(p.key).some((i) => i.id === `rework-${branch.replace(/[^A-Za-z0-9._-]+/g, '-')}` && !answeredIds(p.key).has(i.id))) {
    return block('failed', `${branch} is waiting for a person after three review rounds`, 'Resolve the rework item before the handoff (§8).')
  }
  const sameCommand = Boolean(v && p.adapter.verify?.command && v.command === p.adapter.verify.command)
  if (!p.adapter.verify?.approved || !v || !sameCommand || v.dirty || v.code !== 0 || v.tests < 1) {
    const why = !p.adapter.verify?.approved ? 'verify.approved is false' : !v ? 'no verification ran for this commit' : !sameCommand ? "the verification did not run the adapter's verify.command" : v.dirty ? 'the verification ran on a dirty tree' : v.code !== 0 ? `verification failed (exit ${v.code})` : 'no test ran in this verification'
    return block('verify-weak', `not pushing ${branch}: ${why}`, `The commit stays on ${branch}. Review it, then push by hand or approve the verify command (D25).`)
  }
  // (3) a bake-reviewer Ready record for HEAD.
  const review = readReview(p.dirs, reviewSha)
  if (!review?.ready) return block('failed', `no bake-reviewer Ready record for ${sha.slice(0, 8)}`, 'Dispatch bake-reviewer on the committed HEAD first (D19 (3)).')
  // (2) push gate over every commit since the base. In a task the base commit was recorded outside the
  // sandbox, so a moved remote-tracking ref cannot shrink the range.
  const rangeBase = trusted?.base ?? baseRef(p, cwd)
  if (trusted?.base && G.raw(['merge-base', '--is-ancestor', trusted.base, 'HEAD']).code !== 0) return block('push-gate', `HEAD does not descend from the recorded base ${trusted.base.slice(0, 8)}`, 'History was rewritten; push by hand after checking it.')
  // --text and no textconv/ext diff: .gitattributes in the branch cannot hide content from the scan.
  const log = G.raw(['log', '-p', '--text', '--no-textconv', '--no-ext-diff', '--format=', '--no-color', `${rangeBase}..${sha}`])
  if (log.code !== 0) return block('failed', 'push gate could not read the commits', log.stderr.trim().slice(0, 400))
  const findings = scan(parseDiff(log.stdout), p.adapter.git?.sensitive_paths ?? [])
  if (findings.length) return block('push-gate', `push gate found ${findings.length} finding(s) on ${branch}`, formatFindings(findings))
  // (4) an allowed remote, whose URL is the one the main checkout has.
  const remote = process.env.BAKE_HEADLESS === '1' ? 'origin' : (flag(a, 'remote') ?? 'origin')
  if (!(p.adapter.git?.allowed_remotes ?? ['origin']).includes(remote)) return block('failed', `remote ${remote} is not in git.allowed_remotes`, 'Add it to the adapter or push by hand.')
  const url = G.out('remote', 'get-url', remote)
  // The main checkout's origin is the context's remote (spec 2026-11-24-arch-restructure D3); another allowed remote
  // is asked of the main checkout.
  if (p.mainWorktree && url !== (remote === 'origin' ? p.remote : remoteUrl(p.mainWorktree, remote))) return block('failed', `remote ${remote} points somewhere else in this worktree`, 'The task worktree and the main checkout disagree on the remote URL.')
  // A same-name remote branch that is not behind HEAD would need a force push (§8): stop instead.
  const remoteSha = (G.raw(['ls-remote', '--heads', remote, branch], 60_000).stdout.split(/\s/)[0] ?? '').trim()
  if (remoteSha && G.raw(['merge-base', '--is-ancestor', remoteSha, 'HEAD']).code !== 0) {
    return block('failed', `remote branch ${branch} already exists and is not behind HEAD`, 'No force push (§8). Rename the branch or reconcile by hand.')
  }
  // Hooks off: handoff runs outside the sandbox, and a hook script in the worktree is the model's to edit.
  // Push the commit that was checked, never whatever the branch points at by now.
  const push = G.raw(['-c', 'core.hooksPath=/dev/null', 'push', '--no-verify', remote, `${sha}:refs/heads/${branch}`], 5 * 60_000)
  if (push.code !== 0) return block('failed', `push of ${branch} failed`, `${push.stderr.trim().slice(0, 600)}\nNo retry and no force push (§8).`)
  const landed = (G.raw(['ls-remote', '--heads', remote, branch], 60_000).stdout.split(/\s/)[0] ?? '').trim()
  if (landed !== sha) return block('failed', `the remote ${branch} is not the checked commit after the push`, `Expected ${sha.slice(0, 12)}, found ${landed.slice(0, 12) || 'nothing'}. No PR was opened.`)
  if (taskId) appendEvent(p.key, taskId, pushedLine(Date.now(), branch))
  const title = sanitize(flag(a, 'title') ?? G.out('log', '-1', '--format=%s') ?? branch).text.split('\n')[0]
  // PR text is sanitized and secret-scanned before it leaves (D19, D32). A body file must be in the worktree.
  const weakened = formatAssertionChanges(assertionDiff(cwd, rangeBase, sha))
  let body = `Opened by bake.\n\nVerification: ${v.command} exit 0, ${v.tests} tests.\nReview: ${review.lines.join(' / ')}\nExisting test assertions removed or changed: ${weakened.length}`
  const inline = flag(a, 'body')
  const bodyFile = flag(a, 'body-file')
  if (inline) body = sanitize(inline).text
  else if (bodyFile) {
    // Read the committed blob through git, never the file system (no symlink race, nothing outside the repo).
    const rel = path.relative(trusted?.worktree ?? cwd, path.resolve(cwd, bodyFile))
    if (rel.startsWith('..') || path.isAbsolute(rel)) return block('failed', 'the PR body file is outside the worktree', `${bodyFile} was not used.`)
    const blob = G.raw(['show', `${sha}:${rel}`])
    if (blob.code !== 0) return block('failed', 'the PR body file is not committed', `${bodyFile} must be in the commit.`)
    body = sanitize(blob.stdout).text
  }
  const leaked = findSecrets(title + '\n' + body)
  if (leaked.length) return block('push-gate', `the PR title or body matches a secret pattern (${leaked.join(', ')})`, 'The branch is pushed; write the PR by hand.')
  // D52: a fix after the PR opened (CI, review comments) goes to the PR the branch already has.
  const ghKey = repoSlug(url) ?? cwd
  const existing = gh(['pr', 'view', branch, '--json', 'state,url'], { cwd, env, timeoutMs: 60_000, key: ghKey })
  if (existing.code === 0) {
    try {
      const v = JSON.parse(existing.stdout) as { state?: string; url?: string }
      if (v.state?.toUpperCase() === 'OPEN' && v.url) {
        if (taskId) appendEvent(p.key, taskId, prLine(Date.now(), v.url))
        out(`pushed ${branch} to its open pull request`)
        out(v.url)
        return 0
      }
    } catch {
      // not JSON: open a new one as before
    }
  }
  const prArgs = ['pr', 'create', '--base', base, '--head', branch, '--title', title, '--body', body]
  let pr = gh(prArgs, { cwd, env, timeoutMs: 120_000, key: ghKey })
  if (pr.code !== 0) pr = gh(prArgs, { cwd, env, timeoutMs: 120_000, key: ghKey })
  if (pr.code !== 0) return block('failed', `gh pr create failed for ${branch}`, `${pr.stderr.trim().slice(0, 600)}\nThe branch is pushed (§8).`)
  const prUrl = pr.stdout.trim().split('\n').pop() ?? ''
  if (taskId) appendEvent(p.key, taskId, prLine(Date.now(), prUrl))
  const stat = G.out('diff', '--shortstat', `${rangeBase}...HEAD`) ?? ''
  const prItem = createItem(p.key, {
    kind: 'pr-ready',
    task_id: taskId,
    title: `PR ready to merge: ${title}`,
    body: prUrl,
    branch,
    details: { url: prUrl, verification: { command: v.command, code: v.code, tests: v.tests }, review: review.lines, diff: stat, push_gate: 'no findings', assertions: weakened },
    created_by: 'handoff',
  })
  notify(`bake: ${p.key}`, `PR ready: ${title}`, prItem ? { project: p.key, item_id: prItem.id, task_id: taskId } : null)
  out(prUrl)
  return 0
}

export const verifyCommand: Command = { name: 'verify', usage: '  bake verify', booleans: [], run: verify }
export const pushGateCommand: Command = { name: 'push-gate', usage: '  bake push-gate', booleans: [], run: pushGate }
export const handoffCommand: Command = { name: 'handoff', usage: '  bake handoff', booleans: [], run: handoff }

export const assertionsCommand: Command = { name: 'assertions', usage: '  bake assertions [--base <ref>]', booleans: [], run: assertions }
export const commands: Command[] = [verifyCommand, pushGateCommand, assertionsCommand, handoffCommand]
