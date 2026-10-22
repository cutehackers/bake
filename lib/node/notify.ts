// macOS notification (D27). Fire-and-forget; never throws. BAKE_NO_NOTIFY=1 turns it off (tests).

import { spawn } from 'node:child_process'
import { appendJsonl } from './fsx.ts'
import { bakeHome } from './home.ts'
import path from 'node:path'

export function notify(title: string, message: string): void {
  try {
    appendJsonl(path.join(bakeHome(), 'notifications.jsonl'), { at: Date.now(), title, message })
  } catch {
    // ignore
  }
  if (process.env.BAKE_NO_NOTIFY === '1' || process.platform !== 'darwin') return
  try {
    const script = `display notification ${JSON.stringify(message.slice(0, 200))} with title ${JSON.stringify(title.slice(0, 80))}`
    const child = spawn('osascript', ['-e', script], { stdio: 'ignore', detached: true })
    child.on('error', () => {})
    child.unref()
  } catch {
    // ignore
  }
}
