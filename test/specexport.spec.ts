import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { blockHash, parseSpec, parseTask } from '../lib/specblocks.ts'
import { exportSpec, renderSpecExport } from '../lib/specexport.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const FIXTURE = path.join(ROOT, 'test/fixtures/specexport')
const SPEC_ID = '2026-12-09-refund'
const SPEC_FILE = `docs/specs/${SPEC_ID}/spec.html`
const html = fs.readFileSync(path.join(FIXTURE, 'spec.html'), 'utf8')
const parse = () => parseSpec(SPEC_ID, { path: SPEC_FILE, text: html })

test('the fixture spec exports to the written JSON byte for byte, twice', () => {
  const expected = fs.readFileSync(path.join(FIXTURE, 'expected.json'), 'utf8')
  const first = renderSpecExport(parse())
  const second = renderSpecExport(parse())
  assert.equal(first, expected)
  assert.equal(second, first)
})

test('blocks come in file order with all eight kinds, at and replaces kept as written', () => {
  const out = exportSpec(parse())
  assert.deepEqual(out.blocks.map((b) => b.id), ['X1', 'I1', 'M1', 'D1', 'D2', 'F1', 'R1', 'A1', 'O1'])
  assert.deepEqual([...new Set(out.blocks.map((b) => b.kind))].sort(), ['A', 'D', 'F', 'I', 'M', 'O', 'R', 'X'])
  const m1 = out.blocks.find((b) => b.id === 'M1')!
  assert.deepEqual(m1.fields.map((f) => [f.name, f.value]), [
    ['from', '주문'], ['rel', 'hasRefund'], ['to', '환불 요청'], ['at', 'src/order.rs#Order, src/refund.rs:1-9@abc1234'],
  ])
  const d2 = out.blocks.find((b) => b.id === 'D2')!
  assert.deepEqual(d2.fields.at(-1), { name: 'replaces', value: 'D1', line: d2.line + 4 })
})

test('hash is blockHash and line is the title line of the block', () => {
  const spec = parse()
  const out = exportSpec(spec)
  const lines = html.split('\n')
  for (const b of out.blocks) {
    const parsed = spec.blocks.find((x) => x.id === b.id)!
    assert.equal(b.hash, blockHash(parsed))
    assert.match(lines[b.line - 1], new RegExp(`^<article class="block" id="${b.id}"`))
    assert.equal(b.title, parsed.title)
  }
})

test('HTML escapes in titles, field values and text turn back into characters', () => {
  const i1 = exportSpec(parse()).blocks.find((b) => b.id === 'I1')!
  assert.equal(i1.fields[0].value, '사람 ("같은 결과" & 같은 바이트)')
  assert.equal(i1.title, '환불 합계는 주문 금액을 넘지 않는다')
  assert.match(i1.text, /^합계 && 금액을 비교한다\.$/m)
  const x1 = exportSpec(parse()).blocks.find((b) => b.id === 'X1')!
  assert.equal(x1.text, '지금 <Order>에는 환불 칸이 없다.')
})

test('text is the body without the title and field lines, with tables, figures and options as plain text', () => {
  const out = exportSpec(parse())
  const text = (id: string) => out.blocks.find((b) => b.id === id)!.text
  assert.equal(text('D2'), ['표로 비교한다.', '', '|안 |잃는 것 |', '', '|주문 안 |주문 <행>이 커진다 |', '', '|옆 표 |join이 하나 는다 |'].join('\n'))
  assert.equal(text('I1'), ['합계 && 금액을 비교한다.', '', '(그림) 주문 하나에 환불 요청 여럿이 붙는다.'].join('\n'))
  assert.equal(text('O1'), [
    'refunds: 짧다.', '', '잃는 것: 다른 표와 이름이 겹칠 수 있다.', '',
    'order_refunds: 주문에 매인 것이 드러난다.', '', '잃는 것: 길다.',
  ].join('\n'))
  assert.equal(text('R1'), '')
  for (const b of out.blocks) {
    assert.doesNotMatch(b.text, /<\/?[a-z]/)
    assert.doesNotMatch(b.text, /^(###|- [a-z]+:)/m)
    assert.ok(!b.text.includes(b.title))
  }
})

test('the export has the contract keys and no time field', () => {
  const out = JSON.parse(renderSpecExport(parse()))
  assert.deepEqual(Object.keys(out), ['format', 'spec', 'file', 'blocks'])
  assert.equal(out.format, 1)
  assert.equal(out.spec, SPEC_ID)
  assert.equal(out.file, SPEC_FILE)
  for (const b of out.blocks) {
    assert.deepEqual(Object.keys(b), ['id', 'kind', 'title', 'text', 'file', 'line', 'hash', 'fields'])
    assert.equal(b.file, SPEC_FILE)
    for (const f of b.fields) assert.deepEqual(Object.keys(f), ['name', 'value', 'line'])
  }
  assert.doesNotMatch(renderSpecExport(parse()), /"(time|at_time|date|created|updated|exported)[a-z_]*"\s*:/i)
})

test('research blocks follow the spec blocks, each with its own file and line, so a basis link to them resolves', () => {
  const RESEARCH_FILE = `docs/specs/${SPEC_ID}/research/today.md`
  const research = { path: RESEARCH_FILE, text: '# today\n\n### X9. 다른 파일의 사실\n- source: a.ts:1-2@abc1234\n\n본문\n' }
  const out = exportSpec(parseSpec(SPEC_ID, { path: SPEC_FILE, text: html }, [research]))
  assert.deepEqual(out.blocks.map((b) => b.id), ['X1', 'I1', 'M1', 'D1', 'D2', 'F1', 'R1', 'A1', 'O1', 'X9'])
  assert.equal(out.file, SPEC_FILE)
  const x9 = out.blocks.at(-1)!
  assert.deepEqual({ kind: x9.kind, title: x9.title, file: x9.file, line: x9.line, text: x9.text }, { kind: 'X', title: '다른 파일의 사실', file: RESEARCH_FILE, line: 3, text: '본문' })
  assert.deepEqual(x9.fields, [{ name: 'source', value: 'a.ts:1-2@abc1234', line: 4 }])
  for (const b of out.blocks.slice(0, -1)) assert.equal(b.file, SPEC_FILE)
})

const task = (name: string, body: string) => parseTask(`docs/specs/${SPEC_ID}/tasks/${name}`, body)

test('work: one record per task file in the given order, with the block ids of units and the paths of files', () => {
  const tasks = [
    task('1-order.md', '# 1\n\n## units\nD1, I1, A1\n\n## files\n- `src/order.rs`\n- test/order.spec.ts (새 파일)\n'),
    task('2-refund.md', '# 2\n\n## units\nD2 (일부)\nF1\n\n## files\n- src/refund.rs\n'),
  ]
  const out = JSON.parse(renderSpecExport(parse(), tasks))
  assert.deepEqual(Object.keys(out), ['format', 'spec', 'file', 'blocks', 'work'])
  assert.equal(out.format, 1)
  assert.deepEqual(out.work, [
    { items: ['D1', 'I1', 'A1'], files: ['src/order.rs', 'test/order.spec.ts'] },
    { items: ['D2', 'F1'], files: ['src/refund.rs'] },
  ])
  assert.deepEqual(out.blocks, exportSpec(parse()).blocks)
})

test('work: repeated ids and paths are listed once, and ids the spec does not have are dropped', () => {
  const other = '2026-01-01-other'
  const tasks = [task('1-order.md', `# 1\n\n## units\nD1, D99, D1, ${other}:D2, ${SPEC_ID}:I1, Z1\n\n## files\n- src/order.rs\n- \`src/order.rs\`\n- src/refund.rs\n`)]
  assert.deepEqual(exportSpec(parse(), tasks).work, [{ items: ['D1', 'I1'], files: ['src/order.rs', 'src/refund.rs'] }])
})

test('work: a task without files, without units, or with only unknown ids gives no record', () => {
  const tasks = [
    task('1-no-files.md', '# 1\n\n## units\nD1\n'),
    task('2-no-units.md', '# 2\n\n## files\n- src/order.rs\n'),
    task('3-unknown.md', '# 3\n\n## units\nD99\n\n## files\n- src/order.rs\n'),
    task('4-kept.md', '# 4\n\n## units\nA1\n\n## files\n- src/refund.rs\n'),
  ]
  assert.deepEqual(exportSpec(parse(), tasks).work, [{ items: ['A1'], files: ['src/refund.rs'] }])
})

test('work: with no task file, or none that gives a record, the export has no work key and the same bytes as before', () => {
  const expected = fs.readFileSync(path.join(FIXTURE, 'expected.json'), 'utf8')
  assert.equal(renderSpecExport(parse(), []), expected)
  assert.equal(renderSpecExport(parse(), [task('1-no-files.md', '# 1\n\n## units\nD1\n')]), expected)
  assert.ok(!('work' in exportSpec(parse())))
})

test('lib/specexport.ts uses no node built-in module', () => {
  const src = fs.readFileSync(path.join(ROOT, 'lib/specexport.ts'), 'utf8')
  assert.doesNotMatch(src, /from\s+['"](node:|fs|path|os|child_process)['"/]/)
})
