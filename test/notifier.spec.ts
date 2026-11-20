// D113: a blocking item's notification goes through bake's notifier app; clicking it reaches the item.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')

function world() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-notifier-'))
  const home = path.join(dir, 'home')
  fs.mkdirSync(home)
  const log = path.join(dir, 'calls.log')
  const fake = (name: string) => {
    const f = path.join(dir, name)
    fs.writeFileSync(f, `#!/bin/sh\necho "${name} $*" >> ${log}\n`)
    fs.chmodSync(f, 0o755)
    return f
  }
  const env = { ...process.env, HOME: dir, BAKE_HOME: home, BAKE_NO_NOTIFY: '', BAKE_NO_LAUNCHCTL: '1', BAKE_CLAUDE_BIN: '/usr/bin/true', BAKE_OPEN: fake('open'), BAKE_OSASCRIPT: fake('osascript'), BAKE_OSACOMPILE: fake('osacompile') }
  const bake = (args: string[], cwd = dir) => spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd, encoding: 'utf8', env })
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : [])
  return { dir, home, env, bake, calls }
}

test('D113: with the notifier app a notification is queued and the app is started; next hands it over once', { skip: process.platform !== 'darwin' }, () => {
  const w = world()
  fs.mkdirSync(path.join(w.home, 'bin', 'Bake Notifier.app'), { recursive: true })
  const script = `import { notify } from ${JSON.stringify(path.join(ROOT, 'lib/node/notify.ts'))}\nnotify('bake: tool', 'failed: x', { project: 'tool', item_id: 'failed-1', task_id: 'T1' })`
  const r = spawnSync('node', ['--input-type=module', '-e', script], { encoding: 'utf8', env: w.env })
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(w.calls(), [`open -g ${path.join(w.home, 'bin', 'Bake Notifier.app')}`])
  assert.equal(w.bake(['notifier', 'next']).stdout, 'post\nbake: tool\nfailed: x\n')
  assert.equal(w.bake(['notifier', 'next']).stdout, 'none\n')
  // The log of what was sent stays.
  assert.equal(fs.readFileSync(path.join(w.home, 'notifications.jsonl'), 'utf8').trim().split('\n').length, 1)
})

test('D113: click opens the last item task in Terminal, or brings Claude forward when it has none', { skip: process.platform !== 'darwin' }, () => {
  const w = world()
  // A task record for the click to resume.
  const repo = path.join(w.dir, 'tool')
  fs.mkdirSync(repo)
  spawnSync('git', ['init', '-q'], { cwd: repo })
  spawnSync('git', ['remote', 'add', 'origin', 'https://github.com/me/tool.git'], { cwd: repo })
  fs.mkdirSync(path.join(w.home, 'tool', 'tasks', 'T1'), { recursive: true })
  fs.writeFileSync(path.join(w.home, 'tool', 'tasks', 'T1', 'events.jsonl'), JSON.stringify({ type: 'started', at: 1, session_id: 'sess-1' }) + '\n')
  fs.writeFileSync(path.join(w.home, 'tool', 'project.json'), JSON.stringify({ repo, remote: 'https://github.com/me/tool.git' }))
  fs.mkdirSync(path.join(w.home, 'bin', 'notifier'), { recursive: true })
  fs.writeFileSync(path.join(w.home, 'bin', 'notifier', 'last.json'), JSON.stringify({ title: 't', message: 'm', project: 'tool', item_id: 'failed-1', task_id: 'T1' }))
  assert.equal(w.bake(['notifier', 'click']).status, 0)
  assert.match(w.calls().join('\n'), /osascript .*--resume.*sess-1/)
  fs.writeFileSync(path.join(w.home, 'bin', 'notifier', 'last.json'), JSON.stringify({ title: 't', message: 'm', project: 'tool', item_id: 'pr-1', task_id: null }))
  assert.equal(w.bake(['notifier', 'click']).status, 0)
  assert.equal(w.calls().at(-1), 'open -a Claude')
})

test('D113: setup builds the notifier app with osacompile; the script calls notifier next and click', { skip: process.platform !== 'darwin' }, () => {
  const w = world()
  const r = w.bake(['setup', '--no-agent'])
  assert.equal(r.status, 0, r.stderr)
  const call = w.calls().find((l) => l.startsWith('osacompile'))!
  assert.match(call, /-o .*Bake Notifier\.app/)
  const src = fs.readFileSync(path.join(w.home, 'bin', 'notifier', 'notifier.applescript'), 'utf8')
  assert.match(src, /notifier next/)
  assert.match(src, /notifier click/)
  assert.match(src, /display notification/)
  assert.match(r.stdout, /notifications: .*Bake Notifier\.app/)
})
