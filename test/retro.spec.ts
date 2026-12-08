// Retro, gates, cases and improve commit to the bake repo, so they run in a throwaway clone.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import type { Correction } from '../lib/types.ts'

const ROOT = path.resolve(import.meta.dirname, '..')

function clone() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-retro-'))
  const bake = path.join(dir, 'bake')
  // Include uncommitted work: copy the tree, then make it a repo.
  fs.cpSync(ROOT, bake, { recursive: true, filter: (src) => !src.includes(`${path.sep}node_modules`) && !src.endsWith(`${path.sep}.git`) && !src.includes(`${path.sep}.git${path.sep}`) })
  const g = (cwd: string, ...a: string[]) => spawnSync('git', a, { cwd, encoding: 'utf8' })
  g(bake, 'init', '-q', '-b', 'main')
  g(bake, 'config', 'user.email', 't@t')
  g(bake, 'config', 'user.name', 't')
  g(bake, 'add', '.')
  g(bake, 'commit', '-qm', 'base')
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'app')
  fs.mkdirSync(repo)
  g(repo, 'init', '-q', '-b', 'main')
  g(repo, 'config', 'user.email', 't@t')
  g(repo, 'config', 'user.name', 't')
  const bare = path.join(dir, 'app.git')
  spawnSync('git', ['init', '-q', '--bare', bare])
  g(repo, 'remote', 'add', 'origin', bare)
  fs.mkdirSync(path.join(repo, 'docs'))
  fs.writeFileSync(path.join(repo, 'docs', 'STANDARDS.md'), '# Naming\n\nEnum suffix: Kind, Type, or Reason.\n')
  fs.writeFileSync(path.join(repo, 'lib.txt'), 'x\n')
  g(repo, 'add', '.')
  g(repo, 'commit', '-qm', 'init')
  g(repo, 'push', '-q', 'origin', 'main')
  fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
  fs.writeFileSync(
    path.join(home, 'adapters', 'app.json'),
    JSON.stringify({ project: 'app', match: { remote: bare }, status: 'approved', stage_map: [], graph: { nodes: [{ id: 'intake', label: 'Intake' }], routes: [] }, git: { base: 'main', allowed_remotes: ['origin'], sensitive_paths: [] }, project_layer: { proposal_paths: ['docs/STANDARDS.md'] } }, null, 2),
  )
  g(bake, 'add', '.')
  g(bake, 'commit', '-qm', 'adapter')
  const env = { ...process.env, BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_ADAPTERS_DIR: '' }
  delete (env as Record<string, string | undefined>).BAKE_ADAPTERS_DIR
  const run = (args: string[], input?: string) => spawnSync('node', [path.join(bake, 'bin', 'bake.ts'), ...args], { cwd: repo, input, encoding: 'utf8', env })
  return { dir, bake, home, repo, bare, g, run }
}

function note(c: ReturnType<typeof clone>, over: Record<string, unknown>) {
  const r = c.run(['note', '--json', '-'], JSON.stringify({ target: 'implementer', stage: 'implement', severity: 'major', produced: 'named an enum FooKind', corrected_to: 'enum suffix is Type, never Kind', reason: 'Kind 금지', ...over }))
  assert.equal(r.status, 0, r.stderr)
  return /recorded (\S+)/.exec(r.stdout)![1]
}

test('A5/A8: nominated single correction is proposed; unnominated single non-blocker is rejected; personal apply commits and promotes', () => {
  const c = clone()
  const id = note(c, { slug: 'enum kind', basis: `docs/STANDARDS.md at ${c.g(c.repo, 'rev-parse', '--short', 'HEAD').stdout.trim()}` })
  const prep = c.run(['retro', 'prepare', '--nominate', id])
  assert.equal(prep.status, 0, prep.stderr)
  const packet = JSON.parse(prep.stdout)
  assert.deepEqual(packet.nominated, [id])
  assert.equal(packet.open_corrections.length, 1)
  // A8: without the nomination the same proposal is rejected.
  const proposals = [
    { id: 'lint', correction_ids: [id], layer: 'project', rung: 'rule', target_path: 'docs/STANDARDS.md', summary: 'enum suffix Type only', change: 'Kind and Reason are no longer allowed' },
    { id: 'prompt', correction_ids: [id], layer: 'personal', rung: 'prompt', target_path: 'agents/bake-implementer.md', summary: 'name enums by the project rule', change: 'read the naming section before naming an enum' },
  ]
  fs.writeFileSync(path.join(c.dir, 'obs.json'), JSON.stringify(proposals))
  const v = JSON.parse(c.run(['retro', 'validate', '--file', path.join(c.dir, 'obs.json')]).stdout)
  assert.deepEqual(v.accepted.map((p: { id: string }) => p.id), ['lint', 'prompt'])
  c.run(['retro', 'prepare'])
  const v2 = JSON.parse(c.run(['retro', 'validate', '--file', path.join(c.dir, 'obs.json')]).stdout)
  assert.equal(v2.accepted.length, 0)
  assert.match(v2.rejected[0].reason, /D9/)
  // Personal layer: edit the target, then apply commits and promotes.
  c.run(['retro', 'prepare', '--nominate', id])
  c.run(['retro', 'validate', '--file', path.join(c.dir, 'obs.json')])
  fs.appendFileSync(path.join(c.bake, 'agents', 'bake-implementer.md'), '\nBefore naming an enum, read the naming section of the project standards.\n')
  const cs = c.run(['case', 'new', id, '--prompt', 'Add an enum for payment states.'])
  assert.equal(cs.status, 0, cs.stderr)
  assert.ok(fs.existsSync(path.join(c.bake, 'evals', id, 'graders', 'rule.md')))
  const ho = c.run(['case', 'new', id, '--holdout', '--prompt', 'Model the order lifecycle as an enum.'])
  assert.equal(ho.status, 0, ho.stderr)
  assert.ok(fs.existsSync(path.join(c.home, 'app', 'holdout', id, 'graders', 'rule.md')))
  assert.ok(!fs.existsSync(path.join(c.bake, 'holdout-evals')))
  const ap = c.run(['retro', 'apply', '--proposal', 'prompt'])
  assert.equal(ap.status, 0, ap.stderr)
  assert.match(c.g(c.bake, 'log', '-1', '--format=%B').stdout, new RegExp(`Corrections: ${id}`))
  const corr = fs.readFileSync(path.join(c.home, 'app', 'corrections', `${id}.md`), 'utf8')
  assert.match(corr, /status: promoted/)
  assert.match(corr, /promoted_to: agents\/bake-implementer.md@/)
})

test('project layer: propose-start makes a project worktree; finish refuses files outside proposal_paths and pushes the branch', () => {
  const c = clone()
  const a = note(c, { slug: 'kind one' })
  const b = note(c, { slug: 'kind two', produced: 'named StatusKind' })
  c.run(['retro', 'prepare'])
  fs.writeFileSync(path.join(c.dir, 'obs.json'), JSON.stringify([{ id: 'std', correction_ids: [a, b], layer: 'project', rung: 'rule', target_path: 'docs/STANDARDS.md', summary: 'enum suffix Type only', change: 'drop Kind and Reason' }]))
  c.run(['retro', 'validate', '--file', path.join(c.dir, 'obs.json')])
  const start = c.run(['retro', 'propose-start', '--proposal', 'std'])
  assert.equal(start.status, 0, start.stderr)
  const wt = start.stdout.trim()
  assert.ok(!wt.startsWith(c.home))
  fs.writeFileSync(path.join(wt, 'lib.txt'), 'changed\n')
  const bad = c.run(['retro', 'propose-finish', '--proposal', 'std'])
  assert.notEqual(bad.status, 0)
  assert.match(bad.stderr, /outside project_layer.proposal_paths/)
  spawnSync('git', ['checkout', '--', 'lib.txt'], { cwd: wt })
  fs.writeFileSync(path.join(wt, 'docs', 'STANDARDS.md'), '# Naming\n\nEnum suffix: Type.\n')
  const fin = c.run(['retro', 'propose-finish', '--proposal', 'std', '--title', 'docs: enum suffix is Type'])
  // No GitHub here: the push lands, gh pr create --draft fails.
  assert.equal(spawnSync('git', ['--git-dir', c.bare, 'branch', '--list', 'bake/proposal-std'], { encoding: 'utf8' }).stdout.trim(), 'bake/proposal-std')
  assert.match(fin.stderr + fin.stdout, /gh pr create --draft failed|https?:\/\//)
  // Nothing of the project was written into the bake repo.
  assert.equal(c.g(c.bake, 'status', '--porcelain').stdout.trim(), '')
})

test('basis changed since the promotion -> review_again (§8)', () => {
  const c = clone()
  const sha = c.g(c.repo, 'rev-parse', '--short', 'HEAD').stdout.trim()
  const id = note(c, { slug: 'basis', basis: `docs/STANDARDS.md §Naming at ${sha}` })
  const file = path.join(c.home, 'app', 'corrections', `${id}.md`)
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('status: open', 'status: promoted'))
  fs.writeFileSync(path.join(c.repo, 'docs', 'STANDARDS.md'), '# Naming\n\nchanged by the team\n')
  c.g(c.repo, 'commit', '-qam', 'team changes naming')
  const packet = JSON.parse(c.run(['retro', 'prepare']).stdout)
  assert.deepEqual(packet.review_again.map((x: { id: string }) => x.id), [id])
})

test('gates: accept writes auto_approve and commits; floor kinds refused; check prints auto', () => {
  const c = clone()
  assert.equal(c.run(['gates', 'check', 'slice']).stdout.trim(), 'ask')
  assert.equal(c.run(['gates', 'accept', 'slice']).status, 0)
  assert.equal(c.run(['gates', 'check', 'slice']).stdout.trim(), 'auto')
  assert.equal(c.run(['gates', 'check', 'spec-review', '--boundary']).stdout.trim(), 'ask')
  assert.notEqual(c.run(['gates', 'accept', 'push-gate']).status, 0)
  // The adapter is data in $BAKE_HOME (D43): changed there, nothing committed to the bake repo.
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(c.home, 'adapters', 'app.json'), 'utf8')).gates.auto_approve, ['slice'])
  assert.doesNotMatch(c.g(c.bake, 'log', '-1', '--format=%s').stdout, /auto-approve/)
  c.run(['gates', 'revert', 'slice'])
  assert.equal(c.run(['gates', 'check', 'slice']).stdout.trim(), 'ask')
})

test('D100: gates accept answers its gate-reduction item as the person; metrics count only person answers (D99)', () => {
  const c = clone()
  const inbox = path.join(c.home, 'app', 'inbox')
  const answers = path.join(c.home, 'app', 'answers')
  fs.mkdirSync(inbox, { recursive: true })
  fs.mkdirSync(answers, { recursive: true })
  const at = new Date(Date.now() - 60_000).toISOString()
  const put = (id: string, kind: string, body: string) => fs.writeFileSync(path.join(inbox, `${id}.json`), JSON.stringify({ id, project: 'app', task_id: null, kind, blocking: false, title: id, body, created_at: at, created_by: 'test' }))
  put('gate-auto-approve-slice-x', 'gate-reduction', 'evidence\nApply with: bake gates accept slice')
  put('gate-auto-approve-plan-x', 'gate-reduction', 'evidence\nApply with: bake gates accept plan')
  assert.equal(c.run(['gates', 'accept', 'slice']).status, 0)
  const ans = JSON.parse(fs.readFileSync(path.join(answers, 'gate-auto-approve-slice-x.json'), 'utf8'))
  assert.equal(ans.closed_by, 'person')
  assert.equal(ans.reason, 'accepted')
  assert.equal(fs.existsSync(path.join(answers, 'gate-auto-approve-plan-x.json')), false)
  // An item bake closed is not a response time.
  put('pr-ready-old', 'pr-ready', 'u')
  fs.writeFileSync(path.join(answers, 'pr-ready-old.json'), JSON.stringify({ item_id: 'pr-ready-old', answered_at: new Date(Date.parse(at) + 3_600_000 * 24 * 30).toISOString(), text: 'closed', closed_by: 'tick', reason: 'pr-merged' }))
  // myTimeMinutes holds the person's answer (about a minute), not the 30 days before tick closed pr-ready-old.
  const m = JSON.parse(c.run(['metrics']).stdout)
  assert.ok(m.myTimeMinutes < 60, String(m.myTimeMinutes))
})

test('A-5: interview is never automatic; accept is refused without writing; revert succeeds (D47)', () => {
  const c = clone()
  const adapterFile = path.join(c.home, 'adapters', 'app.json')
  const adapter = JSON.parse(fs.readFileSync(adapterFile, 'utf8'))
  adapter.gates = { auto_approve: ['interview'] }
  fs.writeFileSync(adapterFile, JSON.stringify(adapter, null, 2))
  const check = c.run(['gates', 'check', 'interview'])
  assert.equal(check.stdout.trim(), 'ask')
  assert.equal(check.status, 1)
  const enabledFile = path.join(c.home, 'app', 'gates-enabled.json')
  const adapterBefore = fs.readFileSync(adapterFile, 'utf8')
  const enabledBefore = fs.existsSync(enabledFile) ? fs.readFileSync(enabledFile, 'utf8') : null
  const accept = c.run(['gates', 'accept', 'interview'])
  assert.notEqual(accept.status, 0)
  assert.match(accept.stderr, /D29/)
  assert.equal(fs.readFileSync(adapterFile, 'utf8'), adapterBefore)
  assert.equal(fs.existsSync(enabledFile) ? fs.readFileSync(enabledFile, 'utf8') : null, enabledBefore)
  const revert = c.run(['gates', 'revert', 'interview'])
  assert.equal(revert.status, 0, revert.stderr)
  assert.deepEqual(JSON.parse(fs.readFileSync(adapterFile, 'utf8')).gates.auto_approve, [])
})

test('improve: a candidate naming a project is refused; accept commits; rollback reverts', () => {
  const c = clone()
  for (let i = 0; i < 3; i++) note(c, { slug: `impl ${i}`, stage: 'implement', session_id: 's' })
  // D124: the stage rate is the share of sessions that reached implement with a correction there.
  fs.appendFileSync(path.join(c.home, 'app', 'stage-log.jsonl'), JSON.stringify({ at: Date.now(), session_id: 's', stage: 'implement', uncertain: false }) + '\n')
  const sig = JSON.parse(c.run(['improve', 'signals']).stdout)
  assert.ok(sig.hypotheses.some((h: { id: string }) => h.id === 'stage-implement'))
  const cur = fs.readFileSync(path.join(c.bake, 'agents', 'bake-implementer.md'), 'utf8')
  fs.writeFileSync(path.join(c.dir, 'bad.json'), JSON.stringify({ new_content: cur + '\nIn the app project, ...\n', rationale: 'x' }))
  const bad = c.run(['improve', 'propose', '--hypothesis', 'stage-implement', '--from-file', path.join(c.dir, 'bad.json')])
  assert.notEqual(bad.status, 0)
  assert.match(bad.stderr, /names "app"/)
  fs.writeFileSync(path.join(c.dir, 'good.json'), JSON.stringify({ new_content: cur + '\nRun the focused checks before you reply.\n', rationale: 'first verify fails' }))
  const prop = c.run(['improve', 'propose', '--hypothesis', 'stage-implement', '--from-file', path.join(c.dir, 'good.json')])
  assert.equal(prop.status, 0, prop.stderr)
  const cid = /candidate (\S+)/.exec(prop.stdout)![1]
  assert.notEqual(c.run(['improve', 'accept', cid]).status, 0)
  assert.equal(c.run(['improve', 'accept', cid, '--force']).status, 0)
  assert.match(fs.readFileSync(path.join(c.bake, 'agents', 'bake-implementer.md'), 'utf8'), /focused checks before you reply/)
  assert.equal(c.run(['improve', 'rollback', cid]).status, 0)
  assert.ok(!fs.readFileSync(path.join(c.bake, 'agents', 'bake-implementer.md'), 'utf8').includes('focused checks before you reply.'))
})

test('A7: check-core fails when core names a project', () => {
  const c = clone()
  assert.equal(c.run(['check-core']).status, 0)
  fs.appendFileSync(path.join(c.bake, 'skills', 'bake', 'SKILL.md'), '\nFor app, also run x.\n')
  const r = c.run(['check-core'])
  assert.equal(r.status, 1)
  assert.match(r.stdout, /skills\/bake\/SKILL.md:\d+: names "app"/)
})

// D50: bake's own adapter (project = manifest name) is skipped by check-core.
function selfAdapter(c: ReturnType<typeof clone>) {
  fs.writeFileSync(
    path.join(c.home, 'adapters', 'bake.json'),
    JSON.stringify({ project: 'bake', skill: 'bake-note', match: { remote: 'git@github.com:cutehackers/bake.git' }, status: 'approved', stage_map: [], graph: { nodes: [{ id: 'intake', label: 'Intake' }], routes: [] }, git: { base: 'release-train', allowed_remotes: ['origin'], sensitive_paths: [] }, project_layer: { proposal_paths: [] } }, null, 2),
  )
}

test('D50: check-core skips the adapter whose project is the manifest name', () => {
  const c = clone()
  fs.rmSync(path.join(c.home, 'adapters', 'app.json'))
  selfAdapter(c)
  const r = c.run(['check-core'])
  assert.equal(r.status, 0, r.stdout)
  assert.match(r.stdout, /check-core: ok \(0 names checked/)
})

test('D50: another adapter is still checked next to the self adapter', () => {
  const c = clone()
  selfAdapter(c)
  fs.writeFileSync(path.join(c.home, 'adapters', 'app.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(c.home, 'adapters', 'app.json'), 'utf8')), skill: 'team-flow' }, null, 2))
  fs.appendFileSync(path.join(c.bake, 'skills', 'bake', 'SKILL.md'), '\nThen run team-flow.\n')
  const r = c.run(['check-core'])
  assert.equal(r.status, 1)
  assert.match(r.stdout, /names "team-flow"/)
  assert.doesNotMatch(r.stdout, /names "bake"/)
})

test('D50: without a readable manifest the self adapter is not skipped', () => {
  for (const broken of [null, '{ not json']) {
    const c = clone()
    fs.rmSync(path.join(c.home, 'adapters', 'app.json'))
    selfAdapter(c)
    const manifest = path.join(c.bake, '.claude-plugin', 'plugin.json')
    if (broken === null) fs.rmSync(manifest)
    else fs.writeFileSync(manifest, broken)
    const r = c.run(['check-core'])
    assert.equal(r.status, 1)
    assert.match(r.stdout, /names "bake"/)
  }
})

// ---------- retro candidates and triage (D55, 결정10, 14, 17) ----------

function cand(id: string, at: string, over: Record<string, unknown> = {}) {
  return { id, at, project: 'app', session_id: 's1', task_id: null, stage: 'implement', uncertain: false, source: 'gate', key: `k:${id}`, summary: `summary ${id}`, text: `text ${id}`, refs: [], ...over }
}

function writeCandidates(c: ReturnType<typeof clone>, list: unknown[]) {
  fs.mkdirSync(path.join(c.home, 'app'), { recursive: true })
  fs.writeFileSync(path.join(c.home, 'app', 'candidates.jsonl'), list.map((x) => JSON.stringify(x)).join('\n') + '\n')
}

function triageFile(c: ReturnType<typeof clone>) {
  return path.join(c.home, 'app', 'candidate-triage.jsonl')
}

function filesUnder(dir: string): Record<string, string> {
  const out: Record<string, string> = {}
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name)
      if (e.isDirectory()) walk(f)
      else out[path.relative(dir, f)] = fs.readFileSync(f, 'utf8')
    }
  }
  walk(dir)
  return out
}

test('A-15: retro candidates prints open count and at most 30 newest, writes nothing', () => {
  const c = clone()
  // Nothing recorded yet: the empty result, and no file appears.
  const before0 = filesUnder(c.home)
  const empty = c.run(['retro', 'candidates'])
  assert.equal(empty.status, 0, empty.stderr)
  assert.deepEqual(JSON.parse(empty.stdout), { open: 0, shown: [], recent: [] })
  assert.deepEqual(filesUnder(c.home), before0)
  const list = Array.from({ length: 35 }, (_, i) => cand(`c${String(i).padStart(2, '0')}`, `2026-10-01T00:00:${String(i).padStart(2, '0')}.000Z`))
  writeCandidates(c, list)
  const before = filesUnder(c.home)
  const r = c.run(['retro', 'candidates'])
  assert.equal(r.status, 0, r.stderr)
  const v = JSON.parse(r.stdout)
  assert.equal(v.open, 35)
  assert.equal(v.shown.length, 30)
  assert.equal(v.shown[0].id, 'c34')
  assert.equal(v.shown[29].id, 'c05')
  assert.deepEqual(v.recent, [])
  assert.deepEqual(filesUnder(c.home), before)
})

test('D123: retro candidates leaves out prompt candidates unless the adapter turns them on, and writes nothing', () => {
  const c = clone()
  writeCandidates(c, [cand('g', '2026-10-01T00:00:01.000Z'), cand('p', '2026-10-01T00:00:02.000Z', { source: 'prompt', signal: '말고' })])
  const before = filesUnder(c.home)
  const off = JSON.parse(c.run(['retro', 'candidates']).stdout)
  assert.equal(off.open, 1)
  assert.deepEqual(off.shown.map((x: { id: string }) => x.id), ['g'])
  assert.deepEqual(filesUnder(c.home), before)
  const f = path.join(c.home, 'adapters', 'app.json')
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), candidates: { prompt_signals: true } }, null, 2))
  const on = JSON.parse(c.run(['retro', 'candidates']).stdout)
  assert.equal(on.open, 2)
  assert.deepEqual(on.shown.map((x: { id: string }) => x.id), ['p', 'g'])
})

test('A-16: triage --noted and --drop append one line per id; closed candidates leave the list', () => {
  const c = clone()
  const corr = note(c, { slug: 'from candidate' })
  writeCandidates(c, [cand('a', '2026-10-01T00:00:01.000Z'), cand('b', '2026-10-01T00:00:02.000Z'), cand('d', '2026-10-01T00:00:03.000Z'), cand('e', '2026-10-01T00:00:04.000Z')])
  const n = c.run(['retro', 'triage', 'a', '--noted', corr])
  assert.equal(n.status, 0, n.stderr)
  const lines1 = fs.readFileSync(triageFile(c), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(lines1.length, 1)
  assert.equal(lines1[0].candidate_id, 'a')
  assert.equal(lines1[0].outcome, 'noted')
  assert.equal(lines1[0].correction_id, corr)
  assert.ok(lines1[0].at)
  const after = JSON.parse(c.run(['retro', 'candidates']).stdout)
  assert.equal(after.open, 3)
  assert.ok(!after.shown.some((x: { id: string }) => x.id === 'a'))
  const d = c.run(['retro', 'triage', '--drop', 'b', 'd'])
  assert.equal(d.status, 0, d.stderr)
  const lines2 = fs.readFileSync(triageFile(c), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(lines2.length, 3)
  assert.deepEqual(lines2.slice(1).map((l) => [l.candidate_id, l.outcome, l.correction_id]), [['b', 'dropped', undefined], ['d', 'dropped', undefined]])
  const left = JSON.parse(c.run(['retro', 'candidates']).stdout)
  assert.equal(left.open, 1)
  assert.deepEqual(left.shown.map((x: { id: string }) => x.id), ['e'])
})

test('A-17: triage with an unknown, closed, or missing-correction id exits 1 and writes nothing', () => {
  const c = clone()
  const corr = note(c, { slug: 'from candidate' })
  writeCandidates(c, [cand('a', '2026-10-01T00:00:01.000Z'), cand('b', '2026-10-01T00:00:02.000Z')])
  assert.equal(c.run(['retro', 'triage', 'a', '--drop']).status, 0)
  const before = fs.readFileSync(triageFile(c), 'utf8')
  for (const args of [
    ['retro', 'triage', 'b', 'nope', '--drop'],
    ['retro', 'triage', 'b', 'a', '--drop'],
    ['retro', 'triage', 'b', '--noted', 'no-such-correction'],
    ['retro', 'triage', 'b', '--noted', corr, '--drop'],
    ['retro', 'triage', 'b'],
    ['retro', 'triage', '--drop'],
  ]) {
    const r = c.run(args)
    assert.equal(r.status, 1, `${args.join(' ')}: ${r.stdout}${r.stderr}`)
    assert.equal(fs.readFileSync(triageFile(c), 'utf8'), before, args.join(' '))
  }
  // No triage file yet: a failing triage does not create it.
  const c2 = clone()
  writeCandidates(c2, [cand('a', '2026-10-01T00:00:01.000Z')])
  assert.equal(c2.run(['retro', 'triage', 'x', '--drop']).status, 1)
  assert.ok(!fs.existsSync(triageFile(c2)))
})

test('A-18: an unattended run is refused retro candidates and retro triage', async () => {
  const { checkPart, HEADLESS_BAKE } = await import('../lib/headless.ts')
  assert.ok(!HEADLESS_BAKE.includes('retro'))
  const ctx = { worktree: null, inside: () => true } as unknown as Parameters<typeof checkPart>[1]
  for (const cmd of ['bake retro candidates', 'bake retro triage x --drop']) assert.equal(checkPart(cmd, ctx).ok, false, cmd)
  const c = clone()
  writeCandidates(c, [cand('a', '2026-10-01T00:00:01.000Z')])
  const env = { ...process.env, BAKE_HOME: c.home, BAKE_NO_NOTIFY: '1', BAKE_HEADLESS: '1' }
  for (const args of [['retro', 'candidates'], ['retro', 'triage', 'a', '--drop']]) {
    const r = spawnSync('node', [path.join(c.bake, 'bin', 'bake.ts'), ...args], { cwd: c.repo, encoding: 'utf8', env })
    assert.equal(r.status, 3, args.join(' '))
  }
  assert.ok(!fs.existsSync(triageFile(c)))
})

test('A-25: retro candidates returns the recent chain problem -> correction -> promotion and changes no file', () => {
  const c = clone()
  const promoted = note(c, { slug: 'promoted one' })
  const open = note(c, { slug: 'open one', produced: 'named StatusKind' })
  // Promote one correction by editing its file the way retro apply does.
  const pf = path.join(c.home, 'app', 'corrections', `${promoted}.md`)
  fs.writeFileSync(pf, fs.readFileSync(pf, 'utf8').replace(/status: open/, 'status: promoted\npromoted_to: agents/bake-implementer.md@abc123'))
  writeCandidates(c, [cand('p', '2026-10-01T00:00:01.000Z'), cand('o', '2026-10-01T00:00:02.000Z'), cand('x', '2026-10-01T00:00:03.000Z'), cand('m', '2026-10-01T00:00:04.000Z')])
  fs.writeFileSync(
    triageFile(c),
    [
      { at: '2026-10-02T00:00:01.000Z', candidate_id: 'p', outcome: 'noted', correction_id: promoted },
      { at: '2026-10-02T00:00:02.000Z', candidate_id: 'x', outcome: 'dropped' },
      { at: '2026-10-02T00:00:03.000Z', candidate_id: 'o', outcome: 'noted', correction_id: open },
    ].map((l) => JSON.stringify(l)).join('\n') + '\n',
  )
  const before = filesUnder(c.home)
  const r = c.run(['retro', 'candidates'])
  assert.equal(r.status, 0, r.stderr)
  const v = JSON.parse(r.stdout)
  assert.equal(v.open, 1)
  assert.deepEqual(v.shown.map((x: { id: string }) => x.id), ['m'])
  assert.deepEqual(v.recent, [
    { candidate_id: 'o', summary: 'summary o', noted_at: '2026-10-02T00:00:03.000Z', correction_id: open, correction_status: 'open' },
    { candidate_id: 'p', summary: 'summary p', noted_at: '2026-10-02T00:00:01.000Z', correction_id: promoted, correction_status: 'promoted', promoted_to: 'agents/bake-implementer.md@abc123' },
  ])
  assert.deepEqual(filesUnder(c.home), before)
  // A correction file that is gone shows as missing.
  fs.rmSync(pf)
  const v2 = JSON.parse(c.run(['retro', 'candidates']).stdout)
  assert.equal(v2.recent[1].correction_status, 'missing')
  assert.ok(!('promoted_to' in v2.recent[1]))
})

test('D134: the packet carries the prompt layer size; over budget, a prompt proposal must name what it deletes', async () => {
  const { promptLayer, validateProposals, PROMPT_BUDGET_BYTES } = await import('../lib/retro.ts')
  const layer = promptLayer([{ path: 'skills/bake/SKILL.md', bytes: 50_000 }, { path: 'agents/a.md', bytes: 20_000 }])
  assert.deepEqual(layer, { total: 70_000, budget: PROMPT_BUDGET_BYTES, over: true, files: [{ path: 'skills/bake/SKILL.md', bytes: 50_000 }, { path: 'agents/a.md', bytes: 20_000 }] })
  const corr: Correction = { id: 'c1', created_at: '2026-10-21T00:00:00Z', project: 'p', stage: 'implement', target: 'implementer', source: 'human', severity: 'blocker', status: 'open', refs: [], produced: 'a', corrected_to: 'b', reason: 'c' }
  const ctx = { corrections: [corr], nominated: new Set<string>(), projectProposalPaths: [], forbiddenNames: [], promptOver: true }
  const add = { id: 'p', correction_ids: ['c1'], layer: 'personal' as const, rung: 'prompt' as const, target_path: 'agents/bake-implementer.md', summary: 's', change: 'add a line' }
  assert.match(validateProposals([add], ctx).rejected[0]?.reason ?? '', /prompt layer is over its budget/)
  assert.equal(validateProposals([{ ...add, deletes: ['the old enum line'] }], ctx).accepted.length, 1)
  assert.equal(validateProposals([{ ...add, rung: 'check' as const, target_path: 'lib/x.ts' }], ctx).accepted.length, 1)
  assert.equal(validateProposals([add], { ...ctx, promptOver: false }).accepted.length, 1)
  const c = clone()
  const packet = JSON.parse(c.run(['retro', 'prepare']).stdout)
  const real = ['skills', 'agents'].flatMap((d) => fs.readdirSync(path.join(c.bake, d)).flatMap((n) => {
    const f = d === 'skills' ? path.join(c.bake, d, n, 'SKILL.md') : path.join(c.bake, d, n)
    return d === 'agents' && !n.endsWith('.md') ? [] : fs.existsSync(f) ? [fs.statSync(f).size] : []
  }))
  assert.equal(packet.prompt_layer.total, real.reduce((a, b) => a + b, 0))
  assert.equal(packet.prompt_layer.budget, PROMPT_BUDGET_BYTES)
  assert.ok(packet.rules.some((r: string) => /§4\.10/.test(r)))
})
