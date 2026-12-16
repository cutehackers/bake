// bake workflow pane (D16, D18, D21, D27).
//
// Own-session view: no timer. On this session's events (session.start, prompt.submit, tool.call,
// turn.complete) it runs lib/stage.ts and redraws only when what it draws changed (D16, D18).
// A session bound to a task (D45) draws that task's record instead: it reads this session's
// state/<session-id>.json once at start for task_id, follows `bake task` results after that (and, for a
// project skill run, reads that file again until the task the hook made is named there, D57), and on its own
// events compares the record's mtime and reads it only when it changed. It never lists tasks/.
// Factory floor view: while it is open, every 10 s it compares the mtimes of queue/, tasks/, inbox/,
// state/, answers/ and each task's folder and events.jsonl across projects and redraws only when one
// changed (D27). Each round reads only the files whose mtime moved (spec 2026-11-24-arch-restructure D2).
// Desktop and VS Code draw an Svg; the terminal draws Box/Text lines (F1).
//
// spec 2026-11-24-arch-restructure D11, I6: this file only turns Claude Code events into Msgs. mod/state.ts reduce
// decides, mod/effects.ts runs what it asks for (and owns the floor timer and the caches), mod/view.ts draws. The one
// Runtime value is made per register() call; nothing here lives at module level.

import { postInput } from '../lib/stage.ts'
import type { BakeEvent } from '../lib/types.ts'
import { PANE } from './state.ts'
import { command, createRuntime, elements, send } from './effects.ts'
import { renderEntry, view } from './view.ts'
import type { Frame } from './view.ts'

function toolInput(e: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(e)) {
    if (k === 'tool' || k === 'tool_use_id' || k === 'agentId') continue
    out[k] = v
  }
  return out
}

function firstLine(err: unknown): string {
  return String(err instanceof Error ? err.message : err).split('\n')[0]
}

// A pane failure never blocks the prompt, the tool call or the close: pass the event on, or keep the result
// next already gave (mods events: "Handle a hook that fails").
const passOn = async (_$: any, e: any, next: any) => next(e)

export function register(on: any): void {
  const rt = createRuntime()

  on('session.start', async ($: any, e: any, next: any) => {
    await $.command.register({ name: 'bake-pane', description: 'Show the bake workflow pane for this session', immediate: true })
    await $.command.register({ name: 'bake-floor', description: 'Show every bake task and the inbox (factory floor)', immediate: true })
    await send($, rt, { kind: 'start', now: Date.now() })
    return next(e)
  })

  // D54: each command answers one line, so the transcript says what happened (opened, waiting, failed).
  on('command.run', { command: 'bake-pane' }, async ($: any) => {
    try {
      return await command($, rt, 'pane')
    } catch (err) {
      return { text: `bake pane could not open: ${firstLine(err)}` }
    }
  })

  on('command.run', { command: 'bake-floor' }, async ($: any) => {
    try {
      return await command($, rt, 'floor')
    } catch (err) {
      return { text: `bake floor could not open: ${firstLine(err)}` }
    }
  })

  on('prompt.submit', async ($: any, e: any, next: any) => {
    const ev: BakeEvent | null = e.origin?.kind === 'composer' && typeof e.text === 'string' ? { kind: 'prompt', text: e.text } : null
    await send($, rt, { kind: 'event', ev, now: Date.now() }, { queued: 'go-on' })
    return next(e)
  }).catch(passOn)

  on('tool.call', async ($: any, e: any, next: any) => {
    if (e.agentId) return next(e)
    const input = toolInput(e)
    await send($, rt, { kind: 'event', ev: { kind: 'tool', phase: 'pre', tool: String(e.tool), input }, now: Date.now() }, { queued: 'go-on' })
    if (e.tool !== 'AskUserQuestion' && e.tool !== 'Bash') return next(e)
    // Spike S2: next(e) returns when the person has answered. For Bash the result can show that a pull
    // request opened (stage.ts postInput).
    const result = await next(e)
    await send($, rt, { kind: 'event', ev: { kind: 'tool', phase: 'post', tool: String(e.tool), input: e.tool === 'Bash' ? postInput(input, result) : input }, now: Date.now() }, { queued: 'go-on' })
    return result
  }).catch(passOn)

  // On the floor a turn reads a floor round; otherwise a turn of this session (not a subagent's) is an own event.
  on('turn.complete', async ($: any, e: any, next: any) => {
    await send($, rt, { kind: 'turn', agentId: e.agentId, now: Date.now() }, { queued: 'go-on' })
    return next(e)
  })

  // Closing the pane goes back to the session view (the floor timer stops) and forgets the pick.
  on('ui.close', async ($: any, e: any, next: any) => {
    await send($, rt, { kind: 'ui-close', id: e.id })
    return next(e)
  }).catch(passOn)

  on('ui.render', { component: 'Pane' }, async ($: any, e: any, next: any) => {
    if (e.requestId !== PANE) return next(e)
    const el = elements($, e)
    const frame: Frame = { surface: String(e.surface), bodyColumns: e.props?.bodyColumns as number | undefined, now: Date.now() }
    const entry = renderEntry(rt.state, el, frame)
    if (entry) await send($, rt, { kind: 'log', entry, now: Date.now() })
    return view(rt.state, el, (m) => send($, rt, m), frame)
  })
}
