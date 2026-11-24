// spec 2026-11-24-arch-restructure A10 (I9): the CLI output people read stays the same through the restructure.
// Each case copies test/fixtures/cli-golden into a fresh temp folder (HOME, BAKE_HOME, CLAUDE_CONFIG_DIR, two git
// repositories and one folder outside git), runs bin/bake as a child process and compares exit code, stdout and
// stderr with test/fixtures/cli-golden/expected/<case>.txt.
//
// Volatile parts are replaced before the comparison: the temp folder (<tmp>), this checkout (<bake>), the plugin
// version on doctor's first line (<version>), the node version (<node>) and doctor's launchd value (<launchd>,
// "not loaded" on macOS with BAKE_NO_LAUNCHCTL=1 but "n/a" elsewhere). Fixture times are fixed epoch values in the
// past, so `task list` and its cleanup hint do not depend on the clock.
//
// To rewrite the expected files after a change the person chose (I9 exception): BAKE_GOLDEN_UPDATE=1 node --test test/cli-golden.spec.ts

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const FIXTURE = path.join(ROOT, 'test', 'fixtures', 'cli-golden')
const EXPECTED = path.join(FIXTURE, 'expected')
const UPDATE = process.env.BAKE_GOLDEN_UPDATE === '1'
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).version as string

type Where = 'tool' | 'kit' | 'loose'

// Copies `from` into `to`, replacing {{TMP}} in every file with the temp folder.
function copyTree(from: string, to: string, tmp: string): void {
  fs.mkdirSync(to, { recursive: true })
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, e.name)
    const dst = path.join(to, e.name)
    if (e.isDirectory()) copyTree(src, dst, tmp)
    else fs.writeFileSync(dst, fs.readFileSync(src, 'utf8').replaceAll('{{TMP}}', tmp))
  }
}

function world(): { tmp: string; env: NodeJS.ProcessEnv } {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-golden-')))
  const home = path.join(tmp, 'user')
  copyTree(path.join(FIXTURE, 'bake-home'), path.join(home, '.bake'), tmp)
  copyTree(path.join(FIXTURE, 'claude-config'), path.join(home, '.claude'), tmp)
  fs.mkdirSync(path.join(home, 'LaunchAgents'), { recursive: true })
  fs.mkdirSync(path.join(tmp, 'loose'))
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: home,
    BAKE_HOME: path.join(home, '.bake'),
    CLAUDE_CONFIG_DIR: path.join(home, '.claude'),
    BAKE_LAUNCH_AGENTS_DIR: path.join(home, 'LaunchAgents'),
    BAKE_NO_LAUNCHCTL: '1',
    BAKE_NO_NOTIFY: '1',
    GIT_CEILING_DIRECTORIES: tmp,
    GIT_CONFIG_NOSYSTEM: '1',
    TZ: 'UTC',
  }
  for (const name of ['tool', 'kit']) {
    const repo = path.join(tmp, name)
    copyTree(path.join(FIXTURE, 'repos', name), repo, tmp)
    for (const args of [['init', '-q', '-b', 'main'], ['remote', 'add', 'origin', `https://github.com/me/${name}.git`]]) {
      const r = spawnSync('git', args, { cwd: repo, encoding: 'utf8', env })
      assert.equal(r.status, 0, r.stderr)
    }
  }
  return { tmp, env }
}

function normalise(text: string, tmp: string): string {
  return text
    .replaceAll(tmp, '<tmp>')
    .replaceAll(ROOT, '<bake>')
    .replaceAll(process.version, '<node>')
    .replace(new RegExp(`^bake ${VERSION.replaceAll('.', '\\.')}$`, 'm'), 'bake <version>')
    .replace(/^( {2}launchd {4}).*$/m, '$1<launchd>')
}

function render(where: Where, args: string[], r: { status: number | null; stdout: string; stderr: string }, tmp: string): string {
  return [`$ bake ${args.join(' ')}`, `cwd: ${where}`, `exit: ${r.status}`, '--- stdout', normalise(r.stdout, tmp), '--- stderr', normalise(r.stderr, tmp)].join('\n')
}

const CASES: [name: string, where: Where, args: string[]][] = [
  ['tasks', 'tool', ['tasks']],
  ['tasks-project-lab', 'tool', ['tasks', '--project', 'lab']],
  ['task-list-tool', 'tool', ['task', 'list']],
  ['task-list-kit', 'kit', ['task', 'list']],
  ['task-list-loose', 'loose', ['task', 'list']],
  ['task-docs-tool', 'tool', ['task', 'docs', '20261118-fix-the-pane-a1b2']],
  ['task-docs-tool-json', 'tool', ['task', 'docs', '20261118-fix-the-pane-a1b2', '--json']],
  ['task-docs-tool-no-spec', 'tool', ['task', 'docs', '20261119-ship-docs-c3d4']],
  ['task-docs-kit', 'kit', ['task', 'docs', '20261122-kit-layout-8888']],
  ['task-docs-missing', 'tool', ['task', 'docs', '20261101-none-0000']],
  ['task-docs-no-id', 'tool', ['task', 'docs']],
  ['task-unknown', 'tool', ['task', 'bogus']],
  ['inbox', 'tool', ['inbox']],
  ['inbox-long', 'tool', ['inbox', '--long']],
  ['inbox-all', 'tool', ['inbox', '--all']],
  ['inbox-proposals', 'tool', ['inbox', '--proposals']],
  ['inbox-project-kit', 'tool', ['inbox', '--project', 'kit']],
  ['inbox-unknown', 'tool', ['inbox', 'bogus']],
  ['paths-tool', 'tool', ['paths']],
  ['paths-kit', 'kit', ['paths']],
  ['paths-loose', 'loose', ['paths']],
  ['doctor-tool', 'tool', ['doctor']],
  ['doctor-kit', 'kit', ['doctor']],
  ['doctor-loose', 'loose', ['doctor']],
  ['spec-list-tool', 'tool', ['spec', 'list']],
  ['spec-list-kit', 'kit', ['spec', 'list']],
  ['spec-list-loose', 'loose', ['spec', 'list']],
]

for (const [name, where, args] of CASES) {
  test(`A10 golden: bake ${args.join(' ')} (${where})`, () => {
    const { tmp, env } = world()
    const r = spawnSync(process.execPath, [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: path.join(tmp, where), encoding: 'utf8', env })
    const actual = render(where, args, r, tmp)
    const file = path.join(EXPECTED, `${name}.txt`)
    if (UPDATE) fs.writeFileSync(file, actual)
    assert.equal(actual, fs.readFileSync(file, 'utf8'))
  })
}

test('A10 golden: every expected file belongs to a case', () => {
  const names = new Set(CASES.map(([n]) => `${n}.txt`))
  assert.deepEqual(fs.readdirSync(EXPECTED).filter((f) => !names.has(f)), [])
})
