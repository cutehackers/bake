// Hook entry helpers. A hook never blocks work on its own failure (§8, A4): any error ends with exit 0
// and no output, unless the hook's purpose is to block (headless.guard).

import fs from 'node:fs'
import { homeWritable } from './home.ts'
import type { BakeEvent } from '../types.ts'
import { postInput } from '../stage.ts'

export interface HookInput {
  session_id?: string
  cwd?: string
  hook_event_name?: string
  tool_name?: string
  tool_input?: Record<string, unknown>
  tool_use_id?: string
  tool_response?: unknown
  // PostToolUseFailure: what the failed call printed (a Bash call that exits non-zero).
  error?: string
  // PostToolUseFailure: the person stopped the call (candidate.record, D55).
  is_interrupt?: boolean
  agent_id?: string
  agent_type?: string
  prompt?: string
  last_assistant_message?: string | null
  transcript_path?: string
  stop_hook_active?: boolean
  permission_mode?: string
}

export function readStdin(): string {
  try {
    return fs.readFileSync(0, 'utf8')
  } catch {
    return ''
  }
}

export function parseInput(text: string): HookInput | null {
  try {
    const v = JSON.parse(text) as HookInput
    return v && typeof v === 'object' ? v : null
  } catch {
    return null
  }
}

// Runs a hook body: silent exit 0 on any failure or when $BAKE_HOME is not writable.
export async function runHook(body: (input: HookInput) => Promise<string | void> | string | void): Promise<void> {
  try {
    const input = parseInput(readStdin())
    if (!input || !homeWritable()) process.exit(0)
    const out = await body(input)
    if (out) process.stdout.write(out)
  } catch (e) {
    if (process.env.BAKE_DEBUG === '1') process.stderr.write(`bake hook error: ${String((e as Error).stack ?? e)}\n`)
  }
  process.exit(0)
}

export function toEvent(input: HookInput): BakeEvent | null {
  const ev = input.hook_event_name
  if (ev === 'UserPromptSubmit') return { kind: 'prompt', text: String(input.prompt ?? '') }
  // A call that fails (a Bash command exiting non-zero, such as a stopped `bake handoff`) ends with
  // PostToolUseFailure instead of PostToolUse; its output is in `error` (D52).
  if (ev === 'PreToolUse' || ev === 'PostToolUse' || ev === 'PostToolUseFailure') {
    const response = ev === 'PostToolUseFailure' ? input.error : input.tool_response
    return {
      kind: 'tool',
      phase: ev === 'PreToolUse' ? 'pre' : 'post',
      tool: String(input.tool_name ?? ''),
      // After a call, the result can show that a pull request opened or a handoff stopped (stage.ts postInput).
      input: ev === 'PreToolUse' ? ((input.tool_input ?? {}) as Record<string, unknown>) : postInput((input.tool_input ?? {}) as Record<string, unknown>, response),
      agentId: input.agent_id || undefined,
    }
  }
  if (ev === 'SubagentStop') return { kind: 'subagent_stop', agentType: String(input.agent_type ?? '') }
  return null
}
