// D45: the own-session pane draws the task record its session points at (A24, A25, A29), and the factory
// floor lists interactive tasks with their stage, holding session and waiting mark (A26).
// The world beneath the plugin is in memory: $BAKE_HOME is /h, the repo is /repo with origin acme/repo.
import { expect, mock, test } from 'claude-code/testing'

const A = 'aaaa1111-session-A'
const B = 'bbbb2222-session-B'
const PANE = { component: 'Pane', requestId: 'bake', props: { title: 'bake', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { bodyRows: 40 }, view: undefined } } as const
const REMOTE = 'git@github.com:acme/repo.git'

interface World {
  files: Map<string, string>
  mtimes: Map<string, number>
  log: string[]
  // Paths whose read fails although the file is there.
  unreadable: Set<string>
  hang: Set<string>
  invalidations: number
  everies: number
  out: Map<string, string>
  toasts: string[]
  // What ui.open answers; a test swaps it.
  open: () => unknown
  // What `open` on the Mac answers; a test swaps it (spec 2026-11-24-pane-workflow-docs F7).
  openAnswer: (argv: string[]) => unknown
  tick: () => void
  // D121: what `git rev-parse --absolute-git-dir` answers; null fails it.
  gitDir: string | null
  write: (path: string, text: string) => void
  append: (path: string, ev: Record<string, unknown>) => void
  remove: (prefix: string) => void
}

function world(on: any, opts: { env?: Record<string, string>; sid?: string } = {}): World {
  let now = 1
  const w: World = {
    files: new Map(),
    mtimes: new Map(),
    log: [],
    unreadable: new Set(),
    hang: new Set(),
    invalidations: 0,
    everies: 0,
    out: new Map(),
    toasts: [],
    open: () => ({ value: { isPlaced: true } }),
    openAnswer: () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }),
    tick: () => {},
    gitDir: null,
    write(path, text) {
      w.files.set(path, text)
      w.mtimes.set(path, ++now)
    },
    append(path, ev) {
      w.write(path, (w.files.get(path) ?? '') + JSON.stringify({ at: 1_000 + now, ...ev }) + '\n')
    },
    remove(prefix) {
      for (const k of [...w.files.keys()]) if (k.startsWith(prefix)) w.files.delete(k)
      for (const k of [...w.mtimes.keys()]) if (k.startsWith(prefix)) w.mtimes.delete(k)
    },
  }
  const isDir = (p: string) => [...w.files.keys()].some((k) => k.startsWith(p + '/'))
  mock.env(on, opts.env ?? { BAKE_HOME: '/h', HOME: '/u' })
  on('session.id', () => ({ value: opts.sid ?? A }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('session.start', (_$: any, e: any) => ({ cwd: e.cwd ?? '/repo' }))
  on('command.register', () => ({ value: undefined }))
  on('process.run', (_$: any, e: any) => {
    const argv = e.argv.join(' ')
    // spec 2026-11-24-arch-restructure R1: where each git call runs.
    if (e.argv[0] === 'git') w.log.push('git ' + (e.init?.cwd ?? '-') + ' ' + e.argv.slice(1).join(' '))
    // D109: the floor runs bake through node and the plugin's bin/bake.ts.
    // D112: open and open -R on the Mac.
    // D122: code on the Mac.
    if (e.argv[0] === 'open' || e.argv[0] === 'code') {
      w.log.push('run ' + argv)
      return w.openAnswer(e.argv)
    }
    if (argv.includes('bin/bake.ts')) {
      w.log.push('run ' + e.argv.slice(e.argv.findIndex((x: string) => x.endsWith('bin/bake.ts')) + 1).join(' '))
      return { value: { exitCode: 0, stdout: 'answered\n', stderr: '' } }
    }
    if (argv.includes('remote get-url')) return { value: { exitCode: 0, stdout: REMOTE, stderr: '' } }
    if (argv.includes('--git-common-dir')) return { value: { exitCode: 0, stdout: '/repo/.git', stderr: '' } }
    if (argv.includes('--absolute-git-dir') && w.gitDir) return { value: { exitCode: 0, stdout: w.gitDir + '\n', stderr: '' } }
    return { value: { exitCode: 1, stdout: '', stderr: '' } }
  })
  on('fs.read', (_$: any, e: any) => {
    w.log.push('read ' + e.path)
    if (w.unreadable.has(e.path)) return { deny: 'EIO: i/o error' }
    const t = w.files.get(e.path)
    return t === undefined ? { deny: 'ENOENT' } : { value: t }
  })
  on('fs.stat', (_$: any, e: any) => {
    w.log.push('stat ' + e.path)
    const file = w.files.has(e.path)
    if (!file && !isDir(e.path)) return { deny: 'ENOENT' }
    return { value: { kind: file ? 'file' : 'dir', size: 0, mtimeMs: w.mtimes.get(e.path) ?? 1, isLink: false } }
  })
  on('fs.exists', (_$: any, e: any) => {
    w.log.push('exists ' + e.path)
    return { value: w.files.has(e.path) || isDir(e.path) }
  })
  on('fs.list', (_$: any, e: any) => {
    w.log.push('list ' + e.path)
    if (w.hang.has(e.path)) return new Promise(() => {})
    if (!isDir(e.path)) return { deny: 'ENOENT' }
    const names = new Map<string, 'file' | 'dir'>()
    for (const k of w.files.keys()) {
      if (!k.startsWith(e.path + '/')) continue
      const rest = k.slice(e.path.length + 1).split('/')
      names.set(rest[0], rest.length > 1 ? 'dir' : 'file')
    }
    return { value: [...names].map(([name, kind]) => ({ name, kind, size: 0, mtimeMs: 1, isLink: false })) }
  })
  on('fs.write', (_$: any, e: any) => {
    w.log.push('write ' + e.path)
    return { value: undefined }
  })
  on('ui.open', () => w.open())
  on('ui.toast', (_$: any, e: any) => {
    w.toasts.push(e.text)
    return { value: undefined }
  })
  on('turn.complete', (_$: any, e: any) => ({ text: e.answer ?? '' }))
  on('command.run', () => ({}))
  on('ui.invalidate', () => {
    w.invalidations++
    return { value: undefined }
  })
  // The floor's 10 s wait is held until the test ticks it.
  on('clock.every', async () => {
    w.everies++
    await new Promise<void>((r) => (w.tick = r))
    return { value: undefined }
  })
  on('tool.call', (_$: any, e: any) => ({ result: w.out.get(String(e.command)) ?? 'ok' }))
  return w
}

const record = (project: string, id: string) => `/h/${project}/tasks/${id}/events.jsonl`
const stateFile = (project: string, sid: string) => `/h/${project}/state/${sid}.json`
const stageLine = (session: string, stage: string, extra: Record<string, unknown> = {}) => ({
  type: 'stage',
  session_id: session,
  stage,
  route: 'design-first',
  done: ['intake', 'triage', 'spec'],
  waiting: false,
  uncertain: false,
  actor: null,
  ...extra,
})

async function paneText($: any): Promise<string> {
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  const found = await term.findAll({ type: 'Text' })
  await term.unmount()
  return found.map((f: any) => f.text).join('\n')
}

function seedTask(w: World, project = 'repo', holder = A): void {
  const p = record(project, 'T1')
  w.append(p, { type: 'created', mode: 'interactive', title: 'Fix login', project })
  w.append(p, { type: 'bound', session_id: holder })
  w.append(p, stageLine(holder, 'spec-review'))
}

test('A24(1) a bound session draws the record\'s last stage and the task line, with no other-session line', async ($: any, on: any) => {
  const w = world(on)
  seedTask(w)
  w.write(stateFile('repo', A), JSON.stringify({ task_id: 'T1', stage: null }))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const t = await paneText($)
  expect(t).toMatch(/(^|\n)Fix login( · |\n|$)/)
  expect(t).toMatch(/● \w+ is going through the spec/)
  expect(t).not.toMatch(/held by another session/)
  expect(w.everies).toBe(0)
})

test('A24(2), A25 a handed-over session redraws only on its own event, then shows the other session', async ($: any, on: any) => {
  const w = world(on)
  seedTask(w)
  w.write(stateFile('repo', A), JSON.stringify({ task_id: 'T1' }))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  // Session B binds and moves on; nothing happens in A yet.
  w.append(record('repo', 'T1'), { type: 'bound', session_id: B })
  w.append(record('repo', 'T1'), stageLine(B, 'implement'))
  const before = w.invalidations
  let t = await paneText($)
  expect(t).toMatch(/Spec review/)
  expect(t).not.toMatch(/held by another session/)
  expect(w.invalidations).toBe(before)
  // A's own event: the record changed, so it is read and drawn again.
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(w.invalidations).toBeGreaterThan(before)
  t = await paneText($)
  expect(t).toMatch(/● \w+ is writing code/)
  expect(t).toMatch(/held by another session/)
  // A25: an own event with the record unchanged does not read it and does not redraw.
  const reads = w.log.filter((l) => l === 'read ' + record('repo', 'T1')).length
  const after = w.invalidations
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'answer' })
  expect(w.log.filter((l) => l === 'read ' + record('repo', 'T1')).length).toBe(reads)
  expect(w.invalidations).toBe(after)
  expect(w.everies).toBe(0)
})

test('A24(2) a waiting task held by another session points the person there', async ($: any, on: any) => {
  const w = world(on)
  seedTask(w, 'repo', B)
  w.append(record('repo', 'T1'), stageLine(B, 'spec-review', { waiting: true }))
  w.write(stateFile('repo', A), JSON.stringify({ task_id: 'T1' }))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const t = await paneText($)
  expect(t).toMatch(/Your turn: Answer in the session that holds this task/)
  expect(t).toMatch(/held by another session/)
})

test('Bash results bind and unbind; a new /bake clears the pointer', async ($: any, on: any) => {
  const w = world(on)
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  // The hook wrote the record by the time the result is read (created, bound, stage).
  seedTask(w)
  w.out.set('bake task new "Fix login"', 'task: T1\n')
  await $.tool.call({ tool: 'Bash', command: 'bake task new "Fix login"' })
  let t = await paneText($)
  expect(t).toMatch(/(^|\n)Fix login( · |\n|$)/)
  expect(t).toMatch(/Spec review/)
  w.out.set('bake task unbind', 'task: none\n')
  await $.tool.call({ tool: 'Bash', command: 'bake task unbind' })
  t = await paneText($)
  expect(t).not.toMatch(/Task:/)
  // Bind again, then a new /bake entry clears it and the pane follows this session's events.
  w.out.set('bake task bind T1', 'task: T1\n')
  await $.tool.call({ tool: 'Bash', command: 'bake task bind T1' })
  expect(await paneText($)).toMatch(/(^|\n)Fix login( · |\n|$)/)
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  t = await paneText($)
  expect(t).not.toMatch(/Task:/)
  expect(t).toMatch(/\w+ is reading the request/)
})

test('an ended task says so; an archived one says archived and then lets go of the pointer', async ($: any, on: any) => {
  const w = world(on)
  seedTask(w)
  w.write(stateFile('repo', A), JSON.stringify({ task_id: 'T1' }))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  w.append(record('repo', 'T1'), { type: 'ended', reason: 'pr', pr: 'https://github.com/acme/repo/pull/1' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(await paneText($)).toMatch(/Fix login · .*PR opened/)
  w.remove('/h/repo/tasks/T1')
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'answer' })
  const t = await paneText($)
  expect(t).toMatch(/Fix login · .*archived/)
  expect(t).toMatch(/Spec review/)
  const stats = w.log.filter((l) => l.startsWith('stat /h/repo/tasks/')).length
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't3', reason: 'answer' })
  expect(w.log.filter((l) => l.startsWith('stat /h/repo/tasks/')).length).toBe(stats)
})

test('A24(3) an unbound session draws as before and never reads or lists tasks/', async ($: any, on: any) => {
  const w = world(on)
  seedTask(w, 'repo', B)
  w.write(stateFile('repo', A), JSON.stringify({ task_id: null }))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  await $.tool.call({ tool: 'Bash', command: 'bake route design-first' })
  await $.tool.call({ tool: 'Bash', command: 'bake stage spec' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  const t = await paneText($)
  expect(t).toMatch(/● \w+ is writing the spec/)
  expect(t).toMatch(/step 4 of 12 · Design first/)
  expect(t).not.toMatch(/held by another session/)
  expect(w.log.filter((l) => l.includes('/tasks')).length).toBe(0)
  expect(w.everies).toBe(0)
})

const FLOW_TEAM = {
  project: 'team-app',
  match: { remote: 'github.com/acme/repo' },
  status: 'approved',
  skill: 'flow',
  stage_map: [{ on: 'pre', tool: 'Skill', field: 'skill', match: '^flow$', stage: 'intake', reset: true }],
  graph: { nodes: [{ id: 'intake', label: 'Team intake' }, { id: 'implement', label: 'Build' }], routes: [] },
}

test('A24(4) an unbound project-skill session draws as before', async ($: any, on: any) => {
  const w = world(on)
  w.write('/h/adapters/team-app.json', JSON.stringify(FLOW_TEAM))
  seedTask(w, 'team-app', B)
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'flow' })
  const t = await paneText($)
  expect(t).toMatch(/Bake · team-app · flow/)
  expect(t).toMatch(/\w+ is reading the request/)
  expect(t).not.toMatch(/Task:/)
  expect(w.log.filter((l) => l.includes('/tasks')).length).toBe(0)
})

test('A99 a project-skill session finds the task the hook made from its own state file, never listing tasks/', async ($: any, on: any) => {
  const w = world(on)
  w.write('/h/adapters/team-app.json', JSON.stringify({ ...FLOW_TEAM, stage_map: [...FLOW_TEAM.stage_map, { on: 'pre', tool: 'Edit', stage: 'implement' }] }))
  w.write(stateFile('team-app', A), JSON.stringify({ task_id: null }))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'flow' })
  const reads = () => w.log.filter((l) => l === 'read ' + stateFile('team-app', A)).length
  const atIntake = reads()
  // What stage.detect writes on the first work stage (D57).
  const p = record('team-app', 'T9')
  w.append(p, { type: 'created', mode: 'interactive', title: 'Fix login', project: 'team-app', auto: true })
  w.append(p, { type: 'bound', session_id: A })
  w.append(p, stageLine(A, 'implement', { route: null, done: ['intake'] }))
  w.write(stateFile('team-app', A), JSON.stringify({ task_id: 'T9' }))
  await $.tool.call({ tool: 'Edit', file_path: 'x.ts' })
  const t = await paneText($)
  expect(t).toMatch(/(^|\n)Fix login( · |\n|$)/)
  expect(t).toMatch(/Files/)
  expect(reads()).toBe(atIntake + 1)
  // Found: the state file is not read again.
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(reads()).toBe(atIntake + 1)
  expect(w.log.some((l) => l.startsWith('list ') && l.includes('/tasks'))).toBe(false)
})

test('A99 a resumed project-skill run that waits for its task finds it on the next own event', async ($: any, on: any) => {
  const w = world(on)
  w.write('/h/adapters/team-app.json', JSON.stringify(FLOW_TEAM))
  w.write(stateFile('team-app', A), JSON.stringify({ task_id: null, pending_task: 'Fix login' }))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const p = record('team-app', 'T9')
  w.append(p, { type: 'created', mode: 'interactive', title: 'Fix login', project: 'team-app', auto: true })
  w.append(p, { type: 'bound', session_id: A })
  w.append(p, stageLine(A, 'implement', { route: null, done: ['intake'] }))
  w.write(stateFile('team-app', A), JSON.stringify({ task_id: 'T9', pending_task: null }))
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(await paneText($)).toMatch(/(^|\n)Fix login( · |\n|$)/)
})

test('D96 a forked session with no state file takes the task its first hook event wrote and starts from its last stage', async ($: any, on: any) => {
  const w = world(on)
  w.write('/h/adapters/team-app.json', JSON.stringify(FLOW_TEAM))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const p = record('team-app', 'T9')
  w.append(p, { type: 'created', mode: 'interactive', title: 'Fix login', project: 'team-app', auto: true })
  w.append(p, { type: 'bound', session_id: 'PARENT' })
  w.append(p, stageLine('PARENT', 'slice', { route: 'design-first', done: ['intake', 'triage', 'spec', 'spec-review'] }))
  w.append(p, { type: 'bound', session_id: A })
  w.write(stateFile('team-app', A), JSON.stringify({ task_id: 'T9', forked_from: 'PARENT' }))
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  const t = await paneText($)
  expect(t).toMatch(/(^|\n)Fix login( · |\n|$)/)
  expect(t).toMatch(/\w+ is splitting the work/)
})

test('A29 adapters come from $BAKE_HOME/adapters: an adapter project unlike the repo name finds the same tasks/', async ($: any, on: any) => {
  const w = world(on)
  w.write('/h/adapters/team-app.json', JSON.stringify({ ...FLOW_TEAM, skill: undefined, stage_map: [], graph: { nodes: [], routes: [] } }))
  seedTask(w, 'team-app')
  w.write(stateFile('team-app', A), JSON.stringify({ task_id: 'T1' }))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const t = await paneText($)
  expect(t).toMatch(/Bake · team-app · bake/)
  expect(t).toMatch(/(^|\n)Fix login( · |\n|$)/)
  expect(w.log).toContain('list /h/adapters')
  expect(w.log.some((l) => l.startsWith('list ') && l.endsWith('/adapters') && l !== 'list /h/adapters')).toBe(false)
})

test('A29 BAKE_ADAPTERS_DIR overrides where adapters are read', async ($: any, on: any) => {
  const w = world(on, { env: { BAKE_HOME: '/h', HOME: '/u', BAKE_ADAPTERS_DIR: '/ad' } })
  w.write('/ad/team-app.json', JSON.stringify(FLOW_TEAM))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'flow' })
  expect(await paneText($)).toMatch(/Bake · team-app · flow/)
  expect(w.log).toContain('list /ad')
  expect(w.log).not.toContain('list /h/adapters')
})

// spec 2026-11-24-arch-restructure D4, A3: mod resolves its context by node's rules (lib/context.ts resolveContext).
const TEAM = { project: 'team-app', match: { remote: 'github.com/acme/elsewhere' }, status: 'approved', stage_map: [], graph: { nodes: [{ id: 'intake', label: 'Team intake' }], routes: [] } }
const intakeAdapter = (label: string) => JSON.stringify({ project: 'repo', match: { remote: 'github.com/acme/repo' }, status: 'approved', stage_map: [{ on: 'pre', tool: 'Skill', field: 'skill', match: '^bake$', stage: 'intake', reset: true }], graph: { nodes: [{ id: 'intake', label }], routes: [] } })

test('D4 every context git call runs in the session cwd (R1)', async ($: any, on: any) => {
  const w = world(on)
  await $.session.start({ source: 'startup', cwd: '/repo' })
  const git = w.log.filter((l) => l.startsWith('git '))
  expect(git.length).toBe(4)
  for (const l of git) expect(l.startsWith('git /repo ')).toBe(true)
})

test('D4 an unattended pane takes its project from BAKE_PROJECT', async ($: any, on: any) => {
  const w = world(on, { env: { BAKE_HOME: '/h', HOME: '/u', BAKE_TASK_ID: 'T1', BAKE_PROJECT: 'team-app' } })
  w.write('/h/adapters/team-app.json', JSON.stringify(TEAM))
  seedTask(w, 'team-app')
  w.write(stateFile('team-app', A), JSON.stringify({ task_id: 'T1' }))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  const t = await paneText($)
  expect(t).toMatch(/Bake · team-app · bake/)
  expect(t).toMatch(/(^|\n)Fix login( · |\n|$)/)
})

test('D4 an interactive pane ignores BAKE_PROJECT', async ($: any, on: any) => {
  const w = world(on, { env: { BAKE_HOME: '/h', HOME: '/u', BAKE_PROJECT: 'team-app' } })
  w.write('/h/adapters/team-app.json', JSON.stringify(TEAM))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  expect(await paneText($)).toMatch(/Bake · repo · bake/)
})

test('D4 a relative BAKE_HOME resolves against the session cwd', async ($: any, on: any) => {
  const w = world(on, { env: { BAKE_HOME: 'h2/', HOME: '/u' } })
  const p = '/repo/h2/repo/tasks/T1/events.jsonl'
  w.append(p, { type: 'created', mode: 'interactive', title: 'Rel home', project: 'repo' })
  w.append(p, { type: 'bound', session_id: A })
  w.append(p, stageLine(A, 'spec-review'))
  w.write('/repo/h2/repo/state/' + A + '.json', JSON.stringify({ task_id: 'T1' }))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  expect(await paneText($)).toMatch(/(^|\n)Rel home( · |\n|$)/)
})

test('D4 the floor does not count the adapters folder as a project', async ($: any, on: any) => {
  const w = world(on)
  w.write('/h/adapters/team-app.json', JSON.stringify(TEAM))
  w.write('/h/adapters/tasks/X/events.jsonl', JSON.stringify({ type: 'created', at: 1, mode: 'interactive', title: 'Ghost', project: 'adapters' }) + '\n')
  seedTask(w, 'repo', B)
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.command.run({ command: 'bake-floor', args: '' })
  const t = await paneText($)
  expect(t).toMatch(/Fix login/)
  expect(t).not.toMatch(/Ghost/)
  expect(w.log).not.toContain('list /h/adapters/tasks')
})

test('D4 an adapter is read again when its mtime moves, and only then', async ($: any, on: any) => {
  const w = world(on)
  w.write('/h/adapters/repo.json', intakeAdapter('First intake'))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  expect(await paneText($)).toMatch(/First intake/)
  const reads = () => w.log.filter((l) => l === 'read /h/adapters/repo.json').length
  const before = reads()
  await $.tool.call({ tool: 'Read', file_path: '/repo/x.ts' })
  expect(reads()).toBe(before)
  w.write('/h/adapters/repo.json', intakeAdapter('Second intake'))
  await $.tool.call({ tool: 'Read', file_path: '/repo/x.ts' })
  expect(reads()).toBe(before + 1)
  expect(await paneText($)).toMatch(/Second intake/)
})

test('D4 F7 an adapter file that fails to read is left out, as node leaves it out', async ($: any, on: any) => {
  const w = world(on)
  w.write('/h/adapters/repo.json', intakeAdapter('First intake'))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  expect(await paneText($)).toMatch(/First intake/)
  // The file moves and can no longer be read: the built-in /bake adapter draws, not the last one read.
  w.write('/h/adapters/repo.json', intakeAdapter('Second intake'))
  w.unreadable.add('/h/adapters/repo.json')
  await $.tool.call({ tool: 'Read', file_path: '/repo/x.ts' })
  const t = await paneText($)
  expect(t).not.toMatch(/First intake|Second intake/)
  expect(t).toMatch(/Intake/)
  // Readable again: it is read on the next event.
  w.unreadable.delete('/h/adapters/repo.json')
  await $.tool.call({ tool: 'Read', file_path: '/repo/x.ts' })
  expect(await paneText($)).toMatch(/Second intake/)
})

test('A26 the floor lists interactive tasks until they end, with stage, holding session and waiting; one 10 s timer', async ($: any, on: any) => {
  const w = world(on)
  seedTask(w, 'repo', B)
  w.append(record('repo', 'T1'), stageLine(B, 'implement'))
  // An old interactive task with no end is still listed.
  const old = record('repo', 'T2')
  w.write(old, JSON.stringify({ type: 'created', at: 1, mode: 'interactive', title: 'Old work', project: 'repo' }) + '\n')
  w.append(old, { type: 'bound', session_id: A })
  w.append(old, stageLine(A, 'spec-review', { waiting: true }))
  // An ended interactive task is not.
  const done = record('repo', 'T3')
  w.append(done, { type: 'created', mode: 'interactive', title: 'Done work', project: 'repo' })
  w.append(done, { type: 'ended', reason: 'abandoned' })
  // An unattended task: queue request, status, stage line from its session.
  w.write('/h/repo/queue/T4.json', JSON.stringify({ title: 'Bot work' }))
  w.write('/h/repo/tasks/T4/status.json', JSON.stringify({ status: 'running' }))
  w.append(record('repo', 'T4'), { type: 'started', session_id: 'cccc3333' })
  w.append(record('repo', 'T4'), stageLine('cccc3333', 'verify'))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.command.run({ command: 'bake-floor', args: '' })
  expect(w.everies).toBe(1)
  let t = await paneText($)
  expect(t).toMatch(/● Implementation · Fix login\n {4}Design first · step 8 of 12 · repo\/T1 · session bbbb2222 · manual/)
  expect(t).toMatch(/⏸ Your turn: Spec review · Old work\n {4}Design first · step 5 of 12 · repo\/T2 · session aaaa1111 · manual/)
  expect(t).not.toMatch(/T3/)
  expect(t).toMatch(/● Verification · Bot work\n {4}Design first · step 10 of 12 · repo\/T4 · running · unattended/)
  // A line appended to one record changes only that file's mtime; the next 10 s round redraws.
  w.append(record('repo', 'T1'), stageLine(B, 'verify'))
  const before = w.invalidations
  w.tick()
  await new Promise((r) => setTimeout(r, 20))
  expect(w.invalidations).toBeGreaterThan(before)
  t = await paneText($)
  expect(t).toMatch(/● Verification · Fix login\n {4}Design first · step 10 of 12 · repo\/T1 · session bbbb2222 · manual/)
  expect(w.everies).toBe(2)
})

test('A-7 (A117) the floor draws two summary lines per task, stopped and waiting tasks first across projects; one 10 s timer', async ($: any, on: any) => {
  const w = world(on)
  // Project "other" has an adapter (its own graph, specs_dir in the repo named by project.json).
  w.write('/h/adapters/other.json', JSON.stringify({
    project: 'other',
    match: { remote: 'github.com/acme/other' },
    status: 'approved',
    stage_map: [],
    specs_dir: 'docs/specs',
    graph: { nodes: [{ id: 'intake', label: 'Intake' }, { id: 'implement', label: 'Build' }, { id: 'verify', label: 'Check' }], routes: [] },
  }))
  w.write('/h/other/project.json', JSON.stringify({ repo: '/work/other' }))
  const OTHER_SPEC = '/work/other/docs/specs/S-other/spec.md'
  w.write(OTHER_SPEC, '# Other spec title\n\n## 1. Problem\n')
  w.write('/h/repo/specs/S-repo/spec.md', '# Repo spec title\n')
  // repo (no adapter): an old running task with task files, then a waiting one with a spec.
  const t1 = record('repo', 'T1')
  w.append(t1, { type: 'created', mode: 'interactive', title: 'Fix login', project: 'repo' })
  w.append(t1, { type: 'bound', session_id: B })
  w.append(t1, stageLine(B, 'implement'))
  w.append(t1, { type: 'task-files', total: 4, done: '1-a.md' })
  const t2 = record('repo', 'T2')
  w.append(t2, { type: 'created', mode: 'interactive', title: 'Ask work', project: 'repo' })
  w.append(t2, { type: 'bound', session_id: A })
  w.append(t2, { type: 'spec', spec_id: 'S-repo' })
  w.append(t2, stageLine(A, 'spec-review', { waiting: true }))
  // other: a stopped task with a spec, then the most recent plain task.
  const t5 = record('other', 'T5')
  w.append(t5, { type: 'created', mode: 'interactive', title: 'Stop work', project: 'other' })
  w.append(t5, { type: 'spec', spec_id: 'S-other' })
  w.append(t5, stageLine('dddd4444', 'implement', { waiting: true, blocked: 'Review stopped' }))
  const t6 = record('other', 'T6')
  w.append(t6, { type: 'created', mode: 'interactive', title: 'Recent work', project: 'other' })
  w.append(t6, stageLine('eeee5555', 'verify'))
  // A task whose spec.md is missing is titled by its spec id.
  const t7 = record('other', 'T7')
  w.write(t7, JSON.stringify({ type: 'created', at: 1, mode: 'interactive', title: 'Lost spec', project: 'other' }) + '\n')
  w.append(t7, { type: 'spec', spec_id: 'S-gone' })
  w.write(t7, w.files.get(t7)!.replace(/"at":\d+/g, '"at":1'))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.command.run({ command: 'bake-floor', args: '' })
  expect(w.everies).toBe(1)
  const t = await paneText($)
  expect(t).toMatch(/⏸ Your turn: Build stopped · Other spec title\n {4}design-first · step 2 of 3 · other\/T5 · manual/)
  expect(t).toMatch(/⏸ Your turn: Spec review · Repo spec title\n {4}Design first · step 5 of 12 · repo\/T2 · session aaaa1111 · manual/)
  expect(t).toMatch(/● Check · Recent work\n {4}design-first · step 3 of 3 · other\/T6 · manual/)
  expect(t).toMatch(/● Implementation · Fix login\n {4}Design first · step 8 of 12 · tasks 1 of 4 · repo\/T1 · session bbbb2222 · manual/)
  expect(t).toMatch(/○ Not started · S-gone\n {4}other\/T7 · manual/)
  const at = (s: string) => t.indexOf(s)
  expect(at('other/T5')).toBeLessThan(at('repo/T2'))
  expect(at('repo/T2')).toBeLessThan(at('other/T6'))
  expect(at('other/T6')).toBeLessThan(at('repo/T1'))
  expect(at('repo/T1')).toBeLessThan(at('other/T7'))
  // A spec.md edit alone does not redraw (A26), and an unchanged spec.md is not read again.
  const reads = () => w.log.filter((l) => l === 'read ' + OTHER_SPEC).length
  expect(reads()).toBe(1)
  const before = w.invalidations
  w.tick()
  await new Promise((r) => setTimeout(r, 20))
  expect(reads()).toBe(1)
  w.write(OTHER_SPEC, '# Renamed\n')
  w.tick()
  await new Promise((r) => setTimeout(r, 20))
  expect(w.invalidations).toBe(before)
  expect(w.everies).toBe(3)
  // The next change elsewhere redraws with the new title.
  w.append(t6, stageLine('eeee5555', 'verify', { actor: 'x' }))
  w.tick()
  await new Promise((r) => setTimeout(r, 20))
  expect(w.invalidations).toBeGreaterThan(before)
  expect(await paneText($)).toMatch(/Build stopped · Renamed/)
})

test('A49 (D53) a bound pane lists the task resources: PR link and path copy buttons on Desktop, file links in the terminal', async ($: any, on: any) => {
  const w = world(on)
  seedTask(w)
  const p = record('repo', 'T1')
  w.append(p, { type: 'spec', spec_id: '2026-10-27-login' })
  w.append(p, { type: 'pr', url: 'https://github.com/acme/repo/pull/5' })
  w.write(stateFile('repo', A), JSON.stringify({ task_id: 'T1' }))
  // The spec file is there, so its name opens it and the terminal links it (spec 2026-11-24-pane-workflow-docs D7, D14).
  w.write('/h/repo/specs/2026-10-27-login/spec.md', '# Login\n')
  const copied: string[] = []
  on('ui.copy', (_$: any, e: any) => {
    copied.push(e.text)
    return { value: { isCopied: true } }
  })
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  expect(await desk.find({ type: 'Svg' })).toBeDefined()
  const pr = await desk.find({ type: 'Link', text: /Pull request/ })
  expect(pr?.props?.href).toBe('https://github.com/acme/repo/pull/5')
  expect(await desk.find({ type: 'Button', text: /Spec/ })).toBeDefined()
  await desk.press({ key: 'resource-1' })
  expect(w.log.filter((l) => l.startsWith('run open'))).toEqual(['run open /h/repo/specs/2026-10-27-login/spec.md'])
  await desk.press({ key: 'copy-1' })
  expect(copied).toEqual(['/h/repo/specs/2026-10-27-login/spec.md'])
  expect(String((await desk.find({ type: 'Svg' }))?.props?.alt ?? '')).toMatch(/Files: Task record, Spec, Brief, Breakdown, Tasks, Research, Pull request/)
  await desk.unmount()
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  const spec = await term.find({ type: 'Link', text: /Spec/ })
  expect(spec?.props?.href).toBe('file:///h/repo/specs/2026-10-27-login/spec.md')
  await term.unmount()
})

test('A49 (D52) after the task ended, a stage change in this session draws this session, not the frozen record', async ($: any, on: any) => {
  const w = world(on)
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  // The hook wrote the record by the time the result is read.
  const p = record('repo', 'T1')
  w.append(p, { type: 'created', mode: 'interactive', title: 'Fix login', project: 'repo' })
  w.append(p, { type: 'bound', session_id: A })
  w.out.set('bake task new "Fix login"', 'task: T1\n')
  await $.tool.call({ tool: 'Bash', command: 'bake task new "Fix login"' })
  await $.tool.call({ tool: 'Bash', command: 'bake stage handoff' })
  w.append(p, stageLine(A, 'handoff', { route: 'direct', waiting: true }))
  w.append(p, { type: 'ended', reason: 'pr', pr: 'https://github.com/acme/repo/pull/5' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(await paneText($)).toMatch(/Fix login · .*PR opened/)
  await $.tool.call({ tool: 'Edit', file_path: '/repo/src/login.ts' })
  const t = await paneText($)
  expect(t).toMatch(/● \w+ is writing code/)
  expect(t).toMatch(/Again after Handoff/)
  expect(t).toMatch(/Fix login · .*PR opened/)
})

// D54: a task with a spec, a pushed branch and a PR. Resources (spec 2026-11-24-pane-workflow-docs D4): 0 Task record,
// 1 Spec, 2 Brief, 3 Breakdown, 4 Tasks, 5 Research, 6 Branch, 7 Pull request. Only the record folder is there unless
// a test writes more; a missing path only copies (D7).
const SPEC_ID = '2026-10-27-login'
const SPEC_MD = `/h/repo/specs/${SPEC_ID}/spec.md`

function seedSpecTask(w: World): void {
  seedTask(w)
  const p = record('repo', 'T1')
  w.append(p, { type: 'spec', spec_id: SPEC_ID })
  w.append(p, { type: 'pushed', branch: 'feat/login' })
  w.append(p, { type: 'pr', url: 'https://github.com/acme/repo/pull/5' })
  w.write(stateFile('repo', A), JSON.stringify({ task_id: 'T1' }))
}

function copyAnswer(on: any, answer: (text: string) => unknown): string[] {
  const copied: string[] = []
  on('ui.copy', (_$: any, e: any) => {
    copied.push(e.text)
    return answer(e.text)
  })
  return copied
}

test('A-2 (D54) pressing a Desktop resource copies the absolute path and toasts the result', async ($: any, on: any) => {
  const w = world(on)
  seedSpecTask(w)
  const copied = copyAnswer(on, () => ({ value: { isCopied: true } }))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  await desk.press({ key: 'resource-1' })
  expect(copied).toEqual([SPEC_MD])
  expect(w.toasts).toEqual([`Copied Spec path: ${SPEC_MD}`])
  await desk.press({ key: 'resource-6' })
  expect(w.toasts[1]).toBe('Copied Branch feat/login')
  await desk.unmount()
})

test('A-3 (D54) a refused or failed copy toasts why, and the press still ends', async ($: any, on: any) => {
  const w = world(on)
  seedSpecTask(w)
  let answer: unknown = { value: { isCopied: false, reason: 'no-clipboard' } }
  copyAnswer(on, () => answer)
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  await desk.press({ key: 'resource-1' })
  expect(w.toasts).toEqual([`Could not copy (no-clipboard). Spec: ${SPEC_MD}`])
  answer = { deny: 'no' }
  await desk.press({ key: 'resource-1' })
  expect(w.toasts[1]).toBe(`Could not copy (error). Spec: ${SPEC_MD}`)
  await desk.unmount()
  // The pane still draws after both presses.
  expect(await paneText($)).toMatch(/(^|\n)Fix login( · |\n|$)/)
})

test('A-4 (D54) Desktop resources are spaced round chips; copy-<i> does what resource-<i> does; the terminal list is unchanged', async ($: any, on: any) => {
  const w = world(on)
  seedSpecTask(w)
  // The spec file is there, so the terminal links it (spec 2026-11-24-pane-workflow-docs D7).
  w.write(SPEC_MD, '# Login\n')
  const copied = copyAnswer(on, () => ({ value: { isCopied: true } }))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  const tree: any = await desk.drawn()
  const boxes: any[] = []
  const walk = (n: any): void => {
    if (!n || typeof n !== 'object') return
    if (n.type === 'Box') boxes.push(n)
    for (const c of n.props?.children ?? n.children ?? []) walk(c)
  }
  walk(tree)
  const group = boxes.find((b) => b.props?.marginTop === 'md' && b.props?.flexDirection === 'column')
  expect(group).toBeDefined()
  // A list: one chip per line, each as wide as the pane (the person asked for a list, A61).
  const list = boxes.find((b) => b.props?.key === 'files-list')
  expect(list?.props?.flexDirection).toBe('column')
  expect(list?.props?.gap).toBe('xs')
  expect(list?.props?.alignItems).toBe('stretch')
  // The list never wraps into a grid. D128 D9: inside a chip the actions go under the name when it is narrow.
  expect(boxes.filter((b) => !String(b.props?.key ?? '').startsWith('chip-')).some((b) => b.props?.flexWrap === 'wrap')).toBe(false)
  for (let i = 0; i < 8; i++) {
    const chip = boxes.find((b) => b.props?.key === `chip-${i}`)
    expect(chip?.props?.flexWrap).toBe('wrap')
    expect(chip?.props?.borderStyle).toBe('round')
    expect(chip?.hover?.borderColor).toBeDefined()
    // A flat chip: one row high, so the badge is a coloured Text, not a bordered Box (A61 on Desktop).
    expect(chip?.props?.paddingY).toBe(0)
    // A dim border vanished on a dark Desktop theme; gray stays visible at rest (A61).
    expect(chip?.props?.borderColor).toBe('gray')
    expect(chip?.props?.borderDimColor).toBeUndefined()
    expect((chip?.props?.children ?? []).some((c: any) => c?.type === 'Box' && c.props?.borderStyle)).toBe(false)
  }
  const badge = await desk.find({ type: 'Text', text: 'MD' })
  expect(badge?.props?.color).toBe('magenta')
  expect(badge?.props?.weight).toBe('semibold')
  expect(await desk.find({ type: 'Text', text: 'GIT' })).toBeDefined()
  const name = await desk.find({ key: 'resource-1' })
  expect(name?.type).toBe('Button')
  expect(name?.props?.plain).toBe(true)
  expect(name?.text).toBe('Spec')
  // A Link carries no key on the surface, so the PR name is found by its text.
  const pr = await desk.find({ type: 'Link', text: 'Pull request' })
  expect(pr?.props?.href).toBe('https://github.com/acme/repo/pull/5')
  expect(await desk.find({ type: 'Button', text: 'Pull request' })).toBeUndefined()
  // D128 D9: no action waits for a hover; the chip's hover only colours its border.
  expect(boxes.some((b) => b.props?.display === 'none')).toBe(false)
  await desk.press({ key: 'copy-1' })
  expect(copied).toEqual([SPEC_MD])
  expect(w.toasts).toEqual([`Copied Spec path: ${SPEC_MD}`])
  await desk.press({ key: 'copy-7' })
  expect(copied[1]).toBe('https://github.com/acme/repo/pull/5')
  expect(w.toasts[1]).toBe('Copied Pull request link: https://github.com/acme/repo/pull/5')
  await desk.unmount()
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect((await term.find({ type: 'Link', text: /Spec/ }))?.props?.href).toBe('file://' + SPEC_MD)
  expect(await term.find({ key: 'chip-0' })).toBeUndefined()
  await term.press({ key: 'resource-6' })
  expect(w.toasts[2]).toBe('Copied Branch feat/login')
  await term.unmount()
})

test('A-7 (D54, D128 D4) the spec title is no line of its own: the context line names the task', async ($: any, on: any) => {
  const w = world(on)
  seedSpecTask(w)
  w.write(SPEC_MD, '# Login   fix\n\n## 1. Problem\n')
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const t = await paneText($)
  expect(t).toMatch(/(^|\n)Fix login · /)
  expect(t).not.toMatch(/Spec: /)
  w.remove(SPEC_MD)
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'answer' })
  expect(await paneText($)).toMatch(/(^|\n)Fix login · /)
})

test('A-7 (D54) a bound task without a spec draws no spec line', async ($: any, on: any) => {
  const w = world(on)
  seedTask(w)
  w.write(stateFile('repo', A), JSON.stringify({ task_id: 'T1' }))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const t = await paneText($)
  expect(t).toMatch(/(^|\n)Fix login( · |\n|$)/)
  expect(t).not.toMatch(/Spec:/)
  expect(w.log.filter((l) => l.includes('/specs/')).length).toBe(0)
})

test('A-8 (D54) spec.md is read again only when its mtime moves', async ($: any, on: any) => {
  const w = world(on)
  seedSpecTask(w)
  w.write(SPEC_MD, '# First title\n')
  await $.session.start({ source: 'resume', cwd: '/repo' })
  for (const id of ['t1', 't2', 't3']) await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: id, reason: 'answer' })
  await $.command.run({ command: 'bake-pane', args: '' })
  const reads = () => w.log.filter((l) => l === 'read ' + SPEC_MD).length
  expect(reads()).toBe(1)
  w.write(SPEC_MD, '# Second title\n')
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't4', reason: 'answer' })
  expect(reads()).toBe(2)
})

test('A-9 (D54) an unbound session never stats or reads specs/', async ($: any, on: any) => {
  const w = world(on)
  seedSpecTask(w)
  w.write(SPEC_MD, '# Title\n')
  w.write(stateFile('repo', A), JSON.stringify({ task_id: null }))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(w.log.filter((l) => l.includes('/specs/')).length).toBe(0)
  await $.command.run({ command: 'bake-pane', args: '' })
  expect(await paneText($)).not.toMatch(/Spec:/)
  // D73: /bake-pane's pick list reads only the listed tasks' spec file for their titles: spec.html first, then
  // spec.md (main:D119).
  expect(w.log.filter((l) => l.includes('/specs/'))).toEqual(['read ' + SPEC_MD.replace(/\.md$/, '.html'), 'read ' + SPEC_MD])
})

test('A-10 (D54) /bake-pane and /bake-floor answer one line: opened, waiting for room, or could not open', async ($: any, on: any) => {
  const w = world(on)
  seedTask(w, 'repo', B)
  w.write('/h/repo/inbox/i1.json', JSON.stringify({ kind: 'question', blocking: false, title: 'Q' }))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  expect((await $.command.run({ command: 'bake-pane', args: '' }))?.text).toBe('bake pane opened')
  expect((await $.command.run({ command: 'bake-floor', args: '' }))?.text).toBe('bake floor opened: 1 tasks, 1 inbox items')
  w.open = () => ({ value: { isPlaced: false, reason: 'narrow' } })
  expect((await $.command.run({ command: 'bake-pane', args: '' }))?.text).toBe('bake pane is waiting for room (narrow)')
  expect((await $.command.run({ command: 'bake-floor', args: '' }))?.text).toBe('bake floor is waiting for room (narrow)')
  w.open = () => ({ deny: 'refused\nmore' })
  expect(String((await $.command.run({ command: 'bake-pane', args: '' }))?.text)).toMatch(/^bake pane could not open: [^\n]*$/)
  expect(String((await $.command.run({ command: 'bake-floor', args: '' }))?.text)).toMatch(/^bake floor could not open: [^\n]*$/)
})

// D73 (spec 2026-11-11-multi-spec-progress): the /bake-pane pick list and the picked task view.
const C = 'cccc3333-session-C'

function seedOthers(w: World): void {
  const t1 = record('repo', 'T1')
  w.append(t1, { type: 'created', mode: 'interactive', title: 'Ask spec', project: 'repo' })
  w.append(t1, { type: 'bound', session_id: B })
  w.append(t1, stageLine(B, 'spec-review', { waiting: true }))
  const t2 = record('repo', 'T2')
  w.append(t2, { type: 'created', mode: 'interactive', title: 'Build pane', project: 'repo' })
  w.append(t2, { type: 'bound', session_id: C })
  w.append(t2, stageLine(C, 'implement'))
  w.append(t2, { type: 'task-files', total: 4, done: '1-a.md' })
  const t3 = record('repo', 'T3')
  w.append(t3, { type: 'created', mode: 'interactive', title: 'Old work', project: 'repo' })
  w.append(t3, { type: 'ended', reason: 'abandoned' })
}

const listsTasks = (w: World) => w.log.filter((l) => l === 'list /h/repo/tasks').length

test('A118 the pick list is read only on /bake-pane: other open tasks, my turn first, never re-read on own events', async ($: any, on: any) => {
  const w = world(on)
  seedOthers(w)
  const t0 = record('repo', 'T0')
  w.append(t0, { type: 'created', mode: 'interactive', title: 'Mine', project: 'repo' })
  w.append(t0, { type: 'bound', session_id: A })
  w.append(t0, stageLine(A, 'verify'))
  w.write(stateFile('repo', A), JSON.stringify({ task_id: 'T0' }))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  // Before /bake-pane: no listing of tasks/ and no other record read.
  expect(listsTasks(w)).toBe(0)
  expect(w.log.some((l) => l.includes('/tasks/T1/') || l.includes('/tasks/T2/'))).toBe(false)
  expect(await paneText($)).not.toMatch(/Other open tasks/)
  await $.command.run({ command: 'bake-pane', args: '' })
  expect(listsTasks(w)).toBe(1)
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect(await term.find({ type: 'Text', text: /^Other open tasks · read \d\d:\d\d$/ })).toBeDefined()
  expect(await term.find({ key: 'pick-0', text: /⏸ Your turn: Spec review · Ask spec/ })).toBeDefined()
  expect(await term.find({ key: 'pick-1', text: /● Implementation · Build pane/ })).toBeDefined()
  expect(await term.find({ type: 'Text', text: /tasks 1 of 4 · T2 · session cccc3333/ })).toBeDefined()
  // This session's own task and the ended task are not listed.
  expect(await term.find({ key: 'pick-2' })).toBeUndefined()
  await term.unmount()
  // Own events never read the list again.
  w.append(record('repo', 'T2'), stageLine(C, 'verify'))
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'answer' })
  expect(listsTasks(w)).toBe(1)
  // The floor does not draw the pick list.
  await $.command.run({ command: 'bake-floor', args: '' })
  expect(await paneText($)).not.toMatch(/Other open tasks/)
})

test('A118 /bake-pane with no other open task says so', async ($: any, on: any) => {
  const w = world(on)
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  await $.command.run({ command: 'bake-pane', args: '' })
  expect(await paneText($)).toMatch(/No other open tasks/)
  expect(w.everies).toBe(0)
})

test('A119 picking draws that task view only, writes nothing, keeps the binding; back returns', async ($: any, on: any) => {
  const w = world(on)
  seedOthers(w)
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  await $.tool.call({ tool: 'Bash', command: 'bake stage triage' })
  await $.command.run({ command: 'bake-pane', args: '' })
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  await term.press({ key: 'pick-0' })
  await term.unmount()
  let t = await paneText($)
  expect(t).toMatch(/Your turn: Answer in the session that holds this task/)
  expect(t).toMatch(/ · view only/)
  expect(t).toMatch(/(^|\n)Ask spec( · |\n|$)/)
  expect(t).not.toMatch(/Other open tasks/)
  expect(w.log.filter((l) => l.startsWith('write ') && !l.endsWith('/render.log'))).toEqual([])
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  expect(await desk.find({ key: 'pick-back' })).toBeDefined()
  await desk.press({ key: 'pick-back' })
  await desk.unmount()
  t = await paneText($)
  // Back on this session: its own stage, no task line (it is still unbound), and the list again.
  expect(t).toMatch(/● \w+ is choosing how/)
  expect(t).not.toMatch(/Task:/)
  expect(t).toMatch(/Other open tasks/)
})

test('A120 a picked task redraws only on this session\'s own events and only when its record moved', async ($: any, on: any) => {
  const w = world(on)
  seedOthers(w)
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  await $.command.run({ command: 'bake-pane', args: '' })
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  await term.press({ key: 'pick-0' })
  await term.unmount()
  // Session B moves on; nothing happens here yet.
  w.append(record('repo', 'T1'), stageLine(B, 'slice', { done: ['intake', 'triage', 'spec', 'spec-review'] }))
  const before = w.invalidations
  expect(await paneText($)).toMatch(/Spec review/)
  expect(w.invalidations).toBe(before)
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(w.invalidations).toBeGreaterThan(before)
  expect(await paneText($)).toMatch(/● \w+ is splitting the work/)
  const reads = w.log.filter((l) => l === 'read ' + record('repo', 'T1')).length
  const after = w.invalidations
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'answer' })
  expect(w.log.filter((l) => l === 'read ' + record('repo', 'T1')).length).toBe(reads)
  expect(w.invalidations).toBe(after)
  expect(w.everies).toBe(0)
})

test('A121 a picked task that is archived, then bound here', async ($: any, on: any) => {
  const w = world(on)
  seedOthers(w)
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  await $.command.run({ command: 'bake-pane', args: '' })
  let term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  await term.press({ key: 'pick-1' })
  await term.unmount()
  expect(await paneText($)).toMatch(/(^|\n)Build pane( · |\n|$)/)
  // Archived: the folder is gone. The last picture stays, marked archived, and it is not read again.
  w.remove('/h/repo/tasks/T2')
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(await paneText($)).toMatch(/archived/)
  const looks = w.log.filter((l) => l.includes('/tasks/T2')).length
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'answer' })
  expect(w.log.filter((l) => l.includes('/tasks/T2')).length).toBe(looks)
  // Picking T1, then binding it here: the view is this session's own again (the bound task).
  await $.command.run({ command: 'bake-pane', args: '' })
  term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  await term.press({ key: 'pick-0' })
  await term.unmount()
  expect(await paneText($)).toMatch(/view only/)
  w.out.set('bake task bind T1', 'task: T1\nstage: spec-review')
  await $.tool.call({ tool: 'Bash', command: 'bake task bind T1' })
  const t = await paneText($)
  expect(t).not.toMatch(/view only/)
  expect(t).toMatch(/(^|\n)Ask spec( · |\n|$)/)
  // Closing the pane (ui.close forgets the pick) is not covered: the test harness has no way to raise ui.close.
})

// Review 2026-11-12 (blocking): pane and floor find spec files through the adapter layout (specLocation), so a flat
// layout shows its own spec file and task folder, and a moved adapter shows the same paths as before.
test('spec 2026-11-12 D9: pane and floor follow a flat layout', async ($: any, on: any) => {
  const w = world(on)
  const graph = { nodes: [{ id: 'intake', label: 'Intake' }, { id: 'implement', label: 'Build' }], routes: [] }
  w.write('/h/adapters/repo.json', JSON.stringify({ project: 'repo', match: { remote: 'github.com/acme/repo' }, status: 'approved', stage_map: [], graph, layout: { spec: 'docs/design/specs/{id}.md', tasks: '.tasks/{id}/vs-{n}-{slug}.md' } }))
  w.write('/h/adapters/flat.json', JSON.stringify({ project: 'flat', match: { remote: 'github.com/acme/flat' }, status: 'approved', stage_map: [], graph, layout: { spec: 'docs/design/specs/{id}.md' } }))
  w.write('/h/flat/project.json', JSON.stringify({ repo: '/work/flat' }))
  w.write('/work/flat/docs/design/specs/2026-11-12-flat.md', '# Flat spec title\n')
  const t9 = record('flat', 'T9')
  w.append(t9, { type: 'created', mode: 'interactive', title: 'Flat work', project: 'flat' })
  w.append(t9, { type: 'spec', spec_id: '2026-11-12-flat' })
  w.append(t9, stageLine('ffff6666', 'implement'))
  seedSpecTask(w)
  // The flat layout's spec file and task folder are there, so the terminal links them (spec 2026-11-24-pane-workflow-docs D7).
  w.write(`/repo/docs/design/specs/${SPEC_ID}.md`, '# Login\n')
  w.write(`/repo/.tasks/${SPEC_ID}/vs-1-login.md`, '# Login\n')
  await $.session.start({ source: 'startup', cwd: '/repo' })
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect((await term.find({ type: 'Link', text: /Spec/ }))?.props?.href).toBe(`file:///repo/docs/design/specs/${SPEC_ID}.md`)
  expect((await term.find({ type: 'Link', text: /Tasks/ }))?.props?.href).toBe(`file:///repo/.tasks/${SPEC_ID}`)
  await term.unmount()
  await $.command.run({ command: 'bake-floor', args: '' })
  expect(await paneText($)).toMatch(/Flat spec title/)
})

// D109, D110: the floor answers in place: an item opens its plan, a choice runs bake and the floor is read again.
const GATE_ITEM = { id: 'gate-1', project: 'repo', task_id: null, kind: 'gate', blocking: true, title: 'Approve the spec?', body: 'Approve the spec?\n  - Revise\n  - Approve (Recommended)', questions: [{ question: 'Approve the spec?', options: ['Revise', 'Approve (Recommended)'] }], created_at: '2026-11-20T00:00:00Z', created_by: 't' }

test('D109 a floor item opens its plan; a choice runs bake answer, toasts and reads the floor again', async ($: any, on: any) => {
  const w = world(on)
  w.write('/h/repo/inbox/gate-1.json', JSON.stringify(GATE_ITEM))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.command.run({ command: 'bake-floor', args: '' })
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  await desk.press({ key: 'item-repo/gate-1' })
  await desk.redraw()
  const texts = (await desk.findAll({ type: 'Text' })).map((f: any) => f.text).join('\n')
  expect(texts).toMatch(/Recommended: Approve \(Recommended\) · The run marked this option recommended\./)
  const lists = w.log.filter((l) => l === 'list /h').length
  await desk.press({ key: 'choice-repo/gate-1-0-1' })
  await desk.redraw()
  expect(w.log).toContain('run answer gate-1 --project repo --choice Approve the spec?=Approve (Recommended)')
  expect(w.toasts.at(-1)).toBe('answered')
  expect(w.log.filter((l) => l === 'list /h').length).toBeGreaterThan(lists)
  await desk.unmount()
})

test('D110 on a phone a choice waits for Confirm on the Mac; Mac-only actions are not drawn', async ($: any, on: any) => {
  const w = world(on)
  w.write('/h/repo/inbox/gate-1.json', JSON.stringify(GATE_ITEM))
  w.write('/h/repo/inbox/interactive-1.json', JSON.stringify({ ...GATE_ITEM, id: 'interactive-1', kind: 'interactive', task_id: 'T9', questions: undefined, title: 'needs a person', body: 'Continue with: bake open T9' }))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.command.run({ command: 'bake-floor', args: '' })
  const phone = await $.ui.mount({ plugin: 'bake', surface: 'mobile', ...PANE })
  await phone.press({ key: 'item-repo/gate-1' })
  await phone.redraw()
  await phone.press({ key: 'choice-repo/gate-1-0-1' })
  await phone.redraw()
  expect(w.log.some((l) => l.startsWith('run '))).toBe(false)
  expect(await phone.find({ key: 'confirm-repo/gate-1' })).toBeDefined()
  await phone.press({ key: 'confirm-repo/gate-1' })
  await phone.redraw()
  expect(w.log).toContain('run answer gate-1 --project repo --choice Approve the spec?=Approve (Recommended)')
  await phone.press({ key: 'item-repo/interactive-1' })
  await phone.redraw()
  expect(await phone.find({ key: 'action-repo/interactive-1-0' })).toBeUndefined()
  await phone.unmount()
  // The same opened item on the Mac's own screen offers Open in Terminal.
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  expect(await desk.find({ key: 'action-repo/interactive-1-0' })).toBeDefined()
  await desk.unmount()
})

test('D109 a task row opens that task, from another project too, with a way back to the floor', async ($: any, on: any) => {
  const w = world(on)
  const t = record('other', 'T5')
  w.append(t, { type: 'created', mode: 'interactive', title: 'Other work', project: 'other' })
  w.append(t, { type: 'bound', session_id: 'dddd4444' })
  w.append(t, stageLine('dddd4444', 'implement'))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.command.run({ command: 'bake-floor', args: '' })
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  await term.press({ key: 'task-other/T5' })
  await term.redraw()
  const shown = (await term.findAll({ type: 'Text' })).map((f: any) => f.text).join('\n')
  expect(shown).toMatch(/(^|\n)Other work( · |\n|$)/)
  expect(await term.find({ key: 'floor-back' })).toBeDefined()
  await term.press({ key: 'floor-back' })
  await term.redraw()
  const back = (await term.findAll({ type: 'Text' })).map((f: any) => f.text).join('\n')
  expect(back).toMatch(/factory floor/)
  await term.unmount()
})

// D112: a local path opens in its default application or in Finder on the Mac's own screens; a phone draws neither.
test('D112 Open and Reveal run open on the Mac; a phone draws neither', async ($: any, on: any) => {
  const w = world(on)
  seedTask(w)
  w.append(record('repo', 'T1'), { type: 'spec', spec_id: '2026-10-27-login' })
  w.write(stateFile('repo', A), JSON.stringify({ task_id: 'T1' }))
  // A missing spec only copies (spec 2026-11-24-pane-workflow-docs D7), so the spec file is there.
  w.write('/h/repo/specs/2026-10-27-login/spec.md', '# Login\n')
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  await desk.press({ key: 'open-1' })
  await desk.press({ key: 'reveal-1' })
  expect(w.log.filter((l) => l.startsWith('run open'))).toEqual(['run open /h/repo/specs/2026-10-27-login/spec.md', 'run open -R /h/repo/specs/2026-10-27-login/spec.md'])
  expect(w.toasts.slice(-2)).toEqual(['Opened Spec', 'Showed Spec in Finder'])
  await desk.unmount()
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect(await term.find({ key: 'open-1' })).toBeDefined()
  await term.unmount()
  const phone = await $.ui.mount({ plugin: 'bake', surface: 'mobile', ...PANE })
  expect(await phone.find({ key: 'open-1' })).toBeUndefined()
  expect(await phone.find({ key: 'reveal-1' })).toBeUndefined()
  await phone.unmount()
})

// spec 2026-11-24-pane-workflow-docs D6, D14, F7, F8, I6 (A5, A6, A17): a file opens in its default application and
// reveals in Finder, a folder only shows in Finder, a name press is the item's primary action, and a phone only copies.
test('spec 2026-11-24-pane-workflow-docs A5 A6 A17: Open, Reveal and Show in Finder; the name press is the primary action; a phone copies', async ($: any, on: any) => {
  const w = world(on)
  seedSpecTask(w)
  w.write(SPEC_MD, '# Login\n')
  const copied = copyAnswer(on, () => ({ value: { isCopied: true } }))
  const RECORD_DIR = '/h/repo/tasks/T1'
  const runs = () => w.log.filter((l) => l.startsWith('run open'))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  // A file (1 Spec) has Open and Reveal; a folder (0 Task record) has Show in Finder only; a missing path (2 Brief) none.
  expect((await desk.find({ key: 'open-1' }))?.text).toBe('Open')
  expect((await desk.find({ key: 'reveal-1' }))?.text).toBe('Show in Finder')
  expect(await desk.find({ key: 'finder-1' })).toBeUndefined()
  expect((await desk.find({ key: 'finder-0' }))?.text).toBe('Show in Finder')
  expect(await desk.find({ key: 'open-0' })).toBeUndefined()
  expect(await desk.find({ key: 'reveal-0' })).toBeUndefined()
  for (const k of ['open-2', 'reveal-2', 'finder-2']) expect(await desk.find({ key: k })).toBeUndefined()
  // D128 D9: the actions carry words and are drawn without a hover.
  expect((await desk.find({ key: 'copy-1' }))?.text).toBe('Copy path')
  await desk.press({ key: 'open-1' })
  await desk.press({ key: 'reveal-1' })
  await desk.press({ key: 'finder-0' })
  expect(runs()).toEqual([`run open ${SPEC_MD}`, `run open -R ${SPEC_MD}`, `run open ${RECORD_DIR}`])
  expect(w.toasts).toEqual(['Opened Spec', 'Showed Spec in Finder', 'Showed Task record in Finder'])
  // The name press: a file opens, a folder shows in Finder, a branch copies, a missing path copies, a PR is a Link.
  await desk.press({ key: 'resource-1' })
  await desk.press({ key: 'resource-0' })
  expect(runs().slice(3)).toEqual([`run open ${SPEC_MD}`, `run open ${RECORD_DIR}`])
  expect(w.toasts.slice(3)).toEqual(['Opened Spec', 'Showed Task record in Finder'])
  await desk.press({ key: 'resource-6' })
  await desk.press({ key: 'resource-2' })
  expect(copied).toEqual(['feat/login', `/h/repo/specs/${SPEC_ID}/brief.md`])
  expect(runs().length).toBe(5)
  expect((await desk.find({ type: 'Link', text: 'Pull request' }))?.props?.href).toBe('https://github.com/acme/repo/pull/5')
  // F7: a failed open toasts its first error line; the pane still draws.
  w.openAnswer = () => ({ value: { exitCode: 1, stdout: '', stderr: 'LSOpenURLsWithRole() failed\nmore' } })
  await desk.press({ key: 'open-1' })
  expect(w.toasts.at(-1)).toBe('Could not open Spec (LSOpenURLsWithRole() failed)')
  w.openAnswer = () => ({ deny: 'no open' })
  await desk.press({ key: 'finder-0' })
  expect(w.toasts.at(-1)).toMatch(/^Could not open Task record \(.+\)$/)
  await desk.unmount()
  expect(await paneText($)).toMatch(/(^|\n)Fix login( · |\n|$)/)
  // I6, F8: a phone draws no open action, and its name press copies without running anything.
  const before = w.log.filter((l) => l.startsWith('run ')).length
  const phone = await $.ui.mount({ plugin: 'bake', surface: 'mobile', ...PANE })
  for (const k of ['open-1', 'reveal-1', 'finder-0']) expect(await phone.find({ key: k })).toBeUndefined()
  // A phone draws the text list: the name is the copy button, never a file:// Link.
  expect((await phone.find({ key: 'resource-1' }))?.type).toBe('Button')
  expect(await phone.find({ type: 'Link', text: /Spec/ })).toBeUndefined()
  await phone.press({ key: 'resource-1' })
  await phone.press({ key: 'resource-0' })
  expect(copied.slice(2)).toEqual([SPEC_MD, RECORD_DIR])
  expect(w.log.filter((l) => l.startsWith('run ')).length).toBe(before)
  await phone.unmount()
  // The terminal: the same actions as text buttons; a file:// name opens what Open opens.
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect((await term.find({ key: 'open-1' }))?.text).toBe('[Open]')
  expect((await term.find({ key: 'reveal-1' }))?.text).toBe('[Show in Finder]')
  expect((await term.find({ key: 'finder-0' }))?.text).toBe('[Show in Finder]')
  expect(await term.find({ key: 'open-0' })).toBeUndefined()
  expect((await term.find({ type: 'Link', text: /Spec/ }))?.props?.href).toBe('file://' + SPEC_MD)
  await term.unmount()
})

// spec 2026-11-24-arch-restructure F3, A8: an effect that throws becomes a failed msg. The tool call, the prompt and
// the turn go on, and the pane draws the last screen.
test('F3 a thrown ui.open or record read does not block the tool call, and the pane keeps the last screen', async ($: any, on: any) => {
  const w = world(on)
  seedTask(w)
  w.write(stateFile('repo', A), JSON.stringify({ task_id: 'T1' }))
  // Opening the pane throws on every redraw; the start goes on and the pane is drawn where it is mounted.
  w.open = () => ({ deny: 'boom' })
  await $.session.start({ source: 'resume', cwd: '/repo' })
  expect(await paneText($)).toMatch(/● \w+ is going through the spec/)
  // The record moves but cannot be read.
  w.append(record('repo', 'T1'), stageLine(A, 'implement'))
  w.unreadable.add(record('repo', 'T1'))
  expect((await $.tool.call({ tool: 'Bash', command: 'ls' }))?.result).toBe('ok')
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(await paneText($)).toMatch(/● \w+ is going through the spec/)
  // Readable again: the next own event reads it.
  w.unreadable.delete(record('repo', 'T1'))
  w.open = () => ({ value: { isPlaced: true } })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'answer' })
  expect(await paneText($)).toMatch(/● \w+ is writing code/)
})

test('review finding 1: a floor round that never ends does not hold up the tool call or the prompt', async ($: any, on: any) => {
  const w = world(on)
  seedTask(w, 'repo', B)
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.command.run({ command: 'bake-floor', args: '' })
  // The next floor round hangs on its listing of $BAKE_HOME.
  w.hang.add('/h')
  w.tick()
  await new Promise((r) => setTimeout(r, 20))
  const done = $.tool.call({ tool: 'Bash', command: 'ls' }).then(() => 'done')
  const late = new Promise((r) => setTimeout(() => r('late'), 500))
  expect(await Promise.race([done, late])).toBe('done')
})

test('I6 the floor timer runs while the floor is shown; /bake-pane stops it and a later round reads nothing', async ($: any, on: any) => {
  const w = world(on)
  seedTask(w, 'repo', B)
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.command.run({ command: 'bake-floor', args: '' })
  expect(await paneText($)).toMatch(/Fix login/)
  expect(w.everies).toBe(1)
  // /bake-pane leaves the floor: the timer stops and a later round reads nothing.
  await $.command.run({ command: 'bake-pane', args: '' })
  const lists = w.log.filter((l) => l === 'list /h').length
  w.tick()
  await new Promise((r) => setTimeout(r, 20))
  expect(w.log.filter((l) => l === 'list /h').length).toBe(lists)
})

test('A158 (D121): the pane shows the current branch under the title and follows a branch switch', async ($: any, on: any) => {
  const w = world(on)
  w.gitDir = '/repo/.git'
  w.write('/repo/.git/HEAD', 'ref: refs/heads/main\n')
  await $.session.start({ source: 'startup', cwd: '/repo' })
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  const lines = (await paneText($)).split('\n')
  expect(lines[0]).toBe('Bake · repo · bake')
  expect(lines[1]).toBe('main')
  w.write('/repo/.git/HEAD', 'ref: refs/heads/bake/html-spec\n')
  await $.tool.call({ tool: 'Bash', command: 'git switch -c bake/html-spec' })
  expect((await paneText($)).split('\n')[1]).toBe('bake/html-spec')
})

// D122 (A159): the VS Code button under the header runs `code <session folder>` on the Mac; a phone draws none.
test('A159 (D122): the VS Code button runs code on the session folder; a phone draws none', async ($: any, on: any) => {
  const w = world(on)
  seedTask(w)
  w.write(stateFile('repo', A), JSON.stringify({ task_id: 'T1' }))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  await desk.press({ key: 'vscode' })
  expect(w.log.filter((l) => l.startsWith('run code'))).toEqual(['run code /repo'])
  expect(w.toasts.at(-1)).toBe('Opened repo in VS Code')
  w.openAnswer = () => ({ deny: 'spawn code ENOENT' })
  await desk.press({ key: 'vscode' })
  expect(w.toasts.at(-1)).toMatch(/^Could not open repo/)
  await desk.unmount()
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect(await term.find({ key: 'vscode' })).toBeDefined()
  await term.unmount()
  const phone = await $.ui.mount({ plugin: 'bake', surface: 'mobile', ...PANE })
  expect(await phone.find({ key: 'vscode' })).toBeUndefined()
  await phone.unmount()
})

// D128 D8 (spec 2026-12-07-pane-one-thing A6, F2, I3): this session's own pane draws the project's waiting inbox item
// and answers it in place, as the floor does. Folders are listed when their mtime moves, on own events only.
test('D128 A6: the own pane draws the waiting inbox item; a choice runs bake answer and reads the inbox again', async ($: any, on: any) => {
  const w = world(on)
  w.write('/h/repo/inbox/gate-1.json', JSON.stringify(GATE_ITEM))
  w.write('/h/repo/inbox/note-1.json', JSON.stringify({ ...GATE_ITEM, id: 'note-1', kind: 'note', blocking: false, title: 'FYI only' }))
  w.write('/h/repo/inbox/broken.json', '{not json')
  await $.session.start({ source: 'startup', cwd: '/repo' })
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect(await term.find({ type: 'Text', text: /^Waiting for you · 1$/ })).toBeDefined()
  expect(await term.find({ type: 'Text', text: /▸ Approve the spec\?/ })).toBeDefined()
  // A non-blocking item and a file that is not JSON are not drawn.
  expect(await term.find({ type: 'Text', text: /FYI only/ })).toBeUndefined()
  await term.unmount()
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  // D128 D10: the picture is cut under the context line and the inbox sits between its halves, as in the terminal.
  const svgs = await desk.findAll({ type: 'Svg' })
  expect(svgs.length).toBe(2)
  expect(String(svgs[0].props?.alt)).toMatch(/Waiting for you · 1/)
  expect(svgs[1].props?.alt).toBe('Stages')
  await desk.press({ key: 'inbox-repo/gate-1' })
  await desk.redraw()
  expect(await desk.find({ key: 'choice-repo/gate-1-0-1' })).toBeDefined()
  const stats = w.log.filter((l) => l === 'stat /h/repo/answers').length
  await desk.press({ key: 'choice-repo/gate-1-0-1' })
  await desk.redraw()
  expect(w.log).toContain('run answer gate-1 --project repo --choice Approve the spec?=Approve (Recommended)')
  expect(w.toasts.at(-1)).toBe('answered')
  // The answer is read again at once (the session view, not a floor round).
  expect(w.log.filter((l) => l === 'stat /h/repo/answers').length).toBeGreaterThan(stats)
  expect(w.log.some((l) => l === 'list /h')).toBe(false)
  // bake wrote the answer: the folder moved, so the next own event lists it and the item is gone.
  w.write('/h/repo/answers/gate-1.json', '{}')
  w.mtimes.set('/h/repo/answers', 99)
  await $.tool.call({ tool: 'Read', file_path: '/repo/x.ts' })
  await desk.redraw()
  expect(await desk.find({ key: 'inbox-repo/gate-1' })).toBeUndefined()
  await desk.unmount()
})

test('D128 A6, D110: on a phone the inbox choice waits for Confirm on the Mac', async ($: any, on: any) => {
  const w = world(on)
  w.write('/h/repo/inbox/gate-1.json', JSON.stringify(GATE_ITEM))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  const phone = await $.ui.mount({ plugin: 'bake', surface: 'mobile', ...PANE })
  await phone.press({ key: 'inbox-repo/gate-1' })
  await phone.redraw()
  await phone.press({ key: 'choice-repo/gate-1-0-1' })
  await phone.redraw()
  expect(w.log.some((l) => l.startsWith('run answer'))).toBe(false)
  await phone.press({ key: 'confirm-repo/gate-1' })
  await phone.redraw()
  expect(w.log).toContain('run answer gate-1 --project repo --choice Approve the spec?=Approve (Recommended)')
  await phone.unmount()
})

test('D128 I3: the inbox folder is listed once while nothing moves; an own event with no change lists nothing', async ($: any, on: any) => {
  const w = world(on)
  w.write('/h/repo/inbox/gate-1.json', JSON.stringify(GATE_ITEM))
  await $.session.start({ source: 'startup', cwd: '/repo' })
  const lists = () => w.log.filter((l) => l === 'list /h/repo/inbox').length
  expect(lists()).toBe(1)
  await $.tool.call({ tool: 'Read', file_path: '/repo/x.ts' })
  await $.tool.call({ tool: 'Read', file_path: '/repo/y.ts' })
  expect(lists()).toBe(1)
  expect(w.everies).toBe(0)
})
