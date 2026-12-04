// D119 (A156): `bake spec new` names spec.html, `bake spec skeleton` writes the styled skeleton once, and the
// reading commands take the .html file and still read a spec that has only spec.md.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { headlessBakeAllowed } from '../lib/headless.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const PENDING = '<!-- bake: pending -->'

function world() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-spec-html-')))
  const home = path.join(dir, 'home')
  const repo = path.join(dir, 'tool')
  fs.mkdirSync(repo)
  const env = { ...process.env, HOME: dir, BAKE_HOME: home, BAKE_NO_NOTIFY: '1', BAKE_HEADLESS: '' }
  const g = (...a: string[]) => spawnSync('git', a, { cwd: repo, encoding: 'utf8', env })
  g('init', '-q', '-b', 'main')
  g('remote', 'add', 'origin', 'https://github.com/me/tool.git')
  const bake = (...args: string[]) => spawnSync('node', [path.join(ROOT, 'bin', 'bake.ts'), ...args], { cwd: repo, encoding: 'utf8', env })
  return { dir, home, repo, bake }
}

// Replaces the pending marker of section n with the given HTML.
function fill(text: string, n: number, body: string): string {
  const at = text.indexOf(`<section data-section="${n}">`)
  const p = text.indexOf(PENDING, at)
  return text.slice(0, p) + body + text.slice(p + PENDING.length)
}

const block = (id: string, title: string, fields: [string, string][], body: string) =>
  [`<article class="block" id="${id}"`, ...fields.map(([k, v], i) => `  data-${k}="${v}"${i === fields.length - 1 ? '>' : ''}`), `<h3>${id}. ${title}</h3>`, `<p>${body}</p>`, '</article>'].join('\n')

test('A156 (1)(2): spec new names spec.html; skeleton writes the styled skeleton once', () => {
  const w = world()
  const r = w.bake('spec', 'new', 'html spec')
  assert.equal(r.status, 0, r.stderr)
  const s = JSON.parse(r.stdout)
  assert.equal(path.basename(s.spec), 'spec.html')
  assert.equal(fs.existsSync(s.spec), false)

  const k = w.bake('spec', 'skeleton', s.id)
  assert.equal(k.status, 0, k.stderr)
  const text = fs.readFileSync(s.spec, 'utf8')
  assert.ok(text.startsWith('<!DOCTYPE html>'))
  assert.match(text, /<meta http-equiv="Content-Security-Policy"/)
  const css = fs.readFileSync(path.join(ROOT, 'skills', 'bake', 'kit', 'spec.css'), 'utf8').trim()
  assert.ok(text.includes(css), 'the kit stylesheet is inlined')
  assert.doesNotMatch(text, /<link\b/)
  assert.match(text, /<!-- bake: index -->\n<!-- bake: index end -->/)
  for (let n = 1; n <= 9; n++) assert.match(text, new RegExp(`<section data-section="${n}">\\n<h2>${n}\\. [^<]+</h2>\\n${PENDING}\\n</section>`))
  assert.match(text, /data-role="tldr"/)
  assert.match(text, /data-role="glossary"/)

  fs.writeFileSync(s.spec, text + '<!-- edited -->')
  const again = w.bake('spec', 'skeleton', s.id)
  assert.equal(again.status, 0, again.stderr)
  assert.match(again.stdout, /exists/)
  assert.ok(fs.readFileSync(s.spec, 'utf8').endsWith('<!-- edited -->'))
  assert.notEqual(w.bake('spec', 'skeleton', 'not-a-spec-id').status, 0)
})

test('A156 (3): a filled skeleton passes index and check; show and text print block text without tags', () => {
  const w = world()
  const s = JSON.parse(w.bake('spec', 'new', 'filled').stdout)
  assert.equal(w.bake('spec', 'skeleton', s.id).status, 0)
  let t = fs.readFileSync(s.spec, 'utf8')
  t = t.replace(/<title>[^<]*<\/title>/, '<title>Filled</title>').replace(/<h1>[^<]*<\/h1>/, '<h1>Filled</h1>')
  t = t.replace(/(<section data-role="tldr">\n<h2>[^<]*<\/h2>\n)<!-- bake: pending -->/, '$1<ol><li>D1(결정)을 고른다.</li></ol>')
  t = t.replace(/(<section data-role="glossary">\n<h2>[^<]*<\/h2>\n)<!-- bake: pending -->/, '$1<p>풀이할 용어 없음</p>')
  t = fill(t, 1, block('X1', '사실', [['source', 'lib/a.ts']], '사실 본문.'))
  t = fill(t, 2, '<p>의도.</p>')
  t = fill(t, 3, '<p>없음.</p>')
  t = fill(t, 4, block('I1', '불변', [['by', '가정'], ['basis', 'X1']], '불변 본문.'))
  t = fill(t, 5, block('D1', '결정', [['by', '가정'], ['status', 'proposed'], ['basis', 'X1']], '결정 본문.'))
  t = fill(t, 6, block('F1', '실패', [['basis', 'D1']], '실패 본문.'))
  t = fill(t, 7, block('R1', '위험', [['basis', 'X1']], '위험 본문.'))
  t = fill(t, 8, block('A1', '조건', [['covers', 'D1, I1, F1'], ['check', 'test/a.spec.ts'], ['evidence', '']], '조건 본문.'))
  t = fill(t, 9, block('O1', '질문', [['decides', 'D1']], '권장안 &amp; 이유.'))
  assert.ok(!t.includes(PENDING))
  fs.writeFileSync(s.spec, t)

  const idx = w.bake('spec', 'index', s.id)
  assert.equal(idx.status, 0, idx.stdout + idx.stderr)
  const c = w.bake('spec', 'check', s.id)
  assert.equal(c.status, 0, c.stdout + c.stderr)
  assert.equal(c.stdout.trim(), '')

  const show = w.bake('spec', 'show', s.id, 'D1')
  assert.equal(show.status, 0, show.stderr)
  assert.match(show.stdout, /^### D1\. 결정$/m)
  assert.match(show.stdout, /^- status: proposed$/m)
  assert.doesNotMatch(show.stdout, /<article|<p>|<h3>/)

  const text = w.bake('spec', 'text', s.id)
  assert.equal(text.status, 0, text.stderr)
  assert.match(text.stdout, /^# Filled$/m)
  assert.match(text.stdout, /^### O1\. 질문\n- decides: D1\n/m)
  assert.match(text.stdout, /권장안 & 이유\./)
  assert.doesNotMatch(text.stdout, /<style|<article|<!--/)

  const list = w.bake('spec', 'list')
  assert.match(list.stdout, new RegExp(`^${s.id}  draft$`, 'm'))
})

test('A156 (4): a spec with only spec.md is still listed, checked and shown', () => {
  const w = world()
  const s = JSON.parse(w.bake('spec', 'new', 'old markdown').stdout)
  const md = s.spec.replace(/\.html$/, '.md')
  fs.writeFileSync(md, '# Old\n\n## 5. Decisions\n\n| ID | 결정 |\n|---|---|\n| D1 | 옛 결정 |\n')
  assert.match(w.bake('spec', 'list').stdout, new RegExp(`^${s.id}  draft$`, 'm'))
  const c = w.bake('spec', 'check', s.id)
  assert.equal(c.status, 0, c.stderr)
  assert.equal(c.stdout.trim(), 'format: sections')
  const show = w.bake('spec', 'show', s.id, 'D1')
  assert.equal(show.status, 0, show.stderr)
  assert.match(show.stdout, /옛 결정/)
  // A Markdown spec keeps its file: skeleton writes no HTML beside it.
  const k = w.bake('spec', 'skeleton', s.id)
  assert.equal(k.status, 0, k.stderr)
  assert.match(k.stdout, /exists/)
  assert.equal(fs.existsSync(s.spec), false)
})

test('A156 (5): an unattended run may call spec skeleton and spec text', () => {
  assert.equal(headlessBakeAllowed('spec', 'skeleton'), true)
  assert.equal(headlessBakeAllowed('spec', 'text'), true)
  assert.equal(headlessBakeAllowed('spec', 'new'), false)
})

test('A156 (6): task docs shows the .html spec when it is there, else the .md', () => {
  const w = world()
  const id = /task: (\S+)/.exec(w.bake('task', 'new', 'docs').stdout)![1]
  const s = JSON.parse(w.bake('spec', 'new', 'docs spec', '--task', id).stdout)
  const md = s.spec.replace(/\.html$/, '.md')
  const specLine = () => JSON.parse(w.bake('task', 'docs', id, '--json').stdout).find((d: { role: string }) => d.role === 'spec').path
  fs.writeFileSync(md, '# Old\n')
  assert.equal(specLine(), md)
  fs.writeFileSync(s.spec, '<!DOCTYPE html>\n<html><body><h1>New</h1></body></html>\n')
  assert.equal(specLine(), s.spec)
})

test('A156 (7): a flat layout spec new claims no folder; skeleton writes <id>.html beside the .md template', () => {
  const w = world()
  fs.mkdirSync(path.join(w.home, 'adapters'), { recursive: true })
  const adapter = { project: 'tool', match: { remote: 'github.com/me/tool' }, status: 'approved', stage_map: [], graph: { nodes: [], routes: [] }, layout: { spec: 'docs/specs/{id}.md' } }
  fs.writeFileSync(path.join(w.home, 'adapters', 'tool.json'), JSON.stringify(adapter))
  const r = w.bake('spec', 'new', 'flat one')
  assert.equal(r.status, 0, r.stderr)
  const s = JSON.parse(r.stdout)
  assert.equal(s.spec, path.join(w.repo, 'docs', 'specs', `${s.id}.html`))
  assert.equal(fs.existsSync(path.join(w.repo, 'docs', 'specs', `${s.id}.md`)), false)
  const k = w.bake('spec', 'skeleton', s.id)
  assert.equal(k.status, 0, k.stderr)
  assert.match(k.stdout, /skeleton written/)
  assert.ok(fs.statSync(s.spec).isFile())
})
