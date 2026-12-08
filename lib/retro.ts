// Retro rules: which corrections the observer may propose on (D9, A8), and checks on each
// proposal before it is shown for approval (D3, D10, D33, A7). Pure.

import type { Correction } from './types.ts'
import { matchesAny } from './pushgate.ts'

export interface Proposal {
  id: string
  correction_ids: string[]
  // "personal": a project-agnostic file in the bake repo. "project": a file inside the project (draft PR).
  layer: 'personal' | 'project'
  // Ladder rung (§4.3): lint/hook/CI first, then repo rules, then ADR, then prompt.
  rung: 'check' | 'rule' | 'decision' | 'prompt'
  target_path: string
  summary: string
  change: string
  // Rules this proposal deletes because nothing uses them.
  deletes?: string[]
}

export interface Rejection {
  id: string
  reason: string
}

export const RUNG_ORDER: Proposal['rung'][] = ['check', 'rule', 'decision', 'prompt']

// Where a personal-layer proposal may write inside the bake repo.
export const PERSONAL_PATHS = ['skills/**', 'agents/**', 'hooks/**', 'lib/**', 'mod/**', 'evals/**']

export interface RetroContext {
  corrections: Correction[]
  nominated: Set<string>
  projectProposalPaths: string[]
  // Names that must not appear in personal-layer changes (A7): project names, team skills, project paths.
  forbiddenNames: string[]
  // D134: the prompt layer is over its budget, so a prompt or rule proposal must delete something.
  promptOver?: boolean
}

// D134: the personal prompt files (skills/*/SKILL.md, agents/*.md) are loaded on every run.
export const PROMPT_BUDGET_BYTES = 65_536

export interface PromptLayer {
  total: number
  budget: number
  over: boolean
  files: { path: string; bytes: number }[]
}

export function promptLayer(files: { path: string; bytes: number }[], budget = PROMPT_BUDGET_BYTES): PromptLayer {
  const total = files.reduce((a, f) => a + f.bytes, 0)
  return { total, budget, over: total > budget, files }
}

// D9: a proposal is allowed when it cites 2+ corrections, any blocker, or a correction the person nominated.
export function d9Allows(ids: string[], ctx: RetroContext): boolean {
  const cited = ctx.corrections.filter((c) => ids.includes(c.id))
  if (cited.some((c) => ctx.nominated.has(c.id))) return true
  if (cited.some((c) => c.severity === 'blocker')) return true
  return cited.length >= 2
}

export function eligibleCorrections(ctx: RetroContext): Correction[] {
  return ctx.corrections.filter((c) => c.status === 'open')
}

export function validateProposals(proposals: Proposal[], ctx: RetroContext): { accepted: Proposal[]; rejected: Rejection[] } {
  const accepted: Proposal[] = []
  const rejected: Rejection[] = []
  const open = new Set(eligibleCorrections(ctx).map((c) => c.id))
  for (const p of proposals) {
    const reason = rejectReason(p, ctx, open)
    if (reason) rejected.push({ id: p.id, reason })
    else accepted.push(p)
  }
  accepted.sort((a, b) => RUNG_ORDER.indexOf(a.rung) - RUNG_ORDER.indexOf(b.rung))
  return { accepted, rejected }
}

function rejectReason(p: Proposal, ctx: RetroContext, open: Set<string>): string | null {
  if (!Array.isArray(p.correction_ids) || p.correction_ids.length === 0) return 'cites no correction id'
  const unknown = p.correction_ids.filter((id) => !open.has(id))
  if (unknown.length) return `cites corrections that are not open: ${unknown.join(', ')}`
  if (!d9Allows(p.correction_ids, ctx)) return 'one non-blocker correction that was not nominated (D9)'
  if (!RUNG_ORDER.includes(p.rung)) return `unknown rung "${p.rung}"`
  if (p.layer === 'project') {
    if (!ctx.projectProposalPaths.length) return 'adapter has no project_layer.proposal_paths'
    if (!matchesAny(p.target_path, ctx.projectProposalPaths)) return `target ${p.target_path} is outside project_layer.proposal_paths`
    return null
  }
  if (p.layer === 'personal') {
    if (!matchesAny(p.target_path, PERSONAL_PATHS)) return `target ${p.target_path} is not a bake personal-layer path`
    const text = `${p.target_path}\n${p.change}`
    const hit = ctx.forbiddenNames.find((n) => n && text.toLowerCase().includes(n.toLowerCase()))
    if (hit) return `personal-layer change names "${hit}"; project rules go to the project (D3, A7)`
    if (ctx.promptOver && (p.rung === 'prompt' || p.rung === 'rule') && !(p.deletes ?? []).length) {
      return 'prompt layer is over its budget (D134): name the rules this removes in deletes, or make it a check'
    }
    return null
  }
  return `unknown layer "${p.layer as string}"`
}
