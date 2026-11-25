import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeRemote, projectKey, remoteMatches, selectAdapter, validateAdapter, builtinAdapter, effectiveAdapter, ASK_RULES, BAKE_AGENT_RULES, BAKE_ENTRY_RULES } from '../lib/adapter.ts'
import { maskSecrets, stripCode, sanitize, CODE_OMITTED } from '../lib/mask.ts'
import { buildCorrection, parseCorrection, serializeCorrection, slugify } from '../lib/correction.ts'

test('normalizeRemote handles ssh and https', () => {
  assert.equal(normalizeRemote('git@github.com:acme/team-app.git'), 'github.com/acme/team-app')
  assert.equal(normalizeRemote('https://github.com/acme/team-app'), 'github.com/acme/team-app')
  assert.equal(normalizeRemote('ssh://git@host:2222/a/b.git'), 'host:2222/a/b')
})

test('remoteMatches with glob', () => {
  assert.ok(remoteMatches('github.com/acme/team-app', 'git@github.com:acme/team-app.git'))
  assert.ok(remoteMatches('*/team-app', 'https://github.com/x/team-app.git'))
  assert.ok(!remoteMatches('*/other', 'git@github.com:x/team-app.git'))
})

test('project key: adapter, then remote repo name, then main worktree folder (D30)', () => {
  const a = { ...builtinAdapter('team-app'), match: { remote: '*/team-app' } }
  const ctx = { remote: 'git@github.com:x/team-app.git', mainWorktree: '/w/team-app' }
  assert.equal(selectAdapter([a], ctx), a)
  assert.equal(projectKey(a, ctx), 'team-app')
  assert.equal(projectKey(null, { remote: 'git@github.com:x/other-repo.git', mainWorktree: '/w/x' }), 'other-repo')
  assert.equal(projectKey(null, { remote: null, mainWorktree: '/w/my proj/' }), 'my-proj')
  // A feature worktree resolves to the same key because mainWorktree is the common dir's parent.
  assert.equal(projectKey(null, { remote: null, mainWorktree: '/w/app' }), 'app')
})

test('validateAdapter reports bad fields', () => {
  assert.deepEqual(validateAdapter(builtinAdapter('ok')), [])
  const errs = validateAdapter({ project: 'bad key', status: 'x', stage_map: [{ on: 'nope', stage: 'zzz' }], graph: { nodes: [] } })
  const paths = errs.map((e) => e.path)
  assert.ok(paths.includes('project'))
  assert.ok(paths.includes('status'))
  assert.ok(paths.includes('stage_map[0].on'))
  assert.ok(paths.includes('stage_map[0].stage'))
  assert.ok(!paths.includes('graph.nodes'))
  assert.ok(validateAdapter({ project: 'x', status: 'approved', skill: 's', stage_map: [], graph: { nodes: [], routes: [] } }).some((e) => e.path === 'graph.nodes'))
})

test('effectiveAdapter keeps a skill adapter and adds the /bake map otherwise', () => {
  const withSkill = { ...builtinAdapter('p'), skill: 'team-flow', stage_map: [] }
  // A skill adapter keeps its own map, plus the shared waits: unattended questions (D26) and the merge,
  // the /bake entry rules (D114), and the four bake Agent rules (D69).
  assert.equal(effectiveAdapter(withSkill, 'p').skill, 'team-flow')
  assert.equal(effectiveAdapter(withSkill, 'p').stage_map.length, ASK_RULES.length + BAKE_ENTRY_RULES.length + BAKE_AGENT_RULES.length)
  const noSkill = { ...builtinAdapter('p'), stage_map: [] }
  assert.ok(effectiveAdapter(noSkill, 'p').stage_map.length > 0)
  assert.equal(effectiveAdapter(null, 'q').project, 'q')
})

test('maskSecrets masks every team pattern and names them', () => {
  const text = [
    'key AKIAABCDEFGHIJKLMNOP',
    'gh ghp_' + 'a'.repeat(36),
    'slack xoxb-1234567890ab',
    'google AIza' + 'b'.repeat(35),
    'openai sk-' + 'c'.repeat(24),
    'api_key = "hunter2hunter2"',
    '-----BEGIN RSA PRIVATE KEY-----',
  ].join('\n')
  const r = maskSecrets(text)
  assert.equal(r.hits.length, 7)
  assert.ok(!r.text.includes('AKIAABCDEFGHIJKLMNOP'))
  assert.ok(!r.text.includes('hunter2hunter2'))
  assert.match(r.text, /\[REDACTED:AWS access key\]/)
})

test('stripCode removes fenced blocks and keeps inline identifiers', () => {
  const r = stripCode('use `Type` not `Kind`:\n```dart\nenum FooKind { a }\n```\ndone')
  assert.equal(r.blocks, 1)
  assert.ok(r.text.includes('`Kind`'))
  assert.ok(!r.text.includes('enum FooKind'))
  assert.ok(r.text.includes(CODE_OMITTED))
  const unterminated = stripCode('see\n```\nsecret code\nmore')
  assert.equal(unterminated.blocks, 1)
  assert.ok(!unterminated.text.includes('secret code'))
})

test('sanitize does both', () => {
  const r = sanitize('```\nAKIAABCDEFGHIJKLMNOP\n```\ntoken ghp_' + 'z'.repeat(36))
  assert.equal(r.codeBlocks, 1)
  assert.deepEqual(r.secrets, ['GitHub token'])
})

test('buildCorrection validates, sanitizes, and round-trips', () => {
  const now = new Date('2026-10-21T09:00:00Z')
  const r = buildCorrection(
    {
      project: 'team-app',
      stage: 'implement',
      target: 'implementer',
      basis: 'docs/CODING_STANDARDS.md §Naming at abc1234',
      severity: 'major',
      refs: ['packages/a/lib/x.dart:10-20@abc1234'],
      produced: 'Named an enum `PaymentKind`.\n```dart\nenum PaymentKind {}\n```',
      corrected_to: 'Enum suffix must be `Type`; never `Kind`.',
      reason: 'enum 접미사는 Type, Kind 금지',
      slug: 'enum kind',
    },
    now,
  )
  assert.deepEqual(r.errors, [])
  assert.equal(r.codeBlocks, 1)
  assert.equal(r.correction.id, '2026-10-21-enum-kind')
  const text = serializeCorrection(r.correction)
  assert.ok(!text.includes('enum PaymentKind {}'))
  const back = parseCorrection(text)
  assert.deepEqual(back, { ...r.correction, promoted_to: undefined })
})

test('buildCorrection rejects missing fields and bad refs', () => {
  const r = buildCorrection({ project: 'p', target: '', severity: 'huge' as never, produced: '', corrected_to: 'x', reason: 'y', refs: ['has space here'] }, new Date())
  assert.ok(r.errors.some((e) => e.startsWith('target')))
  assert.ok(r.errors.some((e) => e.startsWith('produced')))
  assert.ok(r.errors.some((e) => e.startsWith('severity')))
  assert.ok(r.errors.some((e) => e.startsWith('ref')))
})

test('multi-line body round-trips', () => {
  const r = buildCorrection({ project: 'p', target: 't', severity: 'minor', produced: 'a\nb', corrected_to: 'c', reason: 'line1\nline2: with colon' }, new Date('2026-01-01T00:00:00Z'))
  const back = parseCorrection(serializeCorrection(r.correction))
  assert.equal(back?.reason, 'line1\nline2: with colon')
  assert.equal(back?.produced, 'a\nb')
  assert.equal(slugify('Enum Kind!!'), 'enum-kind')
})

test('adapters may not carry path-scoped Edit/Write rules for unattended runs (D41)', () => {
  const a = { ...builtinAdapter('p'), headless: { allowed_tools: ['Read', 'Edit(src/**)'] } }
  assert.ok(validateAdapter(a).some((e) => e.path === 'headless.allowed_tools[1]'))
})

test('D43: adapters live in $BAKE_HOME/adapters, never in the plugin folder; BAKE_ADAPTERS_DIR overrides', async () => {
  const { adaptersDir } = await import('../lib/node/project.ts')
  const { BAKE_ROOT } = await import('../lib/node/home.ts')
  const saved = { home: process.env.BAKE_HOME, dir: process.env.BAKE_ADAPTERS_DIR }
  try {
    delete process.env.BAKE_ADAPTERS_DIR
    process.env.BAKE_HOME = '/tmp/bake-d43-home'
    assert.equal(adaptersDir(), '/tmp/bake-d43-home/adapters')
    assert.ok(!adaptersDir().startsWith(BAKE_ROOT))
    process.env.BAKE_ADAPTERS_DIR = '/tmp/bake-d43-adapters'
    assert.equal(adaptersDir(), '/tmp/bake-d43-adapters')
  } finally {
    if (saved.home === undefined) delete process.env.BAKE_HOME
    else process.env.BAKE_HOME = saved.home
    if (saved.dir === undefined) delete process.env.BAKE_ADAPTERS_DIR
    else process.env.BAKE_ADAPTERS_DIR = saved.dir
  }
})
