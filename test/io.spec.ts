// spec 2026-11-24-arch-restructure A5 (D2, I8, F2, F7): Reader, MtimeCache and the shared loaders.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { MtimeCache, loadAdapters, loadSpecTitle, loadState, loadTaskRecord, parseTaskRecord, readOnce } from '../lib/io.ts'
import type { Reader } from '../lib/io.ts'
import { nodeReader } from '../lib/node/reader.ts'
import { foldRecord } from '../lib/record/fold.ts'
import { parseEvents } from '../lib/record/fold.ts'

// A fake Reader over an in-memory table. `fail` makes read throw for that path.
function fake(files: Record<string, { mtime: number; text: string }>, fail = new Set<string>()) {
  const reads: string[] = []
  const reader: Reader = {
    async stat(p) {
      return p in files ? files[p].mtime : null
    },
    async read(p) {
      reads.push(p)
      if (fail.has(p) || !(p in files)) throw new Error('EIO ' + p)
      return files[p].text
    },
  }
  return { reader, reads, files, fail }
}

test('A5: the same mtime reads once', async () => {
  const f = fake({ '/a': { mtime: 1, text: 'one' } })
  const cache = new MtimeCache(f.reader, (t) => t.toUpperCase())
  const first = await cache.get('/a')
  assert.deepEqual(first, { value: 'ONE', mtime: 1, changed: true })
  const second = await cache.get('/a')
  assert.deepEqual(second, { value: 'ONE', mtime: 1, changed: false })
  assert.equal(f.reads.length, 1)
  f.files['/a'] = { mtime: 2, text: 'two' }
  assert.deepEqual(await cache.get('/a'), { value: 'TWO', mtime: 2, changed: true })
  assert.equal(f.reads.length, 2)
})

test('A5: paths are cached apart', async () => {
  const f = fake({ '/a': { mtime: 1, text: 'a' }, '/b': { mtime: 1, text: 'b' } })
  const cache = new MtimeCache(f.reader, (t) => t)
  assert.equal((await cache.get('/a')).value, 'a')
  assert.equal((await cache.get('/b')).value, 'b')
  await cache.get('/a')
  await cache.get('/b')
  assert.deepEqual(f.reads, ['/a', '/b'])
})

test('F2: stat null is absent and drops the last value', async () => {
  const f = fake({ '/a': { mtime: 1, text: 'one' } })
  const cache = new MtimeCache(f.reader, (t) => t)
  assert.deepEqual(await cache.get('/missing'), { value: null, mtime: null, changed: false })
  await cache.get('/a')
  delete f.files['/a']
  assert.deepEqual(await cache.get('/a'), { value: null, mtime: null, changed: true })
  assert.deepEqual(await cache.get('/a'), { value: null, mtime: null, changed: false })
  assert.equal(f.reads.length, 1)
})

test('F2: a stat that throws counts as absent', async () => {
  const reader: Reader = {
    async stat() {
      throw new Error('EACCES')
    },
    async read() {
      return 'x'
    },
  }
  assert.deepEqual(await new MtimeCache(reader, (t) => t).get('/a'), { value: null, mtime: null, changed: false })
})

test('F2: a read error keeps the last value, else empty, and reads again', async () => {
  const f = fake({ '/a': { mtime: 1, text: 'one' } })
  const cache = new MtimeCache(f.reader, (t) => t)
  f.fail.add('/a')
  assert.deepEqual(await cache.get('/a'), { value: null, mtime: null, changed: false })
  f.fail.delete('/a')
  assert.deepEqual(await cache.get('/a'), { value: 'one', mtime: 1, changed: true })
  f.files['/a'] = { mtime: 2, text: 'two' }
  f.fail.add('/a')
  assert.deepEqual(await cache.get('/a'), { value: 'one', mtime: 1, changed: false })
  f.fail.delete('/a')
  assert.deepEqual(await cache.get('/a'), { value: 'two', mtime: 2, changed: true })
})

test('F2: a parse error counts as a read error', async () => {
  const f = fake({ '/a': { mtime: 1, text: '{' } })
  const cache = new MtimeCache(f.reader, (t) => JSON.parse(t) as unknown)
  assert.deepEqual(await cache.get('/a'), { value: null, mtime: null, changed: false })
  f.files['/a'] = { mtime: 2, text: '{"x":1}' }
  assert.deepEqual(await cache.get('/a'), { value: { x: 1 }, mtime: 2, changed: true })
})

test('forget drops one path', async () => {
  const f = fake({ '/a': { mtime: 1, text: 'one' } })
  const cache = new MtimeCache(f.reader, (t) => t)
  await cache.get('/a')
  cache.forget('/a')
  assert.deepEqual(await cache.get('/a'), { value: 'one', mtime: 1, changed: true })
  assert.equal(f.reads.length, 2)
})

const record = [
  JSON.stringify({ type: 'created', at: 1000, mode: 'interactive', title: 'add', project: 'demo' }),
  JSON.stringify({ type: 'spec', at: 1001, spec_id: '2026-10-23-add' }),
  '{"type":"bro',
].join('\n')

test('task record loader parses as parseEvents does, null when unreadable', async () => {
  const f = fake({ '/t/events.jsonl': { mtime: 1, text: record } })
  const rec = await loadTaskRecord(f.reader, '/t/events.jsonl', 't1')
  assert.ok(rec)
  assert.deepEqual(rec.view, foldRecord('t1', parseEvents(record).events))
  assert.equal(rec.brokenLast, parseEvents(record).brokenLast)
  assert.equal(rec.lineCount, parseEvents(record).events.length)
  assert.equal(await loadTaskRecord(f.reader, '/none', 't1'), null)
  const parsed = await readOnce(f.reader, '/t/events.jsonl', parseTaskRecord)
  assert.deepEqual(parsed?.forTask('t1').view, foldRecord('t1', parseEvents(record).events))
})

test('spec title loader takes the first heading, null when unreadable', async () => {
  const f = fake({ '/s/spec.md': { mtime: 1, text: '```\n# not\n```\n# Add subtract\n' } })
  assert.equal(await loadSpecTitle(f.reader, '/s/spec.md'), 'Add subtract')
  assert.equal(await loadSpecTitle(f.reader, '/none'), null)
})

test('state loader parses JSON, null when unreadable or broken', async () => {
  const f = fake({ '/st.json': { mtime: 1, text: '{"task_id":"t1"}' }, '/bad.json': { mtime: 1, text: '{' } })
  assert.deepEqual(await loadState<{ task_id: string }>(f.reader, '/st.json'), { task_id: 't1' })
  assert.equal(await loadState(f.reader, '/bad.json'), null)
  assert.equal(await loadState(f.reader, '/none'), null)
})

const good = (project: string) => JSON.stringify({ project, status: 'approved', stage_map: [], graph: { nodes: [], routes: [] } })

test('F7: the adapter list keeps valid .json files in name order', async () => {
  const f = fake({
    '/ad/b.json': { mtime: 1, text: good('b') },
    '/ad/a.json': { mtime: 1, text: good('a') },
    '/ad/broken.json': { mtime: 1, text: '{' },
    '/ad/invalid.json': { mtime: 1, text: JSON.stringify({ project: 'bad key!' }) },
    '/ad/notes.txt': { mtime: 1, text: good('c') },
    '/ad/x.json.tmp': { mtime: 1, text: good('d') },
  })
  const names = ['b.json', 'notes.txt', 'broken.json', 'a.json', 'invalid.json', 'x.json.tmp']
  const got = await loadAdapters(f.reader, '/ad', names)
  assert.deepEqual(
    got.map((l) => [l.file, l.adapter.project]),
    [
      ['/ad/a.json', 'a'],
      ['/ad/b.json', 'b'],
    ],
  )
})

test('F7: no adapter folder gives an empty list', async () => {
  const f = fake({})
  assert.deepEqual(await loadAdapters(f.reader, '/ad', null), [])
  assert.deepEqual(await loadAdapters(f.reader, '/ad', []), [])
})

test('node Reader: stat gives mtime or null, read gives text, both as settled promises', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-io-'))
  try {
    const file = path.join(dir, 'a.txt')
    fs.writeFileSync(file, 'hello')
    const statP = nodeReader.stat(file)
    assert.ok(statP instanceof Promise)
    assert.equal(await statP, fs.statSync(file).mtimeMs)
    assert.equal(await nodeReader.stat(path.join(dir, 'none')), null)
    assert.equal(await nodeReader.read(file), 'hello')
    await assert.rejects(nodeReader.read(path.join(dir, 'none')))
    // The sync fs call has already run when the promise is made: a later change does not leak in.
    const readP = nodeReader.read(file)
    fs.writeFileSync(file, 'changed')
    assert.equal(await readP, 'hello')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('lib/io.ts imports no node: module', () => {
  const src = fs.readFileSync(new URL('../lib/io.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /from\s+['"]node:/)
  assert.doesNotMatch(src, /from\s+['"]\.\/node\//)
})

// Task 5 (I8): node reads the task record, state files and spec files through the shared loaders and nodeReader.
test('node taskRecord and existingRecord go through the task record loader', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-io-home-'))
  const prev = process.env.BAKE_HOME
  process.env.BAKE_HOME = home
  try {
    const { taskRecord, existingRecord, eventsFile } = await import('../lib/node/tasks.ts')
    const file = eventsFile('demo', 't1')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, record)
    const ev = taskRecord('demo', 't1')
    assert.ok(ev instanceof Promise)
    assert.deepEqual((await ev).view, (await loadTaskRecord(nodeReader, file, 't1'))?.view)
    assert.equal((await ev).brokenLast, true)
    assert.deepEqual((await existingRecord('demo', 't1'))?.view, foldRecord('t1', parseEvents(record).events))
    const none = await taskRecord('demo', 'none')
    assert.deepEqual([none.view, none.brokenLast, none.lineCount], [foldRecord('none', []), false, 0])
    assert.equal(await existingRecord('demo', 'none'), null)
  } finally {
    if (prev === undefined) delete process.env.BAKE_HOME
    else process.env.BAKE_HOME = prev
    fs.rmSync(home, { recursive: true, force: true })
  }
})

test('node readState goes through the state loader, else an empty state', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-io-home-'))
  const prevTask = process.env.BAKE_TASK_ID
  delete process.env.BAKE_TASK_ID
  try {
    const { readState, stateFile } = await import('../lib/node/stagefile.ts')
    const p = { key: 'demo', dirs: { state: path.join(home, 'state') } } as Parameters<typeof readState>[0]
    fs.mkdirSync(p.dirs.state, { recursive: true })
    fs.writeFileSync(stateFile(p, 's1'), '{"session_id":"s1","task_id":"t1"}')
    const st = readState(p, 's1')
    assert.ok(st instanceof Promise)
    assert.deepEqual(await st, await loadState(nodeReader, stateFile(p, 's1')))
    fs.writeFileSync(stateFile(p, 's2'), '{')
    const empty = await readState(p, 's2')
    assert.equal(empty.session_id, 's2')
    assert.equal(empty.task_id, null)
  } finally {
    if (prevTask !== undefined) process.env.BAKE_TASK_ID = prevTask
    fs.rmSync(home, { recursive: true, force: true })
  }
})

test('node readSpecs reads spec files through nodeReader', async () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-io-repo-'))
  try {
    const { readSpecs } = await import('../lib/node/specs.ts')
    const id = '2026-11-24-demo'
    const dir = path.join(repo, 'docs', 'specs', id)
    fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'spec.md'), '# Demo\n\n## 1. Problem\n')
    fs.writeFileSync(path.join(dir, 'tasks', '1-first.md'), '## id\n1\n')
    const adapter = { project: 'demo', layout: { spec: `docs/specs/{id}/spec.md`, tasks: `docs/specs/{id}/tasks/{n}-{slug}.md` } } as unknown as Parameters<typeof readSpecs>[0]['adapter']
    const loaded = readSpecs({ adapter, repoRoot: repo, cwd: repo, dirs: { specs: path.join(repo, 'home-specs') } })
    assert.ok(loaded instanceof Promise)
    const got = await loaded
    assert.deepEqual(got.specs.map((s) => s.id), [id])
    assert.deepEqual(Object.keys(got.tasks ?? {}), [id])
    assert.equal(got.tasks![id].length, 1)
  } finally {
    fs.rmSync(repo, { recursive: true, force: true })
  }
})
