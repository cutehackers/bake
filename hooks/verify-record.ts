// verify.record (PostToolUse Bash, unattended runs only): after a real `bake verify` call, write the
// verify record from its output, outside the sandbox (D25, D40, D41). The sandboxed command cannot
// write $BAKE_HOME, and nothing it could write is trusted. Git is read through the task's trusted record.

import { unattendedKey } from '../lib/context.ts'
import { runHook } from '../lib/node/hookio.ts'
import { envFacts } from '../lib/node/probe.ts'
import { resolveProjectByKey } from '../lib/node/project.ts'
import { appendJsonl, writeJsonAtomic } from '../lib/node/fsx.ts'
import { readTrusted, tgit } from '../lib/node/trusted.ts'
import { verifyFile } from '../lib/node/commands/f1.ts'
import { taskDir } from '../lib/node/home.ts'
import path from 'node:path'
import { realish } from '../lib/node/paths.ts'

await runHook((input) => {
  if (process.env.BAKE_HEADLESS !== '1' || input.hook_event_name !== 'PostToolUse' || input.tool_name !== 'Bash') return
  const command = String((input.tool_input as { command?: string } | undefined)?.command ?? '').trim()
  if (!/^bake verify$/.test(command)) return
  const resp = input.tool_response as { stdout?: string; interrupted?: boolean } | undefined
  const m = /verify: exit (\d+), (\d+) test\(s\) ran at ([0-9a-f]{40}) (clean|dirty)/.exec(String(resp?.stdout ?? ''))
  const project = unattendedKey(envFacts())
  const taskId = process.env.BAKE_TASK_ID
  if (!m || !project || !taskId || resp?.interrupted) return
  const p = resolveProjectByKey(project)
  const t = readTrusted(project, taskId)
  if (!p || !t || !p.adapter.verify?.command) return
  // It must have run in the task worktree, on the commit and tree state that are there now.
  if (realish(input.cwd ?? '') !== realish(t.worktree)) return
  const sha = tgit(t, 'rev-parse', 'HEAD')
  if (!sha || sha !== m[3]) return
  const dirty = tgit(t, 'status', '--porcelain') !== ''
  if (dirty !== (m[4] === 'dirty')) return
  const rec = { sha, at: new Date().toISOString(), command: p.adapter.verify.command, code: Number(m[1]), tests: Number(m[2]), approved: Boolean(p.adapter.verify.approved), dirty }
  writeJsonAtomic(verifyFile(p, sha), rec)
  appendJsonl(path.join(taskDir(project, taskId), 'events.jsonl'), { type: 'verify', at: Date.now(), code: rec.code, tests: rec.tests })
})
