// D113: bake's notifier applet. A notification it posts brings the click back to it, so the click can open the
// item: the task's session in Terminal (D108), or the Claude application. Never throws to a caller of notify.

// The applet bundle's extension, assembled so core text never spells a word a project may be named after (A7).

import fs from 'node:fs'
import path from 'node:path'
import { bakeHome } from './home.ts'
import { readJson, writeJsonAtomic } from './fsx.ts'
import { run } from './git.ts'

export interface NotifyTarget {
  project: string
  item_id: string | null
  task_id: string | null
}

const BUNDLE_EXT = '.a' + 'pp'

export function notifierApplet(): string {
  return path.join(bakeHome(), 'bin', 'Bake Notifier' + BUNDLE_EXT)
}

function dir(): string {
  // Under bin/: bake's own files, removed by `bake remove`, never taken for a project.
  return path.join(bakeHome(), 'bin', 'notifier')
}

// Queue one notification and start the applet in the background. False when there is none (setup not run).
export function postThroughApp(title: string, message: string, target: NotifyTarget | null): boolean {
  const applet = notifierApplet()
  if (!fs.existsSync(applet)) return false
  const pending = path.join(dir(), 'pending')
  fs.mkdirSync(pending, { recursive: true })
  const name = `${Date.now().toString().padStart(15, '0')}-${process.pid}.json`
  writeJsonAtomic(path.join(pending, name), { title, message, project: target?.project ?? null, item_id: target?.item_id ?? null, task_id: target?.task_id ?? null })
  const r = run(process.env.BAKE_OPEN || 'open', ['-g', applet], { timeoutMs: 15_000 })
  return r.code === 0
}

// `bake notifier next`: the oldest queued notification as `post`, title and message lines, kept as the last one
// sent; `none` when nothing waits.
export function notifierNext(): string {
  const pending = path.join(dir(), 'pending')
  const files = fs.existsSync(pending) ? fs.readdirSync(pending).filter((f) => f.endsWith('.json')).sort() : []
  for (const f of files) {
    const file = path.join(pending, f)
    const n = readJson<{ title: string; message: string }>(file)
    fs.rmSync(file, { force: true })
    if (!n) continue
    writeJsonAtomic(path.join(dir(), 'last.json'), n)
    const line = (s: string) => String(s ?? '').replace(/\s*\n\s*/g, ' ').slice(0, 200)
    return `post\n${line(n.title)}\n${line(n.message)}`
  }
  return 'none'
}

// `bake notifier click`: the last notification's task, or null to bring Claude forward.
export function lastTarget(): NotifyTarget | null {
  const n = readJson<NotifyTarget>(path.join(dir(), 'last.json'))
  return n && typeof n.project === 'string' ? n : null
}

// The AppleScript the applet runs: post every queued notification; with none queued it was a click.
export function notifierScript(nodeBin: string, launcher: string): string {
  const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`
  const call = (sub: string) => `PATH=${q(path.dirname(nodeBin))}:/usr/bin:/bin ${q(launcher)} notifier ${sub}`
  const as = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  return `-- bake notifier (D113). Built by bake setup; bake remove deletes it.
on run
  set posted to false
  repeat
    set r to do shell script "${as(call('next'))}"
    if r is "none" then exit repeat
    set ps to paragraphs of r
    display notification (item 3 of ps) with title (item 2 of ps)
    set posted to true
  end repeat
  if not posted then do shell script "${as(call('click'))}"
end run
`
}

// Writes the script and compiles the applet. Returns its path, or a reason it was not built.
export function buildNotifier(nodeBin: string, launcher: string): { applet: string | null; reason?: string } {
  if (process.platform !== 'darwin') return { applet: null, reason: 'macOS only' }
  fs.mkdirSync(dir(), { recursive: true })
  const src = path.join(dir(), 'notifier.applescript')
  fs.writeFileSync(src, notifierScript(nodeBin, launcher))
  const applet = notifierApplet()
  fs.rmSync(applet, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(applet), { recursive: true })
  const r = run(process.env.BAKE_OSACOMPILE || 'osacompile', ['-o', applet, src], { timeoutMs: 60_000 })
  if (r.code !== 0) return { applet: null, reason: r.stderr.trim().split('\n')[0] || `exit ${r.code}` }
  return { applet }
}
