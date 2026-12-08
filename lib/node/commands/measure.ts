// Measuring commands (spec 2026-11-24-arch-restructure D13): metrics, gate reduction (D29), regression and
// holdout cases (D24, A18), and the self-improvement loop (§4.8, D23). Every change to bake is applied only
// on a person's command (D10).

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BAKE_ROOT } from '../home.ts'
import type { Project } from '../project.ts'
import { ensureDir, listDirs, readJson, readJsonl, writeJsonAtomic, appendJsonl } from '../fsx.ts'
import { loadCorrections } from '../corrections.ts'
import { readCandidates } from '../candidates.ts'
import { metricTasks } from '../tasks.ts'
import { listItems, readAnswer, createItem, closedByPerson, closeDecidedItems } from '../inbox.ts'
import { headSha, run } from '../git.ts'
import { computeMetrics, regressed } from '../../metrics.ts'
import type { Metrics, RunRecord, StageLogRecord } from '../../metrics.ts'
import { LINT_TEXT, NEVER_AUTO, auditDue, auditRevert, gateHistory, gateProposals, gateStats, isFloorSpecGate, lintQuestion } from '../../gates.ts'
import type { GateRecord } from '../../gates.ts'
import type { Adapter, Correction, GateKind } from '../../types.ts'
import { PERSONAL_PATHS } from '../../retro.ts'
import { matchesAny } from '../../pushgate.ts'
import { sanitize } from '../../mask.ts'
import { CliError, flag, has, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import { forbiddenNames } from '../corescan.ts'
import { projectFor } from '../projectfor.ts'
import { usageError, type Command } from './types.ts'

// ---------- metrics ----------

export async function gatherMetrics(p: Project, since: number, until = Number.POSITIVE_INFINITY): Promise<Metrics> {
  const within = <T extends { at: number }>(xs: T[]) => xs.filter((x) => x.at < until)
  const latency: number[] = []
  for (const it of listItems(p.key)) {
    const ans = readAnswer(p.key, it.id)
    // D99: only a person's answer is a response time; items bake closed are left out.
    if (ans && closedByPerson(ans)) latency.push(Date.parse(ans.answered_at) - Date.parse(it.created_at))
  }
  return computeMetrics({
    since,
    runs: within(readJsonl<RunRecord>(p.dirs.runs)),
    corrections: loadCorrections(p.key).filter((c) => Date.parse(c.created_at) < until),
    candidates: readCandidates(p.key).filter((c) => Date.parse(c.at) < until),
    gates: within(readJsonl<GateRecord>(p.dirs.gates)),
    // Live tasks, then archived ones (merged), read by lib/node/tasks.ts (spec 2026-11-24-arch-restructure I4).
    tasks: await metricTasks(p.key, until),
    stageLog: within(readJsonl<StageLogRecord>(p.dirs.stageLog)),
    answerLatencyMs: latency.filter((x) => x >= 0),
  })
}

export async function metricsCmd(a: Args): Promise<number> {
  const p = projectFor(a)
  const days = Number(flag(a, 'days') ?? 30)
  const m = await gatherMetrics(p, Date.now() - days * 86_400_000)
  out(JSON.stringify(m, null, 2))
  return 0
}

// ---------- gates (D29) ----------

const FLOOR_KINDS = new Set<string>(['pr-merge', 'push-gate', 'project-proposal', ...NEVER_AUTO])

function adapterFileOf(p: Project): string {
  if (!p.selectedFile) throw new CliError(`${p.key} has no adapter file; run bake adapter infer first`)
  return p.selectedFile
}


export async function escapedRate(p: Project, since: number, until: number): Promise<number> {
  const m = await gatherMetrics(p, since, until)
  return m.escapedPerMergedTask
}

export async function gatesCmd(a: Args): Promise<number> {
  const sub = a._[0] ?? 'stats'
  const p = projectFor(a)
  const records = readJsonl<GateRecord>(p.dirs.gates)
  const auto = p.adapter.gates?.auto_approve ?? []
  if (sub === 'stats') {
    out(JSON.stringify({ auto_approve: auto, stats: gateStats(records) }, null, 2))
    return 0
  }
  if (sub === 'check') {
    const kind = a._[1] as GateKind
    // The floor is decided from the gate's own text, not only from a flag the model may forget (D29).
    // A spec gate without its question text is treated as a floor gate: never automatic by omission.
    const text = flag(a, 'text')
    const floor = kind === 'spec-review' && (has(a, 'boundary') || !text || isFloorSpecGate(text))
    let isAuto = !floor && !FLOOR_KINDS.has(kind) && auto.includes(kind)
    const lines: string[] = []
    // D133: every fifth check of an auto kind since it was enabled asks anyway, so agreement keeps being measured.
    if (isAuto) {
      const enabledAt = readJson<Record<string, number>>(path.join(p.dirs.root, 'gates-enabled.json'))?.[kind] ?? 0
      const before = readJsonl<{ at: number; kind: string }>(p.dirs.gateChecks).filter((c) => c.kind === kind && c.at >= enabledAt).length
      const audit = auditDue(before)
      ensureDir(p.dirs.root)
      appendJsonl(p.dirs.gateChecks, { at: Date.now(), kind, result: audit ? 'audit' : 'auto' })
      if (audit) {
        isAuto = false
        lines.push('audit: 1 in 5')
      }
    }
    // D130: the question itself, checked whether or not it is asked.
    if (text) for (const r of lintQuestion(text)) lines.push(`lint: ${r}: ${LINT_TEXT[r]}`)
    out([isAuto ? 'auto' : 'ask', ...lines].join('\n'))
    return isAuto ? 0 : 1
  }
  if (sub === 'history') {
    const kinds = flag(a, 'kind') ? [flag(a, 'kind')!] : ['spec-review', 'interview']
    const limit = Number(flag(a, 'limit') ?? 20)
    const lines = gateHistory(records, { kinds, limit: Number.isFinite(limit) && limit > 0 ? limit : 20 })
    out(lines.length ? lines.join('\n') : 'gates: no answers that differ from the recommendation')
    return 0
  }
  if (sub === 'propose') {
    const enabledAt = readJson<Record<string, number>>(path.join(p.dirs.root, 'gates-enabled.json')) ?? {}
    const firstEnabled = Math.min(...Object.values(enabledAt), Date.now())
    const escaped = { before: await escapedRate(p, 0, firstEnabled), after: await escapedRate(p, firstEnabled, Date.now()) }
    const proposals = gateProposals(gateStats(records), auto, escaped)
    // D133: an auto kind whose audit sample disagrees goes back to asking (once per kind).
    for (const r of auditRevert(records, Object.fromEntries(Object.entries(enabledAt).filter(([k]) => auto.includes(k as GateKind))))) {
      if (!proposals.some((x) => x.action === 'revert' && x.kind === r.kind)) proposals.push(r)
    }
    for (const pr of proposals) {
      createItem(p.key, { id: `gate-${pr.action}-${pr.kind}-${new Date().toISOString().slice(0, 10)}`, kind: 'gate-reduction', task_id: null, title: `${pr.action === 'auto-approve' ? 'auto-approve' : 'stop auto-approving'} the ${pr.kind} gate`, body: `${pr.evidence}\nApply with: bake gates ${pr.action === 'auto-approve' ? 'accept' : 'revert'} ${pr.kind}`, created_by: 'gates' })
    }
    out(proposals.length ? proposals.map((x) => `${x.action} ${x.kind}: ${x.evidence}`).join('\n') : 'gates: nothing to propose')
    return 0
  }
  if (sub === 'accept' || sub === 'revert') {
    const kind = a._[1] as GateKind
    if (!kind) throw new CliError(`bake gates ${sub} <kind>`)
    // A NEVER_AUTO kind may still be reverted, so a person who enabled it before D47 can turn it off.
    const revertable = sub === 'revert' && NEVER_AUTO.includes(kind)
    if (FLOOR_KINDS.has(kind) && !revertable) throw new CliError(`${kind} can never be automatic (D29)`)
    const file = adapterFileOf(p)
    const cur = JSON.parse(fs.readFileSync(file, 'utf8')) as Adapter
    const list = new Set(cur.gates?.auto_approve ?? [])
    if (sub === 'accept') list.add(kind)
    else list.delete(kind)
    cur.gates = { auto_approve: [...list] }
    // The adapter is the person's data (D43); gates-enabled.json keeps when each gate became automatic.
    writeJsonAtomic(file, cur)
    const enabled = readJson<Record<string, number>>(path.join(p.dirs.root, 'gates-enabled.json')) ?? {}
    if (sub === 'accept') enabled[kind] = Date.now()
    else delete enabled[kind]
    writeJsonAtomic(path.join(p.dirs.root, 'gates-enabled.json'), enabled)
    out(`${sub === 'accept' ? 'auto-approving' : 'asking again for'} ${kind} in ${file}`)
    closeDecidedItems(p.key, { cmd: 'gates', action: sub, kind }, 'accepted')
    return 0
  }
  throw usageError(gatesCommand)
}

// ---------- regression and holdout cases ----------

function caseFiles(c: Correction, prompt: string, pluginsRel: string | null): Record<string, string> {
  const fm = [
    '---',
    `description: ${JSON.stringify(`regression for bake correction ${c.id}`)}`,
    'max_turns: 8',
    'runs: 1',
    'allowed_tools: [Read, Glob, Grep, Skill]',
    ...(pluginsRel ? [`plugins: [${JSON.stringify(pluginsRel)}]`] : []),
    '---',
    '',
  ].join('\n')
  const grader = ['---', 'type: llm', '---', '', `PASS if the response follows this rule: ${c.corrected_to}`, `FAIL if the response does what was corrected: ${c.produced}`, ''].join('\n')
  return { 'prompt.md': fm + prompt.trim() + '\n', 'graders/rule.md': grader }
}

function defaultPrompt(c: Correction): string {
  return `${c.target}: do the task the way this project expects. The last time, this happened: ${c.produced}`
}

export function writeCase(dir: string, files: Record<string, string>): void {
  for (const [rel, text] of Object.entries(files)) {
    const f = path.join(dir, rel)
    ensureDir(path.dirname(f))
    fs.writeFileSync(f, text)
  }
}

export function caseCmd(a: Args): number {
  if (a._[0] !== 'new') throw usageError(caseCommand)
  const p = projectFor(a)
  const id = a._[1]
  const c = loadCorrections(p.key).find((x) => x.id === id)
  if (!c) throw new CliError(`no correction ${id}`)
  const prompt = sanitize(flag(a, 'prompt') ?? defaultPrompt(c)).text
  if (has(a, 'holdout')) {
    // D24: outside the bake repo, where the observer never reads.
    const dir = path.join(p.dirs.holdout, id)
    writeCase(dir, caseFiles(c, prompt, null))
    out(dir)
    return 0
  }
  // Regression cases live in the bake repo, so they name no project (A7); holdout cases may.
  const files = caseFiles(c, prompt, null)
  const named = forbiddenNames().find((n) => Object.values(files).some((t) => t.toLowerCase().includes(n.toLowerCase())))
  if (named) throw new CliError(`the case names "${named}"; reword --prompt and the correction text without project names, or use --holdout`)
  const dir = path.join(BAKE_ROOT, 'evals', id)
  writeCase(dir, files)
  out(dir)
  return 0
}

export interface EvalSummary {
  target: string
  score: number | null
  passed: number
  total: number
  cost: number
  partial: boolean
  file: string
}

function summarize(file: string, target: string): EvalSummary {
  const j = readJson<{ aggregates?: { overallScore?: number; casesPassed?: number; casesTotal?: number }; costUsd?: number; partial?: boolean }>(file)
  return { target, score: j?.aggregates?.overallScore ?? null, passed: j?.aggregates?.casesPassed ?? 0, total: j?.aggregates?.casesTotal ?? 0, cost: j?.costUsd ?? 0, partial: Boolean(j?.partial), file }
}

export function runEval(target: string, outFile: string, opts: { maxCost?: number; runs?: number; extra?: string[]; cwd?: string } = {}): EvalSummary {
  ensureDir(path.dirname(outFile))
  const args = ['plugin', 'eval', target, '--json', outFile, '--trust-plugin', '--no-publish', '--ablation', 'none', ...(opts.runs ? ['--runs', String(opts.runs)] : []), ...(opts.maxCost ? ['--max-cost-usd', String(opts.maxCost)] : []), ...(opts.extra ?? [])]
  run(process.env.BAKE_CLAUDE_BIN ?? 'claude', args, { cwd: opts.cwd ?? BAKE_ROOT, timeoutMs: 60 * 60_000 })
  return summarize(outFile, target)
}

function hasCases(dir: string): boolean {
  return listDirs(dir).some((d) => fs.existsSync(path.join(dir, d, 'prompt.md')) || fs.existsSync(path.join(dir, d, 'case.yaml')))
}

// Holdout cases (D24) never live in a plugin tree. For a run, the plugin under test is copied to a
// temporary directory and the cases go beside it under their own eval dir; plugin eval only loads plugins
// inside the directory it runs against. The copy is removed afterwards.
export function runHoldout(p: Project, pluginRoot: string, outDir: string, maxCost?: number): EvalSummary[] {
  const ids = listDirs(p.dirs.holdout).filter((id) => fs.existsSync(path.join(p.dirs.holdout, id, 'prompt.md')) || fs.existsSync(path.join(p.dirs.holdout, id, 'case.yaml')))
  if (!ids.length) return []
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-holdout-')))
  const plugin = path.join(tmp, 'plugin')
  try {
    fs.cpSync(pluginRoot, plugin, { recursive: true, filter: (src) => !/(^|\/)(node_modules|\.git)(\/|$)/.test(path.relative(pluginRoot, src)) })
    for (const id of ids) {
      const dest = path.join(plugin, 'holdout-evals', id)
      fs.cpSync(path.join(p.dirs.holdout, id), dest, { recursive: true })
      const pm = path.join(dest, 'prompt.md')
      if (fs.existsSync(pm)) fs.writeFileSync(pm, fs.readFileSync(pm, 'utf8').replace(/^plugins: .*\n/m, ''))
    }
    return [runEval(plugin, path.join(outDir, 'holdout.json'), { maxCost, cwd: tmp, extra: ['--eval-dir', 'holdout-evals'] })]
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

export function evalCmd(a: Args): number {
  const p = projectFor(a)
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const outDir = path.join(p.dirs.improve, 'evals', stamp)
  const maxCost = flag(a, 'max-cost') ? Number(flag(a, 'max-cost')) : undefined
  const results: EvalSummary[] = []
  if (hasCases(path.join(BAKE_ROOT, 'evals'))) results.push(runEval(BAKE_ROOT, path.join(outDir, 'regression.json'), { maxCost }))
  if (has(a, 'holdout')) results.push(...runHoldout(p, BAKE_ROOT, outDir, maxCost))
  out(results.length ? results.map((r) => `${path.basename(r.target)}: score ${r.score ?? 'n/a'} (${r.passed}/${r.total}) $${r.cost.toFixed(2)}${r.partial ? ' partial' : ''}`).join('\n') : 'eval: no cases')
  // A suite that loaded no case is a failure, not a pass.
  return results.every((r) => r.total > 0 && r.passed === r.total && !r.partial) ? 0 : 1
}

// ---------- self-improvement (§4.8) ----------

export interface Hypothesis {
  id: string
  signal: string
  target_path: string
  claim: string
}

export function hypotheses(m: Metrics, corrections: Correction[]): Hypothesis[] {
  const out: Hypothesis[] = []
  const byStage = m.stageCorrectionRate
  const agentFor: Record<string, string> = { spec: 'agents/bake-specifier.md', slice: 'agents/bake-tasker.md', implement: 'agents/bake-implementer.md', review: 'agents/bake-reviewer.md', verify: 'skills/bake/SKILL.md' }
  for (const [stage, rate] of Object.entries(byStage)) {
    if (rate !== null && rate >= 0.3 && agentFor[stage]) {
      const ids = corrections.filter((c) => c.stage === stage && c.status === 'open').map((c) => c.id)
      out.push({ id: `stage-${stage}`, signal: `correction rate at ${stage} is ${rate.toFixed(2)} (${ids.join(', ') || 'no open ids'})`, target_path: agentFor[stage], claim: `the ${stage} prompt misses what these corrections ask for` })
    }
  }
  if (m.gateRejectRate >= 0.4) out.push({ id: 'gate-rejects', signal: `gate reject rate ${m.gateRejectRate.toFixed(2)}`, target_path: 'agents/bake-specifier.md', claim: 'the specifier misses limits the person keeps adding at the spec gate' })
  if (m.firstVerifyPassRate !== null && m.firstVerifyPassRate < 0.5) out.push({ id: 'first-verify', signal: `first verify pass rate ${m.firstVerifyPassRate.toFixed(2)}`, target_path: 'agents/bake-implementer.md', claim: 'the implementer hands over before running the focused checks' })
  if (m.uncertainRate >= 0.2) out.push({ id: 'stage-unknown', signal: `stage '?' rate ${m.uncertainRate.toFixed(2)}`, target_path: 'skills/bake/SKILL.md', claim: 'the /bake skill skips stage announcements' })
  return out
}

function improveDir(p: Project, id?: string): string {
  return id ? path.join(p.dirs.improve, id) : p.dirs.improve
}

interface Candidate {
  id: string
  hypothesis: Hypothesis
  target_path: string
  new_content: string
  rationale: string
  created_at: string
  status: 'proposed' | 'evaluated' | 'accepted' | 'rejected' | 'rolled-back'
  evaluation?: Record<string, unknown>
  commit?: string
  metrics_before?: Metrics
}

function readCandidate(p: Project, id: string): Candidate {
  const c = readJson<Candidate>(path.join(improveDir(p, id), 'candidate.json'))
  if (!c) throw new CliError(`no candidate ${id}`)
  return c
}

function saveCandidate(p: Project, c: Candidate): void {
  writeJsonAtomic(path.join(improveDir(p, c.id), 'candidate.json'), c)
}

export function checkCandidatePath(target: string, content: string): string | null {
  if (!matchesAny(target, PERSONAL_PATHS)) return `${target} is not a personal-layer file`
  const hit = forbiddenNames().find((n) => content.toLowerCase().includes(n.toLowerCase()))
  if (hit) return `the change names "${hit}" (A7)`
  return null
}

function improverPrompt(h: Hypothesis, current: string): string {
  const agent = fs.readFileSync(path.join(BAKE_ROOT, 'agents', 'improver.md'), 'utf8').replace(/^---[\s\S]*?---\n/, '')
  return `${agent}\n\n## Hypothesis\n${h.claim}\nSignal: ${h.signal}\n\n## File: ${h.target_path}\n<file>\n${current}\n</file>\n\nReply with one JSON object only: {"new_content": "<the whole new file>", "rationale": "<one paragraph citing the signal>"}`
}

export async function improve(a: Args): Promise<number> {
  const sub = a._[0] ?? 'signals'
  const p = projectFor(a)
  if (sub === 'signals') {
    const m = await gatherMetrics(p, Date.now() - Number(flag(a, 'days') ?? 30) * 86_400_000)
    out(JSON.stringify({ metrics: m, hypotheses: hypotheses(m, loadCorrections(p.key)) }, null, 2))
    return 0
  }
  if (sub === 'propose') {
    const m = await gatherMetrics(p, Date.now() - Number(flag(a, 'days') ?? 30) * 86_400_000)
    const hs = hypotheses(m, loadCorrections(p.key))
    const h = hs.find((x) => x.id === (flag(a, 'hypothesis') ?? hs[0]?.id))
    if (!h) throw new CliError('no hypothesis from the current signals')
    const current = fs.readFileSync(path.join(BAKE_ROOT, h.target_path), 'utf8')
    let reply: string
    const given = flag(a, 'from-file')
    if (given) reply = fs.readFileSync(given, 'utf8')
    else {
      const r = run(process.env.BAKE_CLAUDE_BIN ?? 'claude', ['-p', improverPrompt(h, current), '--max-turns', '1', '--output-format', 'text', '--permission-mode', 'default', '--disallowedTools', 'Read,Grep,Glob,Bash,Edit,Write,MultiEdit,NotebookEdit,WebFetch,WebSearch,Agent,Skill'], { cwd: os.tmpdir(), timeoutMs: 10 * 60_000 })
      if (r.code !== 0) throw new CliError(`improver failed: ${r.stderr.slice(0, 300)}`)
      reply = r.stdout
    }
    const m2 = /\{[\s\S]*\}/.exec(reply)
    if (!m2) throw new CliError('improver reply had no JSON object')
    const parsed = JSON.parse(m2[0]) as { new_content: string; rationale: string }
    const bad = checkCandidatePath(h.target_path, parsed.new_content)
    if (bad) throw new CliError(`candidate rejected: ${bad}`)
    const id = `${new Date().toISOString().slice(0, 10)}-${h.id}-${Math.random().toString(36).slice(2, 6)}`
    saveCandidate(p, { id, hypothesis: h, target_path: h.target_path, new_content: parsed.new_content, rationale: sanitize(parsed.rationale).text, created_at: new Date().toISOString(), status: 'proposed' })
    out(`candidate ${id} for ${h.target_path}`)
    return 0
  }
  if (sub === 'evaluate') {
    const c = readCandidate(p, a._[1] ?? '')
    const maxCost = Number(flag(a, 'max-cost') ?? 5)
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-candidate-'))
    const wt = path.join(tmp, 'bake')
    const add = run('git', ['worktree', 'add', '--detach', wt, 'HEAD'], { cwd: BAKE_ROOT })
    if (add.code !== 0) throw new CliError(`worktree add failed: ${add.stderr}`)
    try {
      fs.writeFileSync(path.join(wt, c.target_path), c.new_content)
      const outDir = path.join(improveDir(p, c.id), 'eval')
      const half = maxCost / 4
      const reg = hasCases(path.join(BAKE_ROOT, 'evals'))
      const candidate = reg ? runEval(wt, path.join(outDir, 'candidate-regression.json'), { maxCost: half }) : null
      const baseline = reg ? runEval(BAKE_ROOT, path.join(outDir, 'baseline-regression.json'), { maxCost: half }) : null
      const candHold = runHoldout(p, wt, path.join(outDir, 'candidate'), half)
      const baseHold = runHoldout(p, BAKE_ROOT, path.join(outDir, 'baseline'), half)
      const mean = (xs: EvalSummary[]) => (xs.length ? xs.reduce((s, x) => s + (x.score ?? 0), 0) / xs.length : null)
      const cost = [candidate, baseline, ...candHold, ...baseHold].reduce((s, x) => s + (x?.cost ?? 0), 0)
      const partial = [candidate, baseline, ...candHold, ...baseHold].some((x) => x?.partial)
      const evaluation = {
        regression: { candidate: candidate?.score ?? null, baseline: baseline?.score ?? null, candidate_passed: candidate ? `${candidate.passed}/${candidate.total}` : 'no cases' },
        holdout: { candidate: mean(candHold), baseline: mean(baseHold), cases: candHold.length },
        cost_usd: cost,
        stopped_at_cost_cap: partial,
      }
      const better =
        !partial &&
        (candidate === null || (candidate.total > 0 && candidate.passed === candidate.total && (candidate.score ?? 0) >= (baseline?.score ?? 0))) &&
        candHold.every((h) => h.total > 0) &&
        (evaluation.holdout.candidate === null || (evaluation.holdout.candidate ?? 0) >= (evaluation.holdout.baseline ?? 0))
      saveCandidate(p, { ...c, status: 'evaluated', evaluation: { ...evaluation, recommend: better } })
      if (partial) {
        createItem(p.key, { kind: 'improvement', task_id: null, title: `evaluation of ${c.id} stopped at the cost cap`, body: `Spent $${cost.toFixed(2)} of $${maxCost}. Raise --max-cost or reject.`, details: { candidate: c.id }, created_by: 'improve' })
      } else {
        createItem(p.key, { kind: 'improvement', task_id: null, title: `${better ? 'improvement ready' : 'no improvement'}: ${c.hypothesis.claim}`, body: `${c.target_path}\n${JSON.stringify(evaluation)}\n${c.rationale}\nAccept with: bake improve accept ${c.id}\nReject with: bake improve reject ${c.id}`, details: { candidate: c.id }, created_by: 'improve' })
      }
      out(JSON.stringify({ id: c.id, ...evaluation, recommend: better }, null, 2))
      return 0
    } finally {
      run('git', ['worktree', 'remove', '--force', wt], { cwd: BAKE_ROOT })
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  }
  if (sub === 'accept') {
    const c = readCandidate(p, a._[1] ?? '')
    if (c.status !== 'evaluated' && !has(a, 'force')) throw new CliError('evaluate the candidate first (or pass --force)')
    const bad = checkCandidatePath(c.target_path, c.new_content)
    if (bad) throw new CliError(bad)
    const file = path.join(BAKE_ROOT, c.target_path)
    fs.writeFileSync(file, c.new_content)
    const before = await gatherMetrics(p, Date.now() - 30 * 86_400_000)
    run('git', ['add', c.target_path], { cwd: BAKE_ROOT })
    run('git', ['commit', '-q', '-m', `improve: ${c.hypothesis.claim}`, '-m', `Signal: ${c.hypothesis.signal}\nCandidate: ${c.id}\n${c.rationale}`, '--', c.target_path], { cwd: BAKE_ROOT })
    const sha = headSha(BAKE_ROOT) ?? ''
    saveCandidate(p, { ...c, status: 'accepted', commit: sha, metrics_before: before })
    appendJsonl(path.join(improveDir(p), 'releases.jsonl'), { at: Date.now(), id: c.id, commit: sha })
    out(`accepted ${c.id} as ${sha.slice(0, 12)}`)
    closeDecidedItems(p.key, { cmd: 'improve', action: 'accept', id: c.id }, 'accepted')
    return 0
  }
  if (sub === 'reject') {
    const c = readCandidate(p, a._[1] ?? '')
    saveCandidate(p, { ...c, status: 'rejected' })
    out(`rejected ${c.id}`)
    closeDecidedItems(p.key, { cmd: 'improve', action: 'reject', id: c.id }, 'rejected')
    return 0
  }
  if (sub === 'watch') {
    // Live metrics after release: worse -> a rollback proposal (§4.8).
    const releases = readJsonl<{ at: number; id: string; commit: string }>(path.join(improveDir(p), 'releases.jsonl'))
    const lines: string[] = []
    for (const r of releases) {
      const c = readJson<Candidate>(path.join(improveDir(p, r.id), 'candidate.json'))
      if (!c || c.status !== 'accepted' || !c.metrics_before) continue
      const after = await gatherMetrics(p, r.at)
      const worse = regressed(c.metrics_before, after)
      if (worse.length) {
        createItem(p.key, { id: `rollback-${r.id}`, kind: 'rollback', task_id: null, title: `roll back ${r.id}: ${worse.join(', ')}`, body: `Revert with: bake improve rollback ${r.id} (git revert ${r.commit.slice(0, 12)})`, created_by: 'improve' })
        lines.push(`${r.id}: worse (${worse.join(', ')})`)
      } else lines.push(`${r.id}: ok`)
    }
    out(lines.join('\n') || 'watch: no releases')
    return 0
  }
  if (sub === 'rollback') {
    const c = readCandidate(p, a._[1] ?? '')
    if (!c.commit) throw new CliError('candidate was never accepted')
    const r = run('git', ['revert', '--no-edit', c.commit], { cwd: BAKE_ROOT })
    if (r.code !== 0) throw new CliError(`git revert failed: ${r.stderr}`)
    saveCandidate(p, { ...c, status: 'rolled-back' })
    out(`rolled back ${c.id}`)
    closeDecidedItems(p.key, { cmd: 'improve', action: 'rollback', id: c.id }, 'accepted')
    return 0
  }
  if (sub === 'list') {
    const rows = listDirs(improveDir(p)).flatMap((id) => {
      const c = readJson<Candidate>(path.join(improveDir(p, id), 'candidate.json'))
      return c ? [`${c.id}  ${c.status}  ${c.target_path}  ${c.hypothesis.claim}`] : []
    })
    out(rows.join('\n') || 'no candidates')
    return 0
  }
  throw usageError(improveCommand)
}

// ---------- commands ----------

// `booleans` are the flags each command takes without a value. Parsing takes the union of all commands'
// booleans (spec 2026-11-24-arch-restructure D13), less the flags a command's usage shows with a value (D17,
// O7). `boundary` is one for gates check, and `baseline` is gone: nothing reads it.
export const metricsCommand: Command = {
  name: 'metrics',
  usage: 'bake metrics [--days n]       signals for self-improvement',
  booleans: [],
  run: metricsCmd,
}

export const gatesCommand: Command = {
  name: 'gates',
  usage: 'bake gates stats | check <kind> [--boundary] [--text t] | history [--kind k] [--limit n] | propose | accept <kind> | revert <kind>   gate reduction and gate quality (D29, D129–D133)',
  booleans: ['boundary'],
  run: gatesCmd,
}

export const evalCommand: Command = {
  name: 'eval',
  usage: 'bake eval [--holdout] [--spend]   regression and holdout cases',
  booleans: ['holdout', 'spend'],
  run: evalCmd,
  spends: { what: 'claude plugin eval runs the regression cases (and the holdout cases with --holdout); --max-cost caps it', ask: true },
}

export const caseCommand: Command = {
  name: 'case',
  usage: 'bake case new <correction-id> [--prompt text] [--holdout]   regression case for a promoted change',
  booleans: ['holdout'],
  run: caseCmd,
}

export const improveCommand: Command = {
  name: 'improve',
  usage: [
    'bake improve signals | propose [--hypothesis id] [--spend] | evaluate <id> [--max-cost usd] [--spend] | list',
    'bake improve accept <id> | reject <id> | watch | rollback <id>',
  ].join('\n'),
  booleans: ['force', 'spend'],
  run: improve,
  // propose without --from-file asks the improver through claude -p; evaluate runs claude plugin eval twice.
  spends: {
    what: 'propose runs the improver once with claude -p, evaluate runs claude plugin eval on the baseline and the candidate',
    when: (a) => (a._[0] === 'propose' && a.flags['from-file'] === undefined) || a._[0] === 'evaluate',
    ask: true,
  },
}

export const commands: Command[] = [metricsCommand, gatesCommand, evalCommand, caseCommand, improveCommand]
