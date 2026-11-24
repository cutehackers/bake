// `bake notifier next|click`: what bake's notifier applet calls (D113).

import { run } from '../git.ts'
import { lastTarget, notifierNext } from '../notifier.ts'
import { err, out } from '../cli.ts'
import type { Args } from '../cli.ts'
import { openTask } from './inbox.ts'
import { usageError, type Command } from './types.ts'

// D113: what bake's notifier applet calls. `next` hands over one queued notification; `click` goes to the last one.
export async function notifierCmd(a: Args): Promise<number> {
  const sub = a._[0]
  if (sub === 'next') {
    out(notifierNext())
    return 0
  }
  if (sub === 'click') {
    const t = lastTarget()
    if (t?.task_id) {
      try {
        return await openTask({ _: [t.task_id], flags: { terminal: true, project: t.project }, multi: {} })
      } catch (e) {
        err(`notifier: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    const r = run(process.env.BAKE_OPEN || 'open', ['-a', 'Claude'], { timeoutMs: 15_000 })
    return r.code === 0 ? 0 : 1
  }
  throw usageError(notifierCommand)
}

export const notifierCommand: Command = { name: 'notifier', usage: '  bake notifier next|click      used by the notifier applet', booleans: [], run: notifierCmd }

export const commands: Command[] = [notifierCommand]
