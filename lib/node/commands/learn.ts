// Learning commands (spec 2026-11-24-arch-restructure D13): the /bake-note writer, the retro pipeline
// (D3, D9, D10, D33), and the failure collector (D8).

import fs from 'node:fs'
import path from 'node:path'
import { BAKE_ROOT, bakeHome, homeWritable } from '../home.ts'
import { resolveProject, rememberProject } from '../project.ts'
import type { Project } from '../project.ts'
import { ensureDir, readJson, writeJsonAtomic } from '../fsx.ts'
import { loadCorrections, updateCorrection, writeCorrection } from '../corrections.ts'
import { buildCorrection, serializeCorrection } from '../../correction.ts'
import type { DraftInput } from '../../correction.ts'
import { changedFiles, defaultBranch, git, headSha, run } from '../git.ts'
import { createWorktree } from '../worktree.ts'
import type { Correction } from '../../types.ts'
import { promptLayer, validateProposals, PERSONAL_PATHS, RUNG_ORDER } from '../../retro.ts'
import type { Proposal } from '../../retro.ts'
import { matchesAny, parseDiff, scan, formatFindings } from '../../pushgate.ts'
import { sanitize } from '../../mask.ts'
import { CliError, flag, has, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import { forbiddenNames, scanCore } from '../corescan.ts'
import { createItem } from '../inbox.ts'
import { projectFor } from '../projectfor.ts'
import { appendTriage, readCandidates, readTriage } from '../candidates.ts'
import { improvementChain, openCandidates, shownSources } from '../../candidate.ts'
import type { TriageLine } from '../../candidate.ts'
import { usageError, type Command } from './types.ts'

// ---------- note ----------

function readDraft(a: Args): DraftInput & { project?: string } {
  const file = flag(a, 'json')
  const text = file && file !== '-' ? fs.readFileSync(file, 'utf8') : fs.readFileSync(0, 'utf8')
  try {
    return JSON.parse(text) as DraftInput
  } catch {
    throw new CliError('bake note: the draft must be JSON')
  }
}

// /bake-note writes through this, so masking and code removal (D32) are code, not prompt.
// --dry-run prints the record as it would be written, for the confirmation step (D35).
export function note(a: Args): number {
  const draft = readDraft(a)
  const p = resolveProject(process.cwd())
  const input: DraftInput = {
    ...draft,
    project: draft.project || p.key,
    session_id: draft.session_id ?? process.env.CLAUDE_SESSION_ID,
  }
  if (has(a, 'dry-run')) {
    const b = buildCorrection(input, new Date())
    if (b.errors.length) throw new CliError('bake note: ' + b.errors.join('; '))
    out(serializeCorrection(b.correction))
    if (b.secrets.length) out(`masked secrets: ${b.secrets.join(', ')}`)
    if (b.codeBlocks) out(`code blocks replaced by refs: ${b.codeBlocks}`)
    return 0
  }
  if (!homeWritable()) throw new CliError(`bake note: ${bakeHome()} is not writable; nothing was recorded`)
  const r = writeCorrection(input)
  if (!r.file) throw new CliError('bake note: ' + r.errors.join('; '))
  rememberProject(p)
  out(`recorded ${r.correction.id}\n${r.file}`)
  if (r.secrets.length) out(`masked secrets: ${r.secrets.join(', ')}`)
  if (r.codeBlocks) out(`code blocks replaced by refs: ${r.codeBlocks}`)
  return 0
}


// ---------- retro ----------

function retroDir(p: Project): string {
  return path.join(p.dirs.root, 'retro')
}

// §8: a correction whose basis rule changed since its commit is marked for review.
export function basisChanged(p: Project, c: Correction): boolean {
  if (!c.basis || !p.mainWorktree) return false
  const m = /^(\S+).*?\bat ([0-9a-f]{7,40})\b/.exec(c.basis)
  if (!m) return false
  const changed = git(p.mainWorktree, 'log', '--format=%H', `${m[2]}..HEAD`, '--', m[1])
  return Boolean(changed)
}

export function retroPrepare(p: Project, nominated: string[]): Record<string, unknown> {
  const all = loadCorrections(p.key)
  const open = all.filter((c) => c.status === 'open')
  const promoted = all.filter((c) => c.status === 'promoted')
  const packet = {
    project: p.key,
    prepared_at: new Date().toISOString(),
    nominated,
    ladder: RUNG_ORDER,
    personal_paths: PERSONAL_PATHS,
    project_proposal_paths: p.adapter.project_layer?.proposal_paths ?? [],
    personal_files: ['skills', 'agents', 'hooks', 'lib', 'mod'].flatMap((d) => listRel(path.join(BAKE_ROOT, d))),
    open_corrections: open,
    review_again: promoted.filter((c) => basisChanged(p, c)).map((c) => ({ id: c.id, basis: c.basis, promoted_to: c.promoted_to })),
    prompt_layer: promptLayer(promptFiles()),
    rules: [
      'Propose only for 2+ corrections with the same pattern, a blocker, or a nominated correction (D9).',
      'Pick the most mechanical rung first: check (lint/hook/CI) > rule (repo rules) > decision (ADR) > prompt.',
      'A rule that names a project goes to the project (layer "project"); the personal layer is project-agnostic (D3).',
      'Cite correction ids in every proposal. Propose deleting rules nothing uses.',
      'Every prompt and rule line is read on every run and costs tokens (D134). When prompt_layer.over is true, a prompt or rule proposal must list what it removes in deletes.',
      'SPEC §4.10 lists each mechanism, the model weakness it covers and the signal to remove it (D135). Propose removing a mechanism whose signal points that way.',
    ],
  }
  ensureDir(retroDir(p))
  writeJsonAtomic(path.join(retroDir(p), 'packet.json'), packet)
  return packet
}

// D134: the personal prompt files and their sizes.
function promptFiles(): { path: string; bytes: number }[] {
  const out: { path: string; bytes: number }[] = []
  const skills = path.join(BAKE_ROOT, 'skills')
  for (const n of fs.existsSync(skills) ? fs.readdirSync(skills).sort() : []) {
    const f = path.join(skills, n, 'SKILL.md')
    if (fs.existsSync(f)) out.push({ path: `skills/${n}/SKILL.md`, bytes: fs.statSync(f).size })
  }
  const agents = path.join(BAKE_ROOT, 'agents')
  for (const n of fs.existsSync(agents) ? fs.readdirSync(agents).sort() : []) {
    if (n.endsWith('.md')) out.push({ path: `agents/${n}`, bytes: fs.statSync(path.join(agents, n)).size })
  }
  return out
}

function listRel(dir: string): string[] {
  const out: string[] = []
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue
      const f = path.join(d, e.name)
      if (e.isDirectory()) walk(f)
      else out.push(path.relative(BAKE_ROOT, f))
    }
  }
  try {
    walk(dir)
  } catch {
    // missing dir
  }
  return out
}

function readProposals(a: Args, p: Project): Proposal[] {
  const file = flag(a, 'file') ?? path.join(retroDir(p), 'proposals.json')
  const text = file === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(file, 'utf8')
  const m = /\[[\s\S]*\]/.exec(text)
  if (!m) throw new CliError('no JSON array of proposals found')
  // Observer text is stored in $BAKE_HOME: no code, no secrets (D32).
  const list = (JSON.parse(m[0]) as Proposal[]).map((x) => ({ ...x, summary: sanitize(String(x.summary ?? '')).text, change: sanitize(String(x.change ?? '')).text }))
  if (file === '-' || flag(a, 'file')) writeJsonAtomic(path.join(retroDir(p), 'proposals.json'), list)
  return list
}

function retroContext(p: Project, nominated: string[]) {
  return {
    corrections: loadCorrections(p.key),
    nominated: new Set(nominated),
    projectProposalPaths: p.adapter.project_layer?.proposal_paths ?? [],
    forbiddenNames: forbiddenNames(),
    promptOver: readJson<{ prompt_layer?: { over?: boolean } }>(path.join(retroDir(p), 'packet.json'))?.prompt_layer?.over ?? false,
  }
}

function packetNominated(p: Project): string[] {
  return readJson<{ nominated: string[] }>(path.join(retroDir(p), 'packet.json'))?.nominated ?? []
}

function findProposal(a: Args, p: Project): Proposal {
  const id = flag(a, 'proposal')
  const list = readJson<Proposal[]>(path.join(retroDir(p), 'proposals.json')) ?? []
  const pr = list.find((x) => x.id === id)
  if (!pr) throw new CliError(`no proposal ${id}; run bake retro validate --file <observer output> first`)
  const v = validateProposals([pr], retroContext(p, packetNominated(p)))
  if (!v.accepted.length) throw new CliError(`proposal ${id} is rejected: ${v.rejected[0]?.reason}`)
  return pr
}

function markPromoted(p: Project, ids: string[], to: string): void {
  for (const c of loadCorrections(p.key)) {
    if (ids.includes(c.id)) updateCorrection(p.key, { ...c, status: 'promoted', promoted_to: to })
  }
}

// 결정14: at most this many open candidates are shown per retro; the rest wait for the next one.
const CANDIDATES_SHOWN = 30

// `bake retro candidates`: reads candidates, triage lines and corrections; writes nothing (결정10, 17).
export function retroCandidates(p: Project): { open: number; shown: unknown[]; recent: unknown[] } {
  const c = readCandidates(p.key)
  const t = readTriage(p.key)
  // D123: prompt candidates stay out of the list unless the adapter turns that source on. Nothing is written.
  const open = shownSources(openCandidates(c, t), p.selected?.candidates?.prompt_signals === true)
  return { open: open.length, shown: open.slice(0, CANDIDATES_SHOWN), recent: improvementChain(c, t, loadCorrections(p.key)) }
}

// `bake retro triage`: checks every id first and appends only when all pass (결정10).
export function retroTriage(p: Project, ids: string[], noted: string | undefined, drop: boolean): TriageLine[] {
  if (!ids.length) throw new CliError('bake retro triage <candidate-id>... --noted <correction-id> | --drop')
  if (drop === (noted !== undefined)) throw new CliError('bake retro triage needs exactly one of --noted <correction-id> and --drop')
  const c = readCandidates(p.key)
  const t = readTriage(p.key)
  const known = new Set(c.map((x) => x.id))
  const open = new Set(openCandidates(c, t).map((x) => x.id))
  const errors: string[] = []
  for (const id of new Set(ids)) {
    if (!known.has(id)) errors.push(`no candidate ${id}`)
    else if (!open.has(id)) errors.push(`candidate ${id} is already closed`)
  }
  if (noted !== undefined && !loadCorrections(p.key).some((x) => x.id === noted)) errors.push(`no correction ${noted}`)
  if (errors.length) throw new CliError(errors.join('; '))
  const at = new Date().toISOString()
  const lines: TriageLine[] = [...new Set(ids)].map((id) => (noted !== undefined ? { at, candidate_id: id, outcome: 'noted', correction_id: noted } : { at, candidate_id: id, outcome: 'dropped' }))
  appendTriage(p.key, lines)
  return lines
}

export function retro(a: Args): number {
  const sub = a._[0]
  const p = projectFor(a, { remember: sub !== 'candidates' })
  if (sub === 'prepare') {
    const nominated = a.multi.nominate ?? []
    const packet = retroPrepare(p, nominated)
    out(JSON.stringify(packet, null, 2))
    return 0
  }
  if (sub === 'validate') {
    const list = readProposals(a, p)
    const r = validateProposals(list, retroContext(p, packetNominated(p)))
    out(JSON.stringify(r, null, 2))
    return 0
  }
  if (sub === 'apply') {
    // Personal layer: the skill already edited target_path in the bake repo after the person approved (D10).
    const pr = findProposal(a, p)
    if (pr.layer !== 'personal') throw new CliError('apply is for personal-layer proposals; use propose-start/propose-finish')
    const changed = changedFiles(BAKE_ROOT)
    if (!changed.length) throw new CliError('no change in the bake repo to apply')
    const outside = changed.filter((f) => f !== pr.target_path && !f.startsWith('evals/'))
    if (outside.length) throw new CliError(`changes outside ${pr.target_path}: ${outside.join(', ')}`)
    const hits = scanCore()
    if (hits.length) throw new CliError(`check-core failed (A7): ${hits.map((h) => `${h.file}:${h.line} ${h.name}`).join('; ')}`)
    run('git', ['add', '--', ...changed], { cwd: BAKE_ROOT })
    const msg = `promote: ${pr.summary}\n\nCorrections: ${pr.correction_ids.join(', ')}\nRung: ${pr.rung}`
    const c = run('git', ['commit', '-q', '-m', msg], { cwd: BAKE_ROOT })
    if (c.code !== 0) throw new CliError(`commit failed: ${c.stderr}`)
    const sha = headSha(BAKE_ROOT) ?? ''
    markPromoted(p, pr.correction_ids, `${pr.target_path}@${sha.slice(0, 12)}`)
    writeJsonAtomic(path.join(p.dirs.proposals, `${pr.id}.json`), { id: pr.id, layer: 'personal', correction_ids: pr.correction_ids, target: pr.target_path, commit: sha, status: 'applied', at: new Date().toISOString() })
    out(`applied ${pr.id} as ${sha.slice(0, 12)}; corrections ${pr.correction_ids.join(', ')} promoted`)
    return 0
  }
  if (sub === 'propose-start') {
    const pr = findProposal(a, p)
    if (pr.layer !== 'project') throw new CliError('propose-start is for project-layer proposals')
    if (!p.mainWorktree) throw new CliError('project repository unknown')
    const wt = createWorktree(p.adapter, p.mainWorktree, `proposal-${pr.id}`, flag(a, 'branch') ?? `bake/proposal-${pr.id}`)
    writeJsonAtomic(path.join(p.dirs.proposals, `${pr.id}.json`), { id: pr.id, layer: 'project', correction_ids: pr.correction_ids, target: pr.target_path, branch: wt.branch, worktree: wt.path, status: 'editing', at: new Date().toISOString() })
    out(wt.path)
    return 0
  }
  if (sub === 'propose-finish') {
    const pr = findProposal(a, p)
    const rec = readJson<{ branch: string; worktree: string }>(path.join(p.dirs.proposals, `${pr.id}.json`))
    if (!rec) throw new CliError('run propose-start first')
    const wt = rec.worktree
    const changed = changedFiles(wt)
    if (!changed.length) throw new CliError('no change in the proposal worktree')
    const allowed = p.adapter.project_layer?.proposal_paths ?? []
    const outside = changed.filter((f) => !matchesAny(f, allowed))
    if (outside.length) throw new CliError(`changes outside project_layer.proposal_paths: ${outside.join(', ')}`)
    run('git', ['add', '--', ...changed], { cwd: wt })
    const subject = sanitize(flag(a, 'title') ?? `docs: ${pr.summary}`).text
    const body = sanitize(`${pr.summary}\n\n${pr.change}\n\nbake corrections: ${pr.correction_ids.join(', ')}`).text
    const c = run('git', ['commit', '-q', '-m', subject, '-m', body], { cwd: wt })
    if (c.code !== 0) throw new CliError(`commit failed: ${c.stderr}`)
    const remote = 'origin'
    if (!(p.adapter.git?.allowed_remotes ?? ['origin']).includes(remote)) throw new CliError('origin is not an allowed remote')
    // The push gate's secret scan covers proposals too; their paths are expected to be policy files (D19 (2)).
    const baseName = p.adapter.git?.base ?? defaultBranch(wt) ?? 'main'
    const baseRefName = git(wt, 'rev-parse', '--verify', '--quiet', `origin/${baseName}`) ? `origin/${baseName}` : baseName
    const secrets = scan(parseDiff(run('git', ['log', '-p', '--text', '--no-textconv', '--no-ext-diff', '--format=', '--no-color', `${baseRefName}..HEAD`], { cwd: wt }).stdout), []).filter((f) => f.category === 'secret')
    if (secrets.length) throw new CliError(`push gate: ${formatFindings(secrets)}; not pushing`)
    const push = run('git', ['push', '-u', remote, `${rec.branch}:${rec.branch}`], { cwd: wt, timeoutMs: 5 * 60_000 })
    if (push.code !== 0) throw new CliError(`push failed: ${push.stderr.trim()}`)
    const base = p.adapter.git?.base ?? defaultBranch(wt) ?? 'main'
    const prr = run('gh', ['pr', 'create', '--draft', '--base', base, '--head', rec.branch, '--title', subject, '--body', body], { cwd: wt, timeoutMs: 120_000 })
    if (prr.code !== 0) throw new CliError(`gh pr create --draft failed: ${prr.stderr.trim()}`)
    const url = prr.stdout.trim().split('\n').pop() ?? ''
    writeJsonAtomic(path.join(p.dirs.proposals, `${pr.id}.json`), { ...rec, id: pr.id, layer: 'project', correction_ids: pr.correction_ids, target: pr.target_path, pr_url: url, status: 'draft', at: new Date().toISOString() })
    markPromoted(p, pr.correction_ids, url)
    createItem(p.key, { kind: 'project-proposal', task_id: null, title: `draft PR for ${pr.summary}`, body: `${url}\nReady for review and merge are yours (D33).`, created_by: 'retro' })
    out(url)
    return 0
  }
  if (sub === 'candidates') {
    out(JSON.stringify(retroCandidates(p), null, 2))
    return 0
  }
  if (sub === 'triage') {
    const lines = retroTriage(p, a._.slice(1), has(a, 'noted') ? flag(a, 'noted') ?? '' : undefined, has(a, 'drop'))
    out(lines.map((l) => `${l.outcome} ${l.candidate_id}${l.correction_id ? ` -> ${l.correction_id}` : ''}`).join('\n'))
    return 0
  }
  if (sub === 'dismiss') {
    const id = a._[1]
    const c = loadCorrections(p.key).find((x) => x.id === id)
    if (!c) throw new CliError(`no correction ${id}`)
    updateCorrection(p.key, { ...c, status: 'dismissed' })
    out(`dismissed ${id}`)
    return 0
  }
  throw usageError(retroCommand)
}

// ---------- failure collector (D8) ----------

interface CollectorState {
  last_sha?: string
  seen_runs: number[]
}

export function collectProject(p: Project): Correction[] {
  if (!p.mainWorktree) return []
  const repo = p.mainWorktree
  const state = readJson<CollectorState>(p.dirs.collector) ?? { seen_runs: [] }
  const base = p.adapter.git?.base ?? defaultBranch(repo) ?? 'main'
  const ref = git(repo, 'rev-parse', '--verify', '--quiet', `origin/${base}`) ? `origin/${base}` : base
  const range = state.last_sha ? `${state.last_sha}..${ref}` : `${ref}~200..${ref}`
  const log = git(repo, 'log', '--format=%H%x1f%s%x1f%b%x1e', range) ?? git(repo, 'log', '-200', '--format=%H%x1f%s%x1f%b%x1e', ref) ?? ''
  const made: Correction[] = []
  for (const rec of log.split('\x1e')) {
    const [sha, subject, body] = rec.trim().split('\x1f')
    if (!sha || !subject) continue
    const revert = /^Revert "(.+)"/.exec(subject)
    const regression = !revert && /regression|회귀/i.test(subject + ' ' + (body ?? '')) && /^(fix|hotfix)/i.test(subject)
    if (!revert && !regression) continue
    const reverted = /This reverts commit ([0-9a-f]{7,40})/.exec(body ?? '')?.[1]
    const w = writeCorrection({
      project: p.key,
      stage: 'review',
      target: revert ? `change "${revert[1]}"` : `change fixed by "${subject}"`,
      source: revert ? 'revert' : 'regression-fix',
      severity: 'major',
      refs: [sha, ...(reverted ? [reverted] : [])],
      produced: revert ? `Commit ${reverted ?? '?'} ("${revert[1]}") shipped and was reverted.` : `A regression shipped and needed the fix "${subject}".`,
      corrected_to: revert ? 'The change should not have passed verification and review as it was.' : 'Verification and review should have caught the regression before merge.',
      reason: (body ?? '').split('\n').find((l) => l.trim() && !l.startsWith('This reverts commit')) ?? 'collected from git log',
      slug: `${revert ? 'revert' : 'regression'}-${sha.slice(0, 8)}`,
    })
    if (w.file) made.push(w.correction)
  }
  const tip = git(repo, 'rev-parse', ref)
  // CI failures on bake task branches and the base branch.
  const gh = run('gh', ['run', 'list', '--status', 'failure', '--limit', '50', '--json', 'databaseId,headBranch,headSha,workflowName,url,createdAt'], { cwd: repo, timeoutMs: 60_000 })
  const seen = new Set(state.seen_runs)
  if (gh.code === 0) {
    let runs: { databaseId: number; headBranch: string; headSha: string; workflowName: string; url: string }[] = []
    try {
      runs = JSON.parse(gh.stdout)
    } catch {
      runs = []
    }
    for (const r of runs) {
      if (seen.has(r.databaseId)) continue
      seen.add(r.databaseId)
      if (!(r.headBranch.startsWith('bake/') || r.headBranch === base)) continue
      const w = writeCorrection({
        project: p.key,
        stage: 'verify',
        target: `CI workflow ${r.workflowName}`,
        source: 'ci',
        severity: r.headBranch === base ? 'blocker' : 'major',
        refs: [r.url, r.headSha],
        produced: `${r.workflowName} failed on ${r.headBranch} at ${r.headSha.slice(0, 8)} after local verification passed.`,
        corrected_to: `Local verification should run what ${r.workflowName} runs, so the failure shows before push.`,
        reason: 'collected from gh run list',
        slug: `ci-${r.databaseId}`,
      })
      if (w.file) made.push(w.correction)
    }
  }
  writeJsonAtomic(p.dirs.collector, { last_sha: tip ?? state.last_sha, seen_runs: [...seen].slice(-500) })
  return made
}

export function collect(a: Args): number {
  const p = projectFor(a)
  const made = collectProject(p)
  out(made.length ? made.map((c) => `${c.id}  ${c.source}  ${c.target}`).join('\n') : 'collect: nothing new')
  return 0
}

// ---------- commands ----------

// `booleans` are the flags each command takes without a value. Parsing takes the union of all commands'
// booleans (spec 2026-11-24-arch-restructure D13), less the flags a command's usage shows with a value (D17,
// O7). `json` is not one for note: its usage shows `--json <file|->`, so it takes a file or `-`.
export const noteCommand: Command = {
  name: 'note',
  usage: 'bake note --json <file|->     write one correction (used by /bake-note); --dry-run to preview',
  booleans: ['dry-run'],
  run: note,
}

export const retroCommand: Command = {
  name: 'retro',
  usage: [
    'bake retro prepare [--nominate id]... | validate --file <json> | apply --proposal id | dismiss <correction-id>',
    'bake retro propose-start --proposal id | propose-finish --proposal id | candidates',
    'bake retro triage <candidate-id>... --noted <correction-id> | --drop',
  ].join('\n'),
  booleans: ['drop'],
  run: retro,
}

export const collectCommand: Command = {
  name: 'collect',
  usage: 'bake collect                  failure collector (CI failures, reverts, regression fixes)',
  booleans: [],
  run: collect,
}

export const commands: Command[] = [noteCommand, retroCommand, collectCommand]
