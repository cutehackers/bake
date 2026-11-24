// D114: /bake delegates by reading the project's skill file when a Claude Code built-in can take the bare name.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { doctorText, projectSkillFile } from '../lib/node/commands/diag.ts'
import { builtinAdapter, effectiveAdapter } from '../lib/adapter.ts'
import { detect } from '../lib/stage.ts'
import { emptyState } from '../lib/types.ts'
import type { Adapter, BakeEvent } from '../lib/types.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const base = { version: '1', root: '/opt/bake', home: '/data/bake', writable: true, node: 'v', launcher: null, project: 'p', adapter: 'p.json', remote: null, launchd: 'n/a', specs: '/data/bake/p/specs' }

test('doctor text: a project skill file turns the delegation line into a read instruction', () => {
  const lines = doctorText({ ...base, skill: 'x', skillFile: '.claude/skills/x/SKILL.md' }, '/Users/me').split('\n')
  assert.equal(lines.at(-1), '→ 이 저장소는 /x 흐름으로 진행한다. bake 절차를 쓰지 않는다. Skill 도구로 부르지 말고 .claude/skills/x/SKILL.md를 읽고 따른다.')
  // Without a file (a plugin skill), the D66 line stays.
  assert.equal(doctorText({ ...base, skill: 'x', skillFile: null }, '/Users/me').split('\n').at(-1), '→ 이 저장소는 /x 흐름으로 진행한다. bake 절차를 쓰지 않는다.')
})

test('projectSkillFile: the repo-relative path only when the file exists and the name is a plain folder name', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-skillfile-'))
  fs.mkdirSync(path.join(repo, '.claude', 'skills', 'x'), { recursive: true })
  fs.writeFileSync(path.join(repo, '.claude', 'skills', 'x', 'SKILL.md'), '---\nname: x\n---\n')
  assert.equal(projectSkillFile(repo, 'x'), '.claude/skills/x/SKILL.md')
  assert.equal(projectSkillFile(repo, 'y'), null)
  assert.equal(projectSkillFile(repo, 'team:x'), null)
  assert.equal(projectSkillFile(repo, '../x'), null)
  assert.equal(projectSkillFile(null, 'x'), null)
})

// A skill adapter whose own entry rules never fire (the Skill call does not happen, the file is read instead).
const skillAdapter: Adapter = {
  project: 'demo',
  status: 'approved',
  skill: 'x',
  graph: builtinAdapter('demo').graph,
  stage_map: [
    { on: 'pre', tool: 'Skill', field: 'skill', match: '^x$', stage: 'intake', reset: true },
    { on: 'pre', tool: 'Agent', field: 'subagent_type', match: '^implementer$', stage: 'implement' },
  ],
}
const pre = (tool: string, input: Record<string, unknown>): BakeEvent => ({ kind: 'tool', phase: 'pre', tool, input })

test('skill adapter: a typed /bake or a Skill(bake) call is the run entry (D114)', () => {
  const a = effectiveAdapter(skillAdapter, 'demo')
  for (const ev of [{ kind: 'prompt', text: '/bake fix the login' } as BakeEvent, pre('Skill', { skill: 'bake:bake', args: 'fix' }), pre('Skill', { skill: 'bake' })]) {
    const mid = { ...emptyState('s1', 'demo', 0), stage: 'implement' as const, entered_at: 0 }
    const r = detect(a, mid, ev, 500_000)
    assert.equal(r.rule?.reset, true)
    assert.equal(r.state.stage, 'intake')
    assert.equal(r.state.entered_at, 500_000)
  }
})

test('skill adapter: the project Skill call right after /bake is the same entry', () => {
  const a = effectiveAdapter(skillAdapter, 'demo')
  const first = detect(a, emptyState('s1', 'demo', 0), { kind: 'prompt', text: '/bake go' }, 1000).state
  const second = detect(a, first, pre('Skill', { skill: 'x', args: 'go' }), 2000)
  assert.equal(second.changed, false)
  assert.equal(second.state.entered_at, 1000)
})

test('skill adapter: reading the skill file does not move the stage', () => {
  const a = effectiveAdapter(skillAdapter, 'demo')
  const mid = { ...emptyState('s1', 'demo', 0), stage: 'implement' as const, entered_at: 0 }
  const r = detect(a, mid, pre('Read', { file_path: '/r/.claude/skills/x/SKILL.md' }), 500_000)
  assert.equal(r.changed, false)
})

test('SKILL.md: section 0 reads a named skill file instead of calling Skill (D114)', () => {
  const skill = fs.readFileSync(path.join(ROOT, 'skills', 'bake', 'SKILL.md'), 'utf8')
  const start = skill.indexOf('\n## 0. Delegate\n')
  const zero = skill.slice(start, skill.indexOf('\n## ', start + 5)).replace(/\s+/g, ' ')
  assert.match(zero, /names a skill file[^.]*\bRead\b[^.]*follow/)
  assert.match(zero, /do not call `Skill`/)
  assert.match(zero, /\$ARGUMENTS/)
  assert.match(zero, /cannot be read[^.]*report[^.]*stop/)
})
