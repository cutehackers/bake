// D111: after an interactive approval gate, run the bake command its answer stands for, so the model does not
// have to. The command stays the writer of what it records (D20, D44). Never throws.

import path from 'node:path'
import { gateApprovals } from '../approval.ts'
import { foldRecord } from '../taskrecord.ts'
import { BAKE_ROOT } from './home.ts'
import { run } from './git.ts'
import type { Project } from './project.ts'
import { readState } from './stagefile.ts'
import { readRecord } from './tasks.ts'
import type { BakeEvent } from '../types.ts'

// The lines to hand the model, or '' when the answer records nothing.
export async function recordApprovals(p: Project, sessionId: string, ev: BakeEvent, cwd: string): Promise<string> {
  if (ev.kind !== 'tool' || ev.tool !== 'AskUserQuestion' || ev.phase !== 'post' || ev.agentId || process.env.BAKE_TASK_ID) return ''
  try {
    const taskId = (await readState(p, sessionId)).task_id ?? null
    const events = taskId ? await readRecord(p.key, taskId) : null
    const specId = taskId && events ? foldRecord(taskId, events).specId : null
    const done: string[] = []
    for (const args of gateApprovals(ev.input as Parameters<typeof gateApprovals>[0], { specId })) {
      const r = run('node', [path.join(BAKE_ROOT, 'bin', 'bake.ts'), ...args], { cwd, timeoutMs: 60_000 })
      const first = (r.stdout.trim() || r.stderr.trim()).split('\n')[0] ?? ''
      done.push(r.code === 0 ? `bake recorded the answer: bake ${args.join(' ')} → ${first}` : `bake could not record the answer (bake ${args.join(' ')}: ${first}); run it yourself`)
    }
    return done.join('\n')
  } catch {
    return ''
  }
}
