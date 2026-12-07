import { expect, mock, test } from 'claude-code/testing'

const PANE = { component: 'Pane', requestId: 'bake', props: { title: 'bake', isFocused: false, bodyColumns: 48, placement: 'dock', scroll: { bodyRows: 30 }, view: undefined } } as const

test('the pane follows /bake stage announcements and marks the gate', async ($: any, on: any) => {
  // The question stays open until the test answers it: the pane marks the gate while the person is asked.
  let answer: () => void = () => {}
  on('tool.call', (_$: any, e: any) => (e.tool === 'AskUserQuestion' ? new Promise((r) => (answer = () => r({ result: 'ok' }))) : { result: 'ok' }))
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  await $.tool.call({ tool: 'Bash', command: 'bake route design-first' })
  await $.tool.call({ tool: 'Bash', command: 'bake stage spec' })
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect(await term.find({ type: 'Text', text: /● \w+ is writing the spec/ })).toBeDefined()
  expect(await term.find({ type: 'Text', text: /step 4 of 12 · Design first/ })).toBeDefined()
  await term.unmount()
  const asking = $.tool.call({ tool: 'AskUserQuestion', questions: [] })
  await new Promise((r) => setTimeout(r, 20))
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  const svg = await desk.find({ type: 'Svg' })
  expect(svg).toBeDefined()
  expect(String(svg?.props?.alt ?? '')).toMatch(/Your turn: Answer the question in the chat/)
  await desk.unmount()
  // Answered: the post call ends the wait.
  answer()
  await asking
  const after = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  expect(String((await after.find({ type: 'Svg' }))?.props?.alt ?? '')).not.toMatch(/Your turn/)
  await after.unmount()
})

test('calls inside a subagent do not move the stage', async ($: any, on: any) => {
  on('tool.call', () => ({ result: 'ok' }))
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  await $.tool.call({ tool: 'Bash', command: 'bake stage implement' })
  await $.tool.call({ tool: 'Bash', command: 'bake stage verify', agentId: 'sub1' })
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect(await term.find({ type: 'Text', text: /● \w+ is writing code/ })).toBeDefined()
  await term.unmount()
})

test('D52 R6: a stopped bake handoff (an error result) makes the pane your turn with the reason', async ($: any, on: any) => {
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('tool.call', (_$: any, e: any) =>
    String(e.command).startsWith('bake handoff')
      ? { result: { stdout: '', stderr: '' }, text: 'Exit code 2\nhandoff stopped: no bake-reviewer Ready record for 366bbfd0', isError: true }
      : { result: 'ok' },
  )
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  await $.tool.call({ tool: 'Bash', command: 'bake stage handoff' })
  await $.tool.call({ tool: 'Bash', command: 'bake handoff --title "feat: x"' })
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect(await term.find({ type: 'Text', text: /⏸ Your turn: Handoff stopped/ })).toBeDefined()
  expect(await term.find({ type: 'Text', text: /no bake-reviewer Ready record for 366bbfd0\./ })).toBeDefined()
  await term.unmount()
})

// spec 2026-11-24-pane-workflow-docs A4, A7, A8, A12, I7: the Files list of a bound task. $BAKE_HOME is /h, the main
// checkout is /repo, and a worktree may be /wt/a. The project's adapter puts specs in the repository.
const A = 'aaaa1111-session-A'
const REC = '/h/repo/tasks/T1/events.jsonl'
const ADAPTER = { project: 'repo', match: { remote: 'github.com/acme/repo' }, status: 'approved', stage_map: [], graph: { nodes: [{ id: 'intake', label: 'Intake' }, { id: 'implement', label: 'Build' }], routes: [] }, layout: { spec: 'docs/specs/{id}/spec.md' } }
const TURN = { answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' }
const DOCS_PANE = { ...PANE, props: { ...PANE.props, bodyColumns: 80, scroll: { bodyRows: 60 } } }

interface DocsWorld {
  files: Map<string, string>
  log: string[]
  toasts: string[]
  copied: string[]
  everies: number
  // Paths whose stat fails with something other than ENOENT.
  broken: Set<string>
  write: (path: string, text: string) => void
  append: (ev: Record<string, unknown>) => void
  remove: (prefix: string) => void
}

function docsWorld(on: any, opts: { top?: string } = {}): DocsWorld {
  let now = 1
  const mtimes = new Map<string, number>()
  const w: DocsWorld = {
    files: new Map(),
    log: [],
    toasts: [],
    copied: [],
    everies: 0,
    broken: new Set(),
    write(path, text) {
      w.files.set(path, text)
      mtimes.set(path, ++now)
    },
    append(ev) {
      w.write(REC, (w.files.get(REC) ?? '') + JSON.stringify({ at: 1_000 + now, ...ev }) + '\n')
    },
    remove(prefix) {
      for (const k of [...w.files.keys()]) if (k === prefix || k.startsWith(prefix + '/')) w.files.delete(k)
    },
  }
  const isDir = (p: string) => [...w.files.keys()].some((k) => k.startsWith(p + '/'))
  mock.env(on, { BAKE_HOME: '/h', HOME: '/u' })
  on('session.id', () => ({ value: A }))
  on('session.cwd', () => ({ value: opts.top ?? '/repo' }))
  on('session.start', (_$: any, e: any) => ({ cwd: e.cwd ?? '/repo' }))
  on('command.register', () => ({ value: undefined }))
  on('process.run', (_$: any, e: any) => {
    const argv = e.argv.join(' ')
    if (argv.includes('remote get-url')) return { value: { exitCode: 0, stdout: 'git@github.com:acme/repo.git', stderr: '' } }
    if (argv.includes('--git-common-dir')) return { value: { exitCode: 0, stdout: '/repo/.git', stderr: '' } }
    if (argv.includes('--show-toplevel')) return opts.top ? { value: { exitCode: 0, stdout: opts.top + '\n', stderr: '' } } : { value: { exitCode: 128, stdout: '', stderr: 'not a git repository' } }
    if (e.argv[0] === 'open') {
      w.log.push('run ' + argv)
      return { value: { exitCode: 0, stdout: '', stderr: '' } }
    }
    return { value: { exitCode: 1, stdout: '', stderr: '' } }
  })
  on('fs.read', (_$: any, e: any) => {
    w.log.push('read ' + e.path)
    const t = w.files.get(e.path)
    return t === undefined ? { deny: 'ENOENT' } : { value: t }
  })
  on('fs.stat', (_$: any, e: any) => {
    w.log.push('stat ' + e.path)
    if (w.broken.has(e.path)) return { deny: 'EACCES: permission denied' }
    const file = w.files.has(e.path)
    if (!file && !isDir(e.path)) return { deny: 'ENOENT' }
    return { value: { kind: file ? 'file' : 'dir', size: 0, mtimeMs: mtimes.get(e.path) ?? 1, isLink: false } }
  })
  on('fs.exists', (_$: any, e: any) => {
    w.log.push('exists ' + e.path)
    return { value: w.files.has(e.path) || isDir(e.path) }
  })
  on('fs.list', (_$: any, e: any) => {
    w.log.push('list ' + e.path)
    if (!isDir(e.path)) return { deny: 'ENOENT' }
    const names = new Map<string, 'file' | 'dir'>()
    for (const k of w.files.keys()) {
      if (!k.startsWith(e.path + '/')) continue
      const rest = k.slice(e.path.length + 1).split('/')
      names.set(rest[0], rest.length > 1 ? 'dir' : 'file')
    }
    return { value: [...names].map(([name, kind]) => ({ name, kind, size: 0, mtimeMs: 1, isLink: false })) }
  })
  on('fs.write', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('ui.toast', (_$: any, e: any) => {
    w.toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.copy', (_$: any, e: any) => {
    w.copied.push(e.text)
    return { value: { isCopied: true } }
  })
  on('clock.every', () => {
    w.everies++
    return { value: { cancel() {} } }
  })
  on('command.run', () => ({}))
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', () => ({ result: 'ok' }))
  w.write('/h/adapters/repo.json', JSON.stringify(ADAPTER))
  w.write('/h/repo/state/' + A + '.json', JSON.stringify({ task_id: 'T1' }))
  w.append({ type: 'created', mode: 'interactive', title: 'Fix login', project: 'repo' })
  w.append({ type: 'bound', session_id: A })
  return w
}

const stage = (s: string) => ({ type: 'stage', session_id: A, stage: s, route: 'design-first', done: [], waiting: false, uncertain: false, actor: null })

// The terminal row of a resource: a file:// Link when it is there, a copy Button when it is not.
async function termRow($: any, text: RegExp): Promise<any> {
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...DOCS_PANE })
  const link = await term.find({ type: 'Link', text })
  const button = await term.find({ type: 'Button', text })
  await term.unmount()
  return link ?? button
}

test('A4 a record made in a worktree points the Spec at that worktree; once it is gone, at the main checkout', async ($: any, on: any) => {
  const w = docsWorld(on)
  w.write('/wt/a/docs/specs/S1/spec.md', '# Login\n')
  w.append({ type: 'spec', spec_id: 'S1', repo: '/wt/a' })
  w.append(stage('implement'))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const spec = await termRow($, /MD Spec/)
  expect(spec?.type).toBe('Link')
  expect(spec?.props?.href).toBe('file:///wt/a/docs/specs/S1/spec.md')
  // The worktree is removed: /bake-pane looks again, and the main checkout's path (not there yet) is drawn dim.
  w.remove('/wt/a')
  await $.command.run({ command: 'bake-pane', args: '' })
  const gone = await termRow($, /MD Spec/)
  expect(gone?.type).toBe('Button')
  expect(String(gone?.text)).toMatch(/not yet/)
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...DOCS_PANE })
  await term.press({ key: gone.props.key })
  await term.unmount()
  expect(w.copied).toEqual(['/repo/docs/specs/S1/spec.md'])
})

test('A4 a record without repo takes the session cwd toplevel before the main checkout', async ($: any, on: any) => {
  const w = docsWorld(on, { top: '/wt/b' })
  w.write('/wt/b/docs/specs/S1/spec.md', '# Login\n')
  w.append({ type: 'spec', spec_id: 'S1' })
  w.append(stage('implement'))
  await $.session.start({ source: 'resume', cwd: '/wt/b' })
  expect((await termRow($, /MD Spec/))?.props?.href).toBe('file:///wt/b/docs/specs/S1/spec.md')
})

test('A7 the pane lists no folder and stats the list only when the record moved or on /bake-pane; no timer', async ($: any, on: any) => {
  const w = docsWorld(on)
  w.append({ type: 'spec', spec_id: 'S1', repo: '/repo' })
  w.append(stage('implement'))
  const BRIEF = '/h/repo/specs/S1/brief.md'
  const stats = () => w.log.filter((l) => l === 'stat ' + BRIEF).length
  await $.session.start({ source: 'resume', cwd: '/repo' })
  expect(stats()).toBe(1)
  for (const surface of ['terminal', 'desktop', 'mobile']) {
    const m = await $.ui.mount({ plugin: 'bake', surface, ...DOCS_PANE })
    await m.unmount()
  }
  await $.turn.complete({ ...TURN, turnId: 't1' })
  await $.tool.call({ tool: 'Read', file_path: '/repo/x.ts' })
  expect(stats()).toBe(1)
  w.append(stage('verify'))
  await $.turn.complete({ ...TURN, turnId: 't2' })
  expect(stats()).toBe(2)
  await $.command.run({ command: 'bake-pane', args: '' })
  expect(stats()).toBe(3)
  // Only the adapters folder at start and /bake-pane's pick list (D73) are listed; drawing lists nothing.
  expect(w.log.filter((l) => l.startsWith('list ')).sort()).toEqual(['list /h/adapters', 'list /h/repo/tasks'])
  expect(w.everies).toBe(0)
})

test('A8 a path the stat did not find is dim with not yet and only a copy; a stat error draws as there', async ($: any, on: any) => {
  const w = docsWorld(on)
  w.write('/repo/docs/specs/S1/spec.md', '# Login\n')
  w.append({ type: 'spec', spec_id: 'S1', repo: '/repo' })
  w.append(stage('implement'))
  // The brief is not there; the breakdown cannot be stat'd.
  w.broken.add('/h/repo/specs/S1/breakdown.md')
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...DOCS_PANE })
  const keyOf = async (title: string) => String((await desk.find({ type: 'Button', text: title }))?.props?.key ?? '').replace('resource-', '')
  const brief = await keyOf('Brief')
  const breakdown = await keyOf('Breakdown')
  const spec = await keyOf('Spec')
  expect(await desk.find({ type: 'Text', text: /spec\.md$/ })).toBeDefined()
  expect(await desk.find({ type: 'Text', text: /brief\.md · not yet/ })).toBeDefined()
  expect(await desk.find({ key: `copy-${brief}` })).toBeDefined()
  expect(await desk.find({ key: `open-${brief}` })).toBeUndefined()
  expect(await desk.find({ key: `reveal-${brief}` })).toBeUndefined()
  expect((await desk.find({ type: 'Button', text: 'Brief' }))?.props?.dimColor).toBe(true)
  expect(await desk.find({ key: `open-${breakdown}` })).toBeDefined()
  expect(await desk.find({ type: 'Text', text: /breakdown\.md · not yet/ })).toBeUndefined()
  expect(await desk.find({ key: `open-${spec}` })).toBeDefined()
  await desk.press({ key: `copy-${brief}` })
  expect(w.copied).toEqual(['/h/repo/specs/S1/brief.md'])
  await desk.unmount()
  const brow = await termRow($, /MD Brief/)
  expect(brow?.type).toBe('Button')
  expect(brow?.props?.dimColor).toBe(true)
  expect(String(brow?.text)).toMatch(/not yet/)
})

test('I7 a stat that fails for every path does not stop the pane, the tool call or the turn', async ($: any, on: any) => {
  const w = docsWorld(on)
  w.append({ type: 'spec', spec_id: 'S1', repo: '/wt/a' })
  w.append(stage('implement'))
  for (const p of ['/wt/a', '/wt/a/docs/specs/S1/spec.md', '/h/repo/specs/S1/brief.md', '/h/repo/specs/S1/breakdown.md', '/h/repo/tasks/T1', '/wt/a/docs/specs/S1/tasks', '/wt/a/docs/specs/S1/research']) w.broken.add(p)
  await $.session.start({ source: 'resume', cwd: '/repo' })
  expect((await $.tool.call({ tool: 'Read', file_path: '/repo/x.ts' }))?.result).toBe('ok')
  await $.turn.complete({ ...TURN, turnId: 't1' })
  // spec 2026-11-24-arch-restructure D5, F9: a recorded repo whose stat fails counts as gone, so the Spec falls back
  // to the main checkout (not there yet: drawn dim with a copy).
  const spec = await termRow($, /MD Spec/)
  expect(spec?.type).toBe('Button')
  expect(String(spec?.text)).toMatch(/not yet/)
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...DOCS_PANE })
  await term.press({ key: spec.props.key })
  await term.unmount()
  expect(w.copied).toEqual(['/repo/docs/specs/S1/spec.md'])
  expect(await termRow($, /DIR Task record/)).toBeDefined()
})

test('A12 a remote pane folds task files into one count chip; the terminal draws each file', async ($: any, on: any) => {
  const w = docsWorld(on)
  w.append({ type: 'spec', spec_id: 'S1', repo: '/repo' })
  w.append({ type: 'task-files', total: 3, done: '1-a.md' })
  w.append({ type: 'task-files', total: 3, done: '2-b.md' })
  w.append(stage('implement'))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...DOCS_PANE })
  expect((await desk.findAll({ type: 'Button', text: 'Task files · 2 of 3' })).length).toBe(1)
  expect(await desk.find({ type: 'Button', text: '1-a.md' })).toBeUndefined()
  expect(await desk.find({ type: 'Text', text: /^Task$/ })).toBeDefined()
  expect(await desk.find({ type: 'Text', text: /^Delivery$/ })).toBeUndefined()
  await desk.unmount()
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...DOCS_PANE })
  const texts = [...(await term.findAll({ type: 'Text' })), ...(await term.findAll({ type: 'Button' })), ...(await term.findAll({ type: 'Link' }))].map((f: any) => String(f.text)).join('\n')
  await term.unmount()
  expect(texts).toMatch(/Task · 3/)
  expect(texts).toMatch(/✓ MD 1-a\.md/)
  expect(texts).toMatch(/✓ MD 2-b\.md/)
  expect(texts).not.toMatch(/Task files ·/)
})

// spec 2026-11-24-arch-restructure R3, A7: floorTree builds the floor text itself (not through renderFloorLines), so its
// text is pinned here before the render split. Every Text in the terminal tree, in order, with its styling.
async function floorText($: any): Promise<string> {
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...DOCS_PANE })
  const found = await term.findAll({ type: 'Text' })
  await term.unmount()
  return found.map((f: any) => `${f.props?.color ?? '-'} ${f.props?.bold ? 'B' : '-'} ${f.props?.dimColor ? 'D' : '-'} |${f.text}`).join('\n')
}

test('R3 the floor tree draws the same text as before: tasks sorted with two lines each, then the inbox', async ($: any, on: any) => {
  const w = docsWorld(on)
  w.append({ type: 'task-files', total: 4, done: '1-a.md' })
  w.append(stage('implement'))
  const rec = (project: string, id: string) => `/h/${project}/tasks/${id}/events.jsonl`
  const add = (path: string, ev: Record<string, unknown>) => w.write(path, (w.files.get(path) ?? '') + JSON.stringify({ at: 2_000 + w.files.size, ...ev }) + '\n')
  const T2 = rec('repo', 'T2')
  add(T2, { type: 'created', mode: 'interactive', title: 'Ask work', project: 'repo' })
  add(T2, { type: 'bound', session_id: 'bbbb2222-session-B' })
  add(T2, { ...stage('spec-review'), session_id: 'bbbb2222-session-B', done: ['intake', 'triage', 'spec'], waiting: true })
  const T5 = rec('other', 'T5')
  add(T5, { type: 'created', mode: 'interactive', title: 'Stop work', project: 'other' })
  add(T5, { ...stage('handoff'), session_id: 'dddd4444', route: 'direct', waiting: true, uncertain: true, blocked: 'Review stopped' })
  w.write('/h/repo/queue/T8.json', JSON.stringify({ title: 'Bump the parser & keep the tests' }))
  w.write('/h/repo/tasks/T8/status.json', JSON.stringify({ status: 'running' }))
  w.write('/h/repo/inbox/q-1.json', JSON.stringify({ kind: 'question', blocking: false, title: 'Which cache key?' }))
  w.write('/h/other/inbox/b-1.json', JSON.stringify({ kind: 'blocked', blocking: true, title: 'Review stopped <needs you>' }))
  w.write('/h/repo/inbox/a-1.json', JSON.stringify({ kind: 'question', blocking: false, title: 'Answered already' }))
  w.write('/h/repo/answers/a-1.json', JSON.stringify({ answer: 'x' }))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  await $.command.run({ command: 'bake-floor', args: '' })
  expect(await floorText($)).toBe(FLOOR_TEXT)
})

test('R3 an empty floor says no tasks and counts an empty inbox', async ($: any, on: any) => {
  const w = docsWorld(on)
  w.remove('/h/repo/tasks')
  await $.session.start({ source: 'resume', cwd: '/repo' })
  await $.command.run({ command: 'bake-floor', args: '' })
  expect(await floorText($)).toBe(['- B - |factory floor', '- - D |  no tasks', '- B - |inbox: 0 blocking, 0 other'].join('\n'))
})

const FLOOR_TEXT = [
  '- B - |factory floor',
  'yellow B - |  ⏸ Your turn: Handoff ? stopped · Stop work',
  '- - D |    Direct · step 8 of 8 · other/T5 · manual',
  'yellow B - |  ⏸ Your turn: spec-review · Ask work',
  '- - D |    design-first · repo/T2 · session bbbb2222 · manual',
  '- B - |  ● Build · Fix login',
  '- - D |    design-first · step 2 of 2 · tasks 1 of 4 · repo/T1 · session aaaa1111 · manual',
  '- B - |  ○ Not started · Bump the parser & keep the tests',
  '- - D |    repo/T8 · running · unattended',
  '- B - |inbox: 1 blocking, 1 other',
  'yellow B - |  ! other/b-1  blocked: Review stopped <needs you>',
  '- - - |  · repo/q-1  question: Which cache key?',
].join('\n')

// D128 D7 (spec 2026-12-07-pane-one-thing A5): an HTML spec with an open decision. The card names it, and the spec
// button opens the file at that decision: a Link in the terminal, a Button under the picture on the Mac, none on a phone.
const HTML_SPEC = `<!DOCTYPE html>
<html><head><title>Login</title></head><body>
<h1>Login</h1>
<!-- bake: index -->
<!-- bake: index end -->
<article class="block" id="D1"
  data-by="가정 (not asked yet)"
  data-status="decided">
<h3>D1. Keep the form</h3>
</article>
<article class="block" id="O1"
  data-decides="D1">
<h3>O1. Where the button goes</h3>
<div class="option recommended">
<p>In the header.</p>
</div>
</article>
</body></html>
`

test('D128 D7: the pane names the open decision and its spec button opens the HTML spec at that block', async ($: any, on: any) => {
  const w = docsWorld(on)
  w.write('/repo/docs/specs/S1/spec.html', HTML_SPEC)
  w.append({ type: 'spec', spec_id: 'S1', repo: '/repo' })
  w.append({ ...stage('spec-review'), waiting: true })
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...DOCS_PANE })
  expect(await term.find({ type: 'Text', text: /⏸ Your turn: Answer 1 open decision in the spec/ })).toBeDefined()
  expect(await term.find({ type: 'Text', text: /Recommended: In the header\./ })).toBeDefined()
  const link = await term.find({ type: 'Link', text: /\[HTML\] Open the spec at this decision/ })
  expect(link?.props?.href).toBe('file:///repo/docs/specs/S1/spec.html#O1')
  await term.unmount()
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...DOCS_PANE })
  const button = await desk.find({ type: 'Button', text: /\[HTML\] Open the spec at this decision/ })
  expect(button).toBeDefined()
  await desk.press({ key: button.props.key })
  await desk.unmount()
  expect(w.log.filter((l) => l.startsWith('run open'))).toEqual(['run open file:///repo/docs/specs/S1/spec.html#O1'])
  const phone = await $.ui.mount({ plugin: 'bake', surface: 'mobile', ...DOCS_PANE })
  expect(await phone.find({ type: 'Button', text: /Open the spec/ })).toBeUndefined()
  await phone.unmount()
})

// D128 D9 (spec 2026-12-07-pane-one-thing A7): the Files chips draw their actions without a hover, and the words say
// what a press does: an HTML spec opens in the browser.
test('D128 A7: the Files chip actions show without a hover; an HTML spec says Open in browser', async ($: any, on: any) => {
  const w = docsWorld(on)
  w.write('/repo/docs/specs/S1/spec.html', HTML_SPEC)
  w.append({ type: 'spec', spec_id: 'S1', repo: '/repo' })
  w.append(stage('implement'))
  await $.session.start({ source: 'resume', cwd: '/repo' })
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...DOCS_PANE })
  const boxes = await desk.findAll({ type: 'Box' })
  expect(boxes.length).toBeGreaterThan(0)
  expect(boxes.filter((b: any) => b.props?.display === 'none')).toEqual([])
  const open = (await desk.findAll({ type: 'Button' })).filter((b: any) => b.text === 'Open in browser')
  expect(open.length).toBe(1)
  await desk.press({ key: open[0].props.key })
  await desk.unmount()
  expect(w.log.filter((l) => l.startsWith('run open'))).toEqual(['run open /repo/docs/specs/S1/spec.html'])
  expect(w.toasts.at(-1)).toBe('Opened Spec')
})
