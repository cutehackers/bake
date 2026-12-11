import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const FAKE_VG = path.join(ROOT, 'test/fixtures/fake-vg')
const FIXTURE_HTML = fs.readFileSync(path.join(ROOT, 'test/fixtures/specexport/spec.html'), 'utf8')
const BY = '사람 (vg new-links 2026-12-11: "1번은 스펙에 추가")'

const hasVg = (dir: string) => {
  try {
    fs.accessSync(path.join(dir, 'vg'), fs.constants.X_OK)
    return true
  } catch {
    return false
  }
}
const PATH_WITHOUT_VG = (process.env.PATH ?? '').split(path.delimiter).filter((d) => d && !hasVg(d)).join(path.delimiter)

const htmlM = (n: number, from: string, to: string) =>
  `<article class="block" id="M${n}"\n  data-from="${from}"\n  data-rel="relatesTo"\n  data-to="${to}">\n<h3>M${n}. ${from}은 ${to}와 잇는다</h3>\n</article>\n`
const HTML_SPEC = FIXTURE_HTML.replace('</section>\n<section data-section="5">', `${htmlM(2, '주문', '배송')}${htmlM(3, '배송', '창고')}</section>\n<section data-section="5">`)

const mdM = (n: number, from: string, rel: string, to: string) => `### M${n}. ${from} ${rel} ${to}\n- from: ${from}\n- rel: ${rel}\n- to: ${to}\n\n지도 본문.\n`
const MD_SPEC = [
  '# Spec: md fixture\n',
  '<!-- bake: index -->\n<!-- bake: index end -->\n',
  '## 1. Problem\n',
  '### X1. 주문은 환불 요청을 모른다\n- source: src/order.rs:10-20@abc1234\n\n지금은 칸이 없다.\n',
  '## 2. Intent\n\n환불을 주문에 붙인다.\n',
  '## 4. Design\n',
  '### I1. 환불 합계는 주문 금액을 넘지 않는다\n- by: 가정\n- area: global\n\n합계를 비교한다.\n',
  mdM(1, '주문', 'hasRefund', '환불 요청'),
  mdM(2, '주문', 'relatesTo', '배송'),
  mdM(3, '배송', 'relatesTo', '창고'),
  '\n## 5. Decisions\n',
  '### D1. 환불은 주문 옆 표에 둔다\n- by: 가정\n- status: decided\n- basis: X1\n\n표로 비교한다.\n',
  '## 8. Acceptance\n',
  '### A1. 환불 합계가 금액을 넘지 않는다\n- covers: D1, I1\n- check: test/refund.spec.ts\n- evidence:\n\n세 경우를 돌린다.\n',
].join('\n')
const SECTIONS_SPEC = '# Spec: sections\n\n## 4. Design\n\n### M1. 주문 hasRefund 환불 요청\n\n본문.\n'

type Format = 'html' | 'md' | 'sections'

function world(format: Format = 'html') {
  fs.chmodSync(path.join(FAKE_VG, 'vg'), 0o755)
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-spec-amend-')))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  const log = path.join(dir, 'vg')
  fs.mkdirSync(repo)
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' })
  g('init', '-q', '-b', 'main')
  g('remote', 'add', 'origin', 'https://github.com/me/tool.git')
  fs.mkdirSync(path.join(home, 'adapters'), { recursive: true })
  fs.writeFileSync(path.join(home, 'adapters', 'tool.json'), JSON.stringify({ project: 'tool', match: { remote: 'github.com/me/tool' }, status: 'approved', stage_map: [], graph: { nodes: [], routes: [] }, layout: { spec: 'docs/specs/{id}/spec.md' } }))
  const bake = (args: string[], opts: { input?: string; env?: Record<string, string>; withVg?: boolean } = {}) => {
    const env: Record<string, string | undefined> = { ...process.env, BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_TASK_ID: '', PATH: opts.withVg === false ? PATH_WITHOUT_VG : FAKE_VG + path.delimiter + PATH_WITHOUT_VG, FAKE_VG_LOG: log, ...opts.env }
    delete env.BAKE_HEADLESS
    return spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: repo, encoding: 'utf8', input: opts.input ?? '', env })
  }
  const newTask = () => {
    const r = bake(['task', 'new', 'amend the spec'])
    assert.equal(r.status, 0, r.stderr)
    return /task: (\S+)/.exec(r.stdout)![1]
  }
  const newSpec = (task: string, slug: string, text: string, status: string | null) => {
    const r = bake(['spec', 'new', slug, '--task', task])
    assert.equal(r.status, 0, r.stderr)
    const made = JSON.parse(r.stdout) as { id: string; spec: string }
    const file = text === SECTIONS_SPEC || format !== 'html' ? made.spec.replace(/\.html$/, '.md') : made.spec
    fs.writeFileSync(file, text)
    if (text !== SECTIONS_SPEC) {
      const index = bake(['spec', 'index', made.id])
      assert.equal(index.status, 0, index.stdout + index.stderr)
    }
    const check = bake(['spec', 'check', made.id])
    assert.equal(check.status, 0, check.stdout)
    if (status) {
      const mark = bake(['spec', 'mark', made.id, status], { withVg: false })
      assert.equal(mark.status, 0, mark.stdout + mark.stderr)
    }
    return { id: made.id, file }
  }
  const task = newTask()
  const spec = newSpec(task, 'refund', format === 'html' ? HTML_SPEC : format === 'md' ? MD_SPEC : SECTIONS_SPEC, 'approved')
  const before = fs.readFileSync(spec.file, 'utf8')
  const amendments = (id = spec.id) => path.join(home, 'tool', 'specs', id, 'amendments.jsonl')
  const called = () => fs.existsSync(log + '.args')
  const args = () => fs.readFileSync(log + '.args', 'utf8').trim().split('\n')
  const stdin = () => fs.readFileSync(log + '.stdin', 'utf8')
  const read = () => fs.readFileSync(spec.file, 'utf8')
  return { home, repo, task, spec, before, bake, newTask, newSpec, amendments, called, args, stdin, read }
}

const field = (name: string, value: string) => ({ name, value, line: 0 })
function draft(from: string, rel: string, to: string, extra: { by?: string; at?: string; kind?: string; text?: string } = {}) {
  const fields = [field('by', extra.by ?? BY), field('from', from), field('rel', rel), field('to', to)]
  if (extra.at) fields.push(field('at', extra.at))
  return { id: '', kind: extra.kind ?? 'M', title: `${from} ${rel} ${to}`, text: extra.text ?? '', file: '', line: 0, hash: '', fields }
}
const input = (...blocks: object[]) => JSON.stringify(blocks)

const withoutIndex = (text: string) => text.replace(/<!-- bake: index -->[\s\S]*?<!-- bake: index end -->/, '')

test('A9: amend puts M4 at the end of the HTML Design section with by, records it and passes the spec to vg intent import -', () => {
  const w = world('html')
  const r = w.bake(['spec', 'amend', '--task', w.task], { input: input(draft('결제', 'dependsOn', '환불 요청', { at: 'src/pay.rs#Pay', text: '결제는 환불을 본다.' })) })
  assert.equal(r.status, 0, r.stderr + r.stdout)
  const block = [
    '<article class="block" id="M4"',
    '  data-from="결제"',
    '  data-rel="dependsOn"',
    '  data-to="환불 요청"',
    '  data-at="src/pay.rs#Pay"',
    `  data-by="${BY.replace(/"/g, '&quot;')}">`,
    '<h3>M4. 결제 dependsOn 환불 요청</h3>',
    '<p>결제는 환불을 본다.</p>',
    '</article>',
    '',
  ].join('\n')
  const expected = withoutIndex(w.before).replace('</section>\n<section data-section="5">', `${block}</section>\n<section data-section="5">`)
  assert.equal(withoutIndex(w.read()), expected)
  assert.match(w.read(), /<td>M4<\/td>/)
  assert.equal(w.bake(['spec', 'check', w.spec.id]).status, 0)
  const lines = fs.readFileSync(w.amendments(), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(lines.length, 1)
  assert.deepEqual(Object.keys(lines[0]), ['at', 'task', 'block', 'from', 'rel', 'to', 'by'])
  assert.deepEqual({ ...lines[0], at: '' }, { at: '', task: w.task, block: 'M4', from: '결제', rel: 'dependsOn', to: '환불 요청', by: BY })
  assert.deepEqual(w.args(), ['intent import -'])
  const sent = JSON.parse(w.stdin()) as { spec: string; blocks: { id: string; fields: { name: string; value: string }[] }[] }
  assert.equal(sent.spec, w.spec.id)
  const m4 = sent.blocks.find((b) => b.id === 'M4')!
  assert.deepEqual(m4.fields.map((f) => [f.name, f.value]), [['from', '결제'], ['rel', 'dependsOn'], ['to', '환불 요청'], ['at', 'src/pay.rs#Pay'], ['by', BY]])
  assert.match(r.stdout, /M4/)
})

test('A9: amend puts M4 at the end of the Markdown Design section, before the next ## heading', () => {
  const w = world('md')
  const r = w.bake(['spec', 'amend', '--task', w.task], { input: input(draft('결제', 'dependsOn', '환불 요청')) })
  assert.equal(r.status, 0, r.stderr + r.stdout)
  const block = `### M4. 결제 dependsOn 환불 요청\n- from: 결제\n- rel: dependsOn\n- to: 환불 요청\n- by: ${BY}\n`
  const expected = withoutIndex(w.before).replace('지도 본문.\n\n\n## 5. Decisions', `지도 본문.\n\n${block}\n\n## 5. Decisions`)
  assert.equal(withoutIndex(w.read()), expected)
  assert.match(w.read(), /\| M4 \|/)
  assert.equal(w.bake(['spec', 'check', w.spec.id]).status, 0)
  assert.equal(fs.readFileSync(w.amendments(), 'utf8').trim().split('\n').length, 1)
  const sent = JSON.parse(w.stdin()) as { blocks: { id: string }[] }
  assert.ok(sent.blocks.some((b) => b.id === 'M4'))
})

test('A9: several blocks take the next numbers in order, each with its own record line', () => {
  const w = world('md')
  const r = w.bake(['spec', 'amend', '--task', w.task], { input: input(draft('결제', 'dependsOn', '환불 요청'), draft('결제', 'relatesTo', '배송')) })
  assert.equal(r.status, 0, r.stderr + r.stdout)
  assert.match(w.read(), /### M4\. 결제 dependsOn 환불 요청/)
  assert.match(w.read(), /### M5\. 결제 relatesTo 배송/)
  const lines = fs.readFileSync(w.amendments(), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.deepEqual(lines.map((l) => l.block), ['M4', 'M5'])
  assert.deepEqual(w.args(), ['intent import -'])
})

test('D13: without --task amend uses BAKE_TASK_ID', () => {
  const w = world('md')
  const r = w.bake(['spec', 'amend'], { input: input(draft('결제', 'dependsOn', '환불 요청')), env: { BAKE_TASK_ID: w.task } })
  assert.equal(r.status, 0, r.stderr + r.stdout)
  assert.equal(JSON.parse(fs.readFileSync(w.amendments(), 'utf8').trim()).task, w.task)
})

function assertRejected(w: ReturnType<typeof world>, r: ReturnType<ReturnType<typeof world>['bake']>, reason: RegExp) {
  assert.equal(r.status, 1, r.stdout + r.stderr)
  const said = (r.stdout + r.stderr).trim().split('\n')
  assert.equal(said.length, 1, said.join('\n'))
  assert.match(said[0], reason)
  assert.equal(w.read(), w.before)
  assert.equal(fs.existsSync(w.amendments()), false)
  assert.equal(w.called(), false)
}

test('A10/F6: input amend cannot take prints one reason, exits 1 and writes nothing', () => {
  const w = world('html')
  const ok = input(draft('결제', 'dependsOn', '환불 요청'))
  const cases: [string[], string, RegExp, Record<string, string>?][] = [
    [['spec', 'amend', '--task', w.task], 'not json', /JSON/],
    [['spec', 'amend', '--task', w.task], '{"kind":"M"}', /array/],
    [['spec', 'amend', '--task', w.task], '[]', /no block/],
    [['spec', 'amend', '--task', w.task], input(draft('결제', 'dependsOn', '환불 요청', { kind: 'D' })), /not an M block/],
    [['spec', 'amend', '--task', w.task], input(draft('결제', 'dependsOn', '환불 요청', { by: '' })), /by/],
    [['spec', 'amend', '--task', w.task], input(draft('', 'dependsOn', '환불 요청')), /from/],
    [['spec', 'amend', '--task', w.task], input(draft('결제', '', '환불 요청')), /empty rel/],
    [['spec', 'amend', '--task', w.task], input(draft('결제', 'dependsOn', '  ')), /to/],
    [['spec', 'amend', '--task', w.task], input({ ...draft('결제', 'dependsOn', '환불 요청'), fields: [...draft('결제', 'dependsOn', '환불 요청').fields, field('status', 'decided')] }), /status/],
    [['spec', 'amend', '--task', w.task], input(draft('주문', 'hasRefund', '환불 요청')), /주문.*환불 요청.*M1/],
    [['spec', 'amend', '--task', w.task], input(draft('환불 요청', 'belongsTo', '주문')), /M1/],
    [['spec', 'amend', '--task', w.task], input(draft('결제', 'dependsOn', '환불 요청'), draft('환불 요청', 'relatesTo', '결제')), /twice/],
    [['spec', 'amend', '--task', 'no-such-task'], ok, /no task/],
  ]
  for (const [args, stdin, reason, env] of cases) assertRejected(w, w.bake(args, { input: stdin, env }), reason)
})

test('A10/F6: an ended task, a task with no spec line, a draft spec and a sections spec are refused', () => {
  const w = world('html')
  const ok = input(draft('결제', 'dependsOn', '환불 요청'))
  const bare = w.newTask()
  assertRejected(w, w.bake(['spec', 'amend', '--task', bare], { input: ok }), /no spec/)
  const drafting = w.newTask()
  const d = w.newSpec(drafting, 'drafting', HTML_SPEC, null)
  assertRejected(w, w.bake(['spec', 'amend', '--task', drafting], { input: ok }), new RegExp(`${d.id}.*draft.*approved`))
  assert.equal(fs.existsSync(w.amendments(d.id)), false)
  const ended = w.newTask()
  w.newSpec(ended, 'ended', HTML_SPEC, 'approved')
  assert.equal(w.bake(['task', 'end', ended, 'abandoned']).status, 0)
  assertRejected(w, w.bake(['spec', 'amend', '--task', ended], { input: ok }), /ended/)
  const sectioned = world('sections')
  assertRejected(sectioned, sectioned.bake(['spec', 'amend', '--task', sectioned.task], { input: ok }), /sections/)
})

test('D141: a task whose last spec line names an abandoned spec amends the approved spec before it', () => {
  const w = world('html')
  const dup = w.newSpec(w.task, 'refund', HTML_SPEC, 'abandoned')
  assert.equal(dup.id, `${w.spec.id}-2`)
  const dupBefore = fs.readFileSync(dup.file, 'utf8')
  const r = w.bake(['spec', 'amend', '--task', w.task], { input: input(draft('결제', 'dependsOn', '환불 요청')) })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(w.read(), /id="M4"/)
  assert.equal(fs.readFileSync(dup.file, 'utf8'), dupBefore)
  assert.equal(JSON.parse(fs.readFileSync(w.amendments(), 'utf8').trim()).block, 'M4')
  assert.equal(fs.existsSync(w.amendments(dup.id)), false)
  assert.equal((JSON.parse(w.stdin()) as { spec: string }).spec, w.spec.id)
})

test('A10/F6: a task with only abandoned and draft specs is refused', () => {
  const w = world('html')
  const ok = input(draft('결제', 'dependsOn', '환불 요청'))
  const drafted = w.newTask()
  const d = w.newSpec(drafted, 'drafted', HTML_SPEC, null)
  const gone = w.newSpec(drafted, 'gone', HTML_SPEC, 'abandoned')
  assertRejected(w, w.bake(['spec', 'amend', '--task', drafted], { input: ok }), new RegExp(`${d.id}.*draft.*approved`))
  const abandonedOnly = w.newTask()
  const a = w.newSpec(abandonedOnly, 'abandoned-only', HTML_SPEC, 'abandoned')
  assertRejected(w, w.bake(['spec', 'amend', '--task', abandonedOnly], { input: ok }), /no spec that is not abandoned/)
  for (const id of [d.id, gone.id, a.id]) assert.equal(fs.existsSync(w.amendments(id)), false)
})

test('A10/F7: a block check refuses leaves the spec bytes as they were, writes no record and does not call vg', () => {
  for (const format of ['html', 'md'] as const) {
    const w = world(format)
    const r = w.bake(['spec', 'amend', '--task', w.task], { input: input(draft('결제', 'Depends On', '환불 요청')) })
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.match(r.stdout + r.stderr, /M4: 모르는 값: rel: Depends On/)
    assert.equal(w.read(), w.before)
    assert.equal(fs.existsSync(w.amendments()), false)
    assert.equal(w.called(), false)
  }
})

test('A10/F8: without vg the block and the record stay and the skip line is printed', () => {
  const w = world('md')
  const r = w.bake(['spec', 'amend', '--task', w.task], { input: input(draft('결제', 'dependsOn', '환불 요청')), withVg: false })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /vg not found: Intent layer skipped/)
  assert.match(w.read(), /### M4\. 결제 dependsOn 환불 요청/)
  assert.equal(fs.readFileSync(w.amendments(), 'utf8').trim().split('\n').length, 1)
})

test('A10/F8: a failing vg import keeps the block and the record and prints the skip line', () => {
  const w = world('html')
  const r = w.bake(['spec', 'amend', '--task', w.task], { input: input(draft('결제', 'dependsOn', '환불 요청')), env: { FAKE_VG_EXIT: '1', FAKE_VG_ERR: 'lock held by another vg' } })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /lock held by another vg \(Intent layer skipped\)/)
  assert.match(w.read(), /id="M4"/)
  assert.equal(fs.readFileSync(w.amendments(), 'utf8').trim().split('\n').length, 1)
})

test('I4: amend writes only the spec file and amendments.jsonl, nothing under .vg', () => {
  const w = world('md')
  const r = w.bake(['spec', 'amend', '--task', w.task], { input: input(draft('결제', 'dependsOn', '환불 요청')) })
  assert.equal(r.status, 0, r.stderr + r.stdout)
  assert.equal(fs.existsSync(path.join(w.repo, '.vg')), false)
  const g = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: w.repo, encoding: 'utf8' })
  assert.deepEqual(g.stdout.trim().split('\n').map((l) => l.slice(3)), [path.relative(w.repo, w.spec.file)])
  assert.deepEqual(fs.readdirSync(path.join(w.home, 'tool', 'specs', w.spec.id)).sort(), ['amendments.jsonl', 'status.jsonl'])
})

const pushed = (w: ReturnType<typeof world>, task: string, branch: string) =>
  fs.appendFileSync(path.join(w.home, 'tool', 'tasks', task, 'events.jsonl'), JSON.stringify({ type: 'pushed', at: Date.now(), branch }) + '\n')
const onBranch = (w: ReturnType<typeof world>, branch: string) => {
  fs.writeFileSync(path.join(w.repo, 'README'), 'x\n')
  spawnSync('git', ['add', 'README'], { cwd: w.repo })
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'init'], { cwd: w.repo })
  const r = spawnSync('git', ['checkout', '-q', '-b', branch], { cwd: w.repo, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}

test('D141: without --task or BAKE_TASK_ID amend picks the only open task with an approved spec and says so', () => {
  const w = world('md')
  w.newTask()
  const drafting = w.newTask()
  w.newSpec(drafting, 'drafting', MD_SPEC, null)
  const ended = w.newTask()
  w.newSpec(ended, 'ended', MD_SPEC, 'approved')
  assert.equal(w.bake(['task', 'end', ended, 'abandoned']).status, 0)
  const r = w.bake(['spec', 'amend'], { input: input(draft('결제', 'dependsOn', '환불 요청')) })
  assert.equal(r.status, 0, r.stderr + r.stdout)
  assert.match(w.read(), /### M4\. 결제 dependsOn 환불 요청/)
  assert.equal(JSON.parse(fs.readFileSync(w.amendments(), 'utf8').trim()).task, w.task)
  assert.equal(r.stdout.split('\n').filter((l) => l.startsWith(`task ${w.task}`)).length, 1)
})

test('D141: of two open tasks with approved specs, amend picks the one on the current branch', () => {
  const w = world('md')
  const other = w.newTask()
  const o = w.newSpec(other, 'other', MD_SPEC, 'approved')
  const oBefore = fs.readFileSync(o.file, 'utf8')
  pushed(w, w.task, 'feat/other-work')
  pushed(w, other, 'feat/refund')
  onBranch(w, 'feat/refund')
  const r = w.bake(['spec', 'amend'], { input: input(draft('결제', 'dependsOn', '환불 요청')) })
  assert.equal(r.status, 0, r.stderr + r.stdout)
  assert.match(fs.readFileSync(o.file, 'utf8'), /### M4\. 결제 dependsOn 환불 요청/)
  assert.equal(w.read(), w.before)
  assert.notEqual(fs.readFileSync(o.file, 'utf8'), oBefore)
  assert.equal(JSON.parse(fs.readFileSync(w.amendments(o.id), 'utf8').trim()).task, other)
  assert.equal(fs.existsSync(w.amendments()), false)
  assert.match(r.stdout, new RegExp(`^task ${other} \\(current branch feat/refund\\)$`, 'm'))
})

test('D141: two open tasks with approved specs and none on the current branch are refused, naming both', () => {
  const w = world('md')
  const other = w.newTask()
  const o = w.newSpec(other, 'other', MD_SPEC, 'approved')
  const oBefore = fs.readFileSync(o.file, 'utf8')
  onBranch(w, 'feat/unrelated')
  const r = w.bake(['spec', 'amend'], { input: input(draft('결제', 'dependsOn', '환불 요청')) })
  assertRejected(w, r, /pass --task <id>: /)
  const said = (r.stdout + r.stderr).trim()
  assert.ok(said.includes(w.task) && said.includes(other), said)
  assert.equal(fs.readFileSync(o.file, 'utf8'), oBefore)
  assert.equal(fs.existsSync(w.amendments(o.id)), false)
})

test('D141: with no open task that has an approved spec, amend without --task is refused', () => {
  const w = world('md')
  assert.equal(w.bake(['task', 'end', w.task, 'abandoned']).status, 0)
  const drafting = w.newTask()
  w.newSpec(drafting, 'drafting', MD_SPEC, null)
  assertRejected(w, w.bake(['spec', 'amend'], { input: input(draft('결제', 'dependsOn', '환불 요청')) }), /no open task has an approved spec/)
})
