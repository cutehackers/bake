// D115: `bake adapter approve --skill <name>` registers or renames the project skill in the adapter.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { BAKE_GRAPH, effectiveAdapter, validateAdapter, withSkill } from '../lib/adapter.ts'
import { detect } from '../lib/stage.ts'
import { emptyState } from '../lib/types.ts'
import type { Adapter, BakeEvent } from '../lib/types.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const plain: Adapter = { project: 'p', match: { remote: 'github.com/me/p' }, status: 'approved', stage_map: [], graph: { nodes: [] } as unknown as Adapter['graph'], verify: { command: 'npm run check', approved: true } }
const pre = (tool: string, input: Record<string, unknown>): BakeEvent => ({ kind: 'tool', phase: 'pre', tool, input })
const stageAfter = (a: Adapter, ev: BakeEvent) => detect(effectiveAdapter(a, 'p'), emptyState('s', 'p', 0), ev, 1000).state.stage

test('withSkill: sets skill, entry rules first, a verify rule, and the built-in graph when there is none', () => {
  const a = withSkill(plain, 'builder')
  assert.equal(a.skill, 'builder')
  assert.deepEqual(validateAdapter(a), [])
  assert.deepEqual(a.graph, BAKE_GRAPH)
  assert.equal(stageAfter(a, { kind: 'prompt', text: '/builder fix login' }), 'intake')
  assert.equal(stageAfter(a, { kind: 'prompt', text: '/team:builder fix' }), 'intake')
  assert.equal(stageAfter(a, pre('Skill', { skill: 'builder' })), 'intake')
  assert.equal(stageAfter(a, { kind: 'prompt', text: '/builders x' }), null)
  assert.equal(stageAfter(a, pre('Bash', { command: 'cd app && npm run check' })), 'verify')
  assert.deepEqual(a.stage_map.slice(0, 2).map((r) => [r.on, r.tool ?? null, r.reset]), [['prompt', null, true], ['pre', 'Skill', true]])
})

test('withSkill: renaming replaces only the entry rules and keeps the rest', () => {
  const team: Adapter = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/adapters/team-app.json'), 'utf8'))
  const a = withSkill(team, 'builder')
  assert.equal(a.skill, 'builder')
  const entries = a.stage_map.filter((r) => r.reset && (r.on === 'prompt' || r.tool === 'Skill'))
  assert.equal(entries.length, 2)
  assert.ok(entries.every((r) => r.match?.includes('builder') && !r.match.includes('ship')))
  // The other rules stay as they were, in order, and the graph is kept.
  const rest = (x: Adapter) => x.stage_map.filter((r) => !(r.reset && (r.on === 'prompt' || r.tool === 'Skill')))
  const added = rest(a).length - rest(team).length
  assert.deepEqual(rest(a).slice(0, rest(team).length), rest(team))
  assert.ok(added <= 1)
  assert.deepEqual(a.graph, team.graph)
  // Running it again changes nothing.
  assert.deepEqual(withSkill(a, 'builder'), a)
})

test('withSkill: no verify rule when there is no verify command or one already maps to verify', () => {
  const noVerify = withSkill({ ...plain, verify: undefined }, 'builder')
  assert.ok(!noVerify.stage_map.some((r) => r.stage === 'verify'))
  const own = withSkill({ ...plain, stage_map: [{ on: 'pre', tool: 'Bash', field: 'command', match: 'tools/verify\\.sh', stage: 'verify' }] }, 'builder')
  assert.equal(own.stage_map.filter((r) => r.stage === 'verify').length, 1)
})

test('withSkill: the verify rule matches the command literally', () => {
  const a = withSkill({ ...plain, verify: { command: 'make test* (all)', approved: true } }, 'builder')
  assert.equal(stageAfter(a, pre('Bash', { command: 'make test* (all)' })), 'verify')
  assert.equal(stageAfter(a, pre('Bash', { command: 'make testtt all' })), null)
})

test('withSkill: rejects names that are not a skill name, and bake itself', () => {
  for (const bad of ['', 'a b', '../x', '/builder', 'bake', 'bake:bake', 'a:b:c']) assert.throws(() => withSkill(plain, bad), /skill/, bad)
  assert.equal(withSkill(plain, 'team:builder').skill, 'team:builder')
})

function world(withFile: boolean) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-adskill-')))
  const home = path.join(dir, 'user')
  const bakeHome = path.join(home, '.bake')
  const repo = path.join(dir, 'p')
  fs.mkdirSync(repo, { recursive: true })
  fs.mkdirSync(home, { recursive: true })
  spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: repo })
  spawnSync('git', ['remote', 'add', 'origin', 'https://github.com/me/p.git'], { cwd: repo })
  if (withFile) {
    fs.mkdirSync(path.join(repo, '.claude/skills/builder'), { recursive: true })
    fs.writeFileSync(path.join(repo, '.claude/skills/builder/SKILL.md'), '---\nname: builder\n---\n')
  }
  const file = path.join(bakeHome, 'adapters', 'p.json')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(plain, null, 2))
  const e: Record<string, string | undefined> = { ...process.env, HOME: home, BAKE_HOME: bakeHome, BAKE_NO_NOTIFY: '1', BAKE_NO_LAUNCHCTL: '1' }
  delete e.BAKE_ADAPTERS_DIR
  const bake = (args: string[]) => spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: repo, encoding: 'utf8', env: e as NodeJS.ProcessEnv })
  return { bake, read: (): Adapter => JSON.parse(fs.readFileSync(file, 'utf8')) }
}

test('bake adapter approve --skill writes the adapter and says where the skill file is', () => {
  const w = world(true)
  const r = w.bake(['adapter', 'approve', '--skill', 'builder'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(w.read().skill, 'builder')
  assert.ok(r.stdout.split('\n').includes('skill: builder (.claude/skills/builder/SKILL.md)'), r.stdout)
  const d = w.bake(['doctor'])
  assert.match(d.stdout.trim().split('\n').at(-1) ?? '', /\/builder 흐름.*\.claude\/skills\/builder\/SKILL\.md/)
})

test('bake adapter approve --skill without a skill file says /bake will call Skill', () => {
  const w = world(false)
  const r = w.bake(['adapter', 'approve', '--skill', 'builder'])
  assert.equal(r.status, 0, r.stderr)
  assert.ok(r.stdout.split('\n').includes('skill: builder (no .claude/skills/builder/SKILL.md: /bake calls Skill(builder))'), r.stdout)
  const bad = w.bake(['adapter', 'approve', '--skill', 'a b'])
  assert.notEqual(bad.status, 0)
  assert.equal(w.read().skill, 'builder')
})
