// macOS notification (D27). Fire-and-forget; never throws. BAKE_NO_NOTIFY=1 turns it off (tests).

import { spawn } from 'node:child_process'
import { appendJsonl } from './fsx.ts'
import { bakeHome } from './home.ts'
import path from 'node:path'
import { postThroughApp } from './notifier.ts'
import type { NotifyTarget } from './notifier.ts'

// D113: through bake's notifier applet when setup made it, so a click reaches `target`; else osascript.
export function notify(title: string, message: string, target: NotifyTarget | null = null): void {
  try {
    appendJsonl(path.join(bakeHome(), 'notifications.jsonl'), { at: Date.now(), title, message })
  } catch {
    // ignore
  }
  if (process.env.BAKE_NO_NOTIFY === '1' || process.platform !== 'darwin') return
  try {
    if (postThroughApp(title, message, target)) return
  } catch {
    // fall back to osascript
  }
  try {
    const script = `display notification ${JSON.stringify(message.slice(0, 200))} with title ${JSON.stringify(title.slice(0, 80))}`
    const child = spawn('osascript', ['-e', script], { stdio: 'ignore', detached: true })
    child.on('error', () => {})
    child.unref()
  } catch {
    // ignore
  }
}
