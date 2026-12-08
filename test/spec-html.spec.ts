// D119 (A154, A155): a /bake spec written as one HTML file reads as the same blocks, fields and relations as the
// Markdown block format, and the index, check, show, evidence and title rules work on it unchanged.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkSpec, closure, parseSpec, renderFragment, renderIndex, replaceIndex, setEvidence } from '../lib/specblocks.ts'
import type { ParsedSpec } from '../lib/specblocks.ts'
import { htmlToText, isHtmlSpec } from '../lib/spechtml.ts'
import { specTitle } from '../lib/record/docs.ts'
import { blankEvidence } from '../lib/review.ts'
import { specFileCandidates } from '../lib/speclayout.ts'

const ID = '2026-12-04-html-sample'

const md = `# Spec: html sample

<!-- bake: index -->
<!-- bake: index end -->

## 1. Problem

### X1. 저장소 사실
- source: lib/a.ts

본문.

## 2. Intent

사람이 원하는 것.

## 3. Non-goals

없음.

## 4. Design

### I1. 불변
- by: 가정
- basis: X1

언제나 참.

## 5. Decisions

### D1. 결정
- by: 사람 (interview 2026-12-04)
- status: decided
- area: global
- basis: X1, I1

D1 본문은 X1에 기댄다.

## 6. Failure and boundary behavior

### F1. 실패
- basis: D1

실패 때 동작.

## 7. What could be wrong

### R1. 위험
- basis: X1

틀리면.

## 8. Acceptance criteria

### A1. 조건
- covers: D1, I1, F1
- check: test/a.spec.ts
- evidence:

WHEN 부르면 THEN 된다.

## 9. Open decisions

### O1. 질문
- decides: D1

권장안.
`

const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Spec: html sample</title>
<style>
.block { color: #A5A5A5; } /* D9 here is not a reference */
</style>
</head>
<body>
<h1>Spec: html sample</h1>
<section data-role="tldr">
<h2>요약 (TL;DR)</h2>
<ol>
<li>D1(결정)이 바뀐다. a &lt; b &amp; c</li>
</ol>
</section>
<details>
<summary>Index</summary>
<!-- bake: index -->
<!-- bake: index end -->
</details>
<section data-section="1">
<h2>1. Problem</h2>
<article class="block" id="X1"
  data-source="lib/a.ts">
<h3>X1. 저장소 사실</h3>
<p>본문.</p>
</article>
</section>
<section data-section="2">
<h2>2. Intent</h2>
<p>사람이 원하는 것.</p>
</section>
<section data-section="3">
<h2>3. Non-goals</h2>
<p>없음.</p>
</section>
<section data-section="4">
<h2>4. Design</h2>
<article class="block" id="I1"
  data-by="가정"
  data-basis="X1">
<h3>I1. 불변</h3>
<p>언제나 참.</p>
</article>
</section>
<section data-section="5">
<h2>5. Decisions</h2>
<figure class="viz">
<svg role="img" viewBox="0 0 10 10"><title>흐름</title><path
  d="M0 0 A5 5 0 0 1 10 10"/></svg>
<figcaption>흐름 그림.</figcaption>
</figure>
<article class="block" id="D1"
  data-by="사람 (interview 2026-12-04)"
  data-status="decided"
  data-area="global"
  data-basis="X1, I1">
<h3>D1. 결정</h3>
<p>D1 본문은 X1에 기댄다.</p>
</article>
</section>
<section data-section="6">
<h2>6. Failure and boundary behavior</h2>
<article class="block" id="F1"
  data-basis="D1">
<h3>F1. 실패</h3>
<p>실패 때 동작.</p>
</article>
</section>
<section data-section="7">
<h2>7. What could be wrong</h2>
<article class="block" id="R1"
  data-basis="X1">
<h3>R1. 위험</h3>
<p>틀리면.</p>
</article>
</section>
<section data-section="8">
<h2>8. Acceptance criteria</h2>
<article class="block" id="A1"
  data-covers="D1, I1, F1"
  data-check="test/a.spec.ts"
  data-evidence="">
<h3>A1. 조건</h3>
<p>WHEN 부르면 THEN 된다.</p>
</article>
</section>
<section data-section="9">
<h2>9. Open decisions</h2>
<article class="block" id="O1"
  data-decides="D1">
<h3>O1. 질문</h3>
<p>권장안.</p>
</article>
</section>
</body>
</html>
`

const parse = (text: string, ext: 'md' | 'html') => parseSpec(ID, { path: `specs/${ID}/spec.${ext}`, text })
const shape = (s: ParsedSpec) => s.blocks.map((b) => ({ id: b.id, kind: b.kind, title: b.title, section: b.section, fields: b.fields.map((f) => [f.name, f.value]) }))
const reasons = (r: ReturnType<typeof checkSpec>) => r.errors.map((e) => `${e.id}: ${e.reason}`).sort()
const indexed = (text: string, ext: 'md' | 'html') => replaceIndex(text, renderIndex(parse(text, ext)))!

test('A154 (1): the HTML spec reads as the same blocks, fields and sections as the Markdown spec', () => {
  assert.equal(isHtmlSpec(html), true)
  assert.equal(isHtmlSpec(md), false)
  const h = parse(html, 'html')
  assert.equal(h.format, 'blocks')
  assert.deepEqual(shape(h), shape(parse(md, 'md')))
  assert.equal(h.blocks.find((b) => b.id === 'X1')!.section, 1)
})

test('A154 (2): the same mistakes give the same check errors in both forms', () => {
  const breakIt = (t: string, ext: 'md' | 'html') =>
    ext === 'md'
      ? t.replace('- status: decided\n', '').replace('D1 본문은 X1에 기댄다.', 'D1 본문은 X1과 R1에 기댄다.').replace('- covers: D1, I1, F1', '- covers: I1, F1')
      : t.replace('  data-status="decided"\n', '').replace('D1 본문은 X1에 기댄다.', 'D1 본문은 X1과 R1에 기댄다.').replace('data-covers="D1, I1, F1"', 'data-covers="I1, F1"')
  const m = checkSpec(parse(indexed(breakIt(md, 'md'), 'md'), 'md'))
  const h = checkSpec(parse(indexed(breakIt(html, 'html'), 'html'), 'html'))
  assert.deepEqual(reasons(h), reasons(m))
  assert.ok(reasons(h).includes('D1: 필수 필드가 없다: status'))
  assert.ok(reasons(h).includes('D1: 관계 필드에 없는 참조: R1'))
  assert.ok(reasons(h).includes('D1: 덮는 수용 조건이 없다'))
})

test('A154 (3)(4): an HTML table index makes check pass; tags, head and SVG letters are no references; a body change is stale', () => {
  const index = renderIndex(parse(html, 'html'))
  assert.match(index, /<table>/)
  assert.doesNotMatch(index, /^\|/m)
  const text = indexed(html, 'html')
  const r = checkSpec(parse(text, 'html'))
  assert.deepEqual(r.lines, [])
  assert.equal(r.exitCode, 0)
  const stale = checkSpec(parse(text.replace('D1 본문은 X1에 기댄다.', 'D1 본문은 X1에 더 기댄다.'), 'html'))
  assert.ok(reasons(stale).includes('D1: 색인 오래됨: 본문이 바뀌었다'))
})

test('A154: an article with no closing tag is an error and ends before the next block', () => {
  const open = indexed(html.replace('<p>틀리면.</p>\n</article>', '<p>틀리면.</p>'), 'html')
  const s = parse(open, 'html')
  assert.ok(reasons(checkSpec(s)).includes('R1: 블록이 닫히지 않았다'))
  assert.ok(!s.blocks.find((b) => b.id === 'R1')!.text.includes('8. Acceptance'))
})

test('A154 (5): the size warning does not count the style in <head>', () => {
  const big = html.replace('</style>', `/* ${'x'.repeat(50000)} */\n</style>`)
  const r = checkSpec(parse(indexed(big, 'html'), 'html'))
  assert.deepEqual(r.warnings, [])
})

test('A154 (6): htmlToText gives the Markdown block form with entities resolved; show prints that text', () => {
  const t = htmlToText(html)
  assert.match(t, /^# Spec: html sample$/m)
  assert.match(t, /^### D1\. 결정\n- by: 사람 \(interview 2026-12-04\)\n- status: decided\n- area: global\n- basis: X1, I1\n/m)
  assert.match(t, /a < b & c/)
  assert.doesNotMatch(t, /<[a-z/!]/i)
  assert.doesNotMatch(t, /A5 5/)
  const h = parse(indexed(html, 'html'), 'html')
  const shown = renderFragment(closure([h], ID, ['A1']))
  assert.match(shown, /^### A1\. 조건$/m)
  assert.match(shown, /^- evidence:$/m)
  assert.match(shown, /^## 2\. Intent\n\n?사람이 원하는 것\.$/m)
  assert.doesNotMatch(shown, /<article|<p>/)
})

test('A154 (7): specTitle reads the <h1> of an HTML spec', () => {
  assert.equal(specTitle(html), 'Spec: html sample')
  assert.equal(specTitle(md), 'Spec: html sample')
})

test('A155: setEvidence changes only the data-evidence value, escaped; blankEvidence sees only that change', () => {
  const before = indexed(html, 'html')
  const after = setEvidence(before, 'A1', 'test/a.spec.ts: "ok" <b> & more')!
  assert.ok(after)
  assert.match(after, /^ {2}data-evidence="test\/a\.spec\.ts: &quot;ok&quot; &lt;b&gt; &amp; more">$/m)
  const a1 = parse(after, 'html').blocks.find((b) => b.id === 'A1')!
  assert.equal(a1.fields.find((f) => f.name === 'evidence')!.value, 'test/a.spec.ts: "ok" <b> & more')
  const changedLines = after.split('\n').filter((l, i) => l !== before.split('\n')[i])
  assert.equal(changedLines.length, 1)
  assert.equal(blankEvidence(after), blankEvidence(before))
  assert.notEqual(blankEvidence(after.replace('권장안.', '권장안!')), blankEvidence(before))
  assert.deepEqual(checkSpec(parse(after, 'html')).lines, [])
})

test('D119 (1): the spec file is the .html beside the template .md path, then the .md', () => {
  assert.deepEqual(specFileCandidates('/s/x/spec.md'), ['/s/x/spec.html', '/s/x/spec.md'])
  assert.deepEqual(specFileCandidates('docs/specs/x.md'), ['docs/specs/x.html', 'docs/specs/x.md'])
  assert.deepEqual(specFileCandidates('docs/specs/x.html'), ['docs/specs/x.html'])
})

test('D119: a ``` line in an HTML spec does not hide its index', () => {
  const t = html.replace('<!-- bake: index -->', '<pre>\n```ts\n</pre>\n<!-- bake: index -->')
  const h = parse(t, 'html')
  assert.equal(h.format, 'blocks')
  assert.notEqual(replaceIndex(t, renderIndex(h)), null)
})

test('D119 (5): htmlToText keeps a <pre> block as written, in a code fence', () => {
  const t = htmlToText('<!DOCTYPE html>\n<body>\n<p>코드:</p>\n<pre><code>  if (a &lt; b) {\n    y()\n  }</code></pre>\n<p>끝.</p>\n</body>\n')
  assert.equal(t, '코드:\n\n```\n  if (a < b) {\n    y()\n  }\n```\n\n끝.\n')
})

test('D136: an HTML M block in Design reads as kind M with its fields and passes check', () => {
  const m = '<article class="block" id="M1"\n  data-from="주문"\n  data-rel="hasRefund"\n  data-to="환불 요청"\n  data-at="lib/order.ts#Order">\n<h3>M1. 주문은 환불 요청을 가진다</h3>\n</article>\n'
  const text = html.replace('<h3>I1. 불변</h3>\n<p>언제나 참.</p>\n</article>\n', (x) => x + m)
  const s = parse(text, 'html')
  const b = s.blocks.find((x) => x.id === 'M1')
  assert.equal(b?.kind, 'M')
  assert.equal(b?.section, 4)
  assert.deepEqual(b?.fields.map((f) => f.name), ['from', 'rel', 'to', 'at'])
  assert.deepEqual(reasons(checkSpec(parse(indexed(text, 'html'), 'html'))), reasons(checkSpec(parse(indexed(html, 'html'), 'html'))))
})
