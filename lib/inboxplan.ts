// How each inbox item is answered (D108): its questions, the actions it offers, which one bake recommends and
// why. One rule for the factory floor (D109) and /bake-retro (`bake inbox plan`). Pure: no node built-ins.

import { isStatusKind } from './inboxclose.ts'

export interface PlanItem {
  id: string
  project: string
  kind: string
  title: string
  body: string
  task_id: string | null
  questions?: { question: string; options: string[] }[]
  details?: Record<string, unknown>
}

export interface PlanQuestion {
  question: string
  options: string[]
  recommended: string
}

export interface PlanAction {
  label: string
  // `bake` arguments to run; null does nothing (the item stays open).
  args: string[] | null
  // An address to open instead of running anything.
  link?: string
  recommended: boolean
  // Only meaningful on the Mac the session runs on (a Terminal window); not offered on a remote screen (D110).
  mac?: boolean
}

export interface ItemPlan {
  questions: PlanQuestion[]
  actions: PlanAction[]
  reason: string | null
}

const lines = (body: string) => body.split('\n').map((l) => l.trim()).filter(Boolean)
const firstUrl = (text: string) => /https?:\/\/\S+/.exec(text)?.[0] ?? null

function answer(it: PlanItem, text: string): string[] {
  return ['answer', it.id, '--project', it.project, '--text', text]
}

// The `bake answer` arguments for the options chosen per question.
export function answerArgs(it: Pick<PlanItem, 'id' | 'project'>, chosen: Record<string, string>): string[] {
  return ['answer', it.id, '--project', it.project, ...Object.entries(chosen).flatMap(([q, a]) => ['--choice', `${q}=${a}`])]
}

function candidateOf(it: PlanItem): string | null {
  if (typeof it.details?.candidate === 'string') return it.details.candidate
  const m = /bake improve (?:accept|reject|rollback) (\S+)/.exec(it.body) ?? /^evaluation of (\S+) stopped/.exec(it.title)
  return m ? m[1] : null
}

export function itemPlan(it: PlanItem): ItemPlan {
  const questions: PlanQuestion[] = (it.questions ?? []).map((q) => ({
    question: q.question,
    options: q.options,
    recommended: q.options.find((o) => /\(Recommended\)/i.test(o)) ?? q.options[0] ?? '',
  }))
  const open = (task: string): PlanAction => ({ label: 'Open in Terminal', args: ['open', task, '--terminal', '--project', it.project], recommended: true, mac: true })
  const body = lines(it.body)
  switch (it.kind) {
    case 'gate':
    case 'idle-task':
      return { questions, actions: [], reason: it.kind === 'idle-task' ? 'No change for three days.' : questions.some((q) => /\(Recommended\)/i.test(q.recommended)) ? 'The run marked this option recommended.' : null }
    case 'improvement': {
      const c = candidateOf(it)
      if (!c) return { questions, actions: [{ label: 'Done', args: answer(it, 'done'), recommended: true }], reason: null }
      const accept = /^improvement ready/.test(it.title)
      const evaluation = body.find((l) => l.startsWith('{')) ?? body.find((l) => /^Spent /.test(l)) ?? null
      return {
        questions,
        actions: [
          { label: 'Accept', args: ['improve', 'accept', c, '--project', it.project], recommended: accept },
          { label: 'Reject', args: ['improve', 'reject', c, '--project', it.project], recommended: !accept },
        ],
        reason: evaluation,
      }
    }
    case 'rollback': {
      const c = /bake improve rollback (\S+)/.exec(it.body)?.[1] ?? it.id.replace(/^rollback-/, '')
      return {
        questions,
        actions: [
          { label: 'Roll back', args: ['improve', 'rollback', c, '--project', it.project], recommended: true },
          { label: 'Keep', args: answer(it, 'keep'), recommended: false },
        ],
        reason: /: (.+)$/.exec(it.title)?.[1] ?? null,
      }
    }
    case 'gate-reduction': {
      const m = /bake gates (accept|revert) (\S+)/.exec(it.body)
      const actions: PlanAction[] = m ? [{ label: m[1] === 'accept' ? 'Accept' : 'Revert', args: ['gates', m[1], m[2], '--project', it.project], recommended: true }] : []
      actions.push({ label: 'Not now', args: null, recommended: false })
      return { questions, actions, reason: body.find((l) => !/^Apply with:/.test(l)) ?? null }
    }
    case 'promotion':
    case 'project-proposal':
    case 'mixed-flow': {
      const url = firstUrl(it.body)
      const actions: PlanAction[] = url ? [{ label: 'Open', args: null, link: url, recommended: false }] : []
      actions.push({ label: 'Done', args: answer(it, 'done'), recommended: true })
      return { questions, actions, reason: it.kind === 'mixed-flow' ? (body[0] ?? null) : null }
    }
    case 'pr-ready': {
      const url = typeof it.details?.url === 'string' ? it.details.url : firstUrl(it.body)
      const actions: PlanAction[] = url ? [{ label: 'Open PR', args: null, link: url, recommended: true }] : []
      actions.push({ label: 'Done', args: answer(it, 'done'), recommended: !url })
      return { questions, actions, reason: url ? 'Merge it on GitHub; bake closes this item when the PR merges.' : null }
    }
    case 'interactive':
    case 'over-time':
      if (it.task_id) return { questions, actions: [open(it.task_id)], reason: body[0] ?? null }
      return { questions, actions: [{ label: 'Dismiss', args: answer(it, 'dismissed'), recommended: true }], reason: body[0] ?? null }
    default: {
      const actions: PlanAction[] = []
      if (it.task_id && isStatusKind(it.kind)) actions.push(open(it.task_id))
      actions.push({ label: 'Dismiss', args: answer(it, 'dismissed'), recommended: actions.length === 0 })
      return { questions, actions, reason: body[0] ?? null }
    }
  }
}
