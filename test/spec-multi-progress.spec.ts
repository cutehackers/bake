// multi-spec-progress spec A-12 (A122): SPEC carries D73–D76, the A24(3) exception and the task-files record,
// and the /bake skill calls `bake task files` after writing task files and at accept.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const spec = fs.readFileSync(path.join(ROOT, 'docs', 'SPEC.md'), 'utf8')
const skill = fs.readFileSync(path.join(ROOT, 'skills', 'bake', 'SKILL.md'), 'utf8')

/** Text from a heading line to the next heading of the same or higher level. */
function section(text: string, heading: string): string {
  const start = text.indexOf(`\n${heading}\n`)
  assert.ok(start >= 0, `${heading} missing`)
  const level = heading.match(/^#+/)![0].length
  const rest = text.slice(start + heading.length + 2)
  const end = rest.search(new RegExp(`^#{1,${level}} `, 'm'))
  return end < 0 ? rest : rest.slice(0, end)
}

/** The §5 table row for a decision id. */
function decision(id: string): string {
  const row = spec.split('\n').find((l) => l.startsWith(`| ${id} |`))
  assert.ok(row, `${id} row missing`)
  return row
}

const flat = (s: string): string => s.replace(/\s+/g, ' ')

test('SPEC §5 has D73–D76 with what each decides', () => {
  assert.match(decision('D73'), /고르기 목록/)
  assert.match(decision('D73'), /고른 작업 보기/)
  assert.match(decision('D73'), /`\/bake-pane`/)
  assert.match(decision('D74'), /진행 요약/)
  assert.match(decision('D74'), /floor/)
  assert.match(decision('D75'), /`bake task files <task-id>/)
  assert.match(decision('D75'), /\[--spec <spec-id>\] \[--done <file>\]/)
  assert.match(decision('D75'), /`task-files`/)
  assert.match(decision('D76'), /무인 실행/)
  assert.match(decision('D76'), /`bake task files`/)
  assert.match(decision('D76'), /`--spec`/)
  for (const id of ['D73', 'D74', 'D75', 'D76']) assert.match(decision(id), /\[결정 2026-11-11: 사람\(spec gate/)
})

test('SPEC D18 and D45 point to D73 for the pane read exception', () => {
  const note = '(사람이 `/bake-pane`을 부르거나 고를 때는 D73)'
  assert.ok(decision('D18').includes(note), 'D18 lacks the D73 note')
  assert.ok(decision('D45').includes(note), 'D45 lacks the D73 note')
})

test('SPEC D20 lists bake task files as a writer of the task event record', () => {
  const d20 = decision('D20')
  const writers = d20.slice(d20.indexOf('`tasks/<task-id>/events.jsonl`'), d20.indexOf('inbox 항목은 만든 쪽'))
  assert.match(writers, /`bake task files`/)
})

test('SPEC §4.4 events.jsonl lines include task-files, §4.4.1 tasks row names bake task files', () => {
  const layout = section(spec, '### 4.4 Data layout')
  const at = layout.indexOf('tasks/<task-id>/events.jsonl')
  assert.ok(at >= 0)
  const block = layout.slice(at, layout.indexOf('tasks/<task-id>/run.lock'))
  assert.match(block, /task-files/)
  const row = section(spec, '### 4.4.1 File lifecycle (파일 수명)').split('\n').find((l) => l.startsWith('| `tasks/<task-id>/` |'))
  assert.ok(row, 'tasks/<task-id>/ row missing')
  assert.match(row, /`bake task files`/)
})

test('SPEC §4.6 describes the pick list and the picked task view', () => {
  const display = flat(section(spec, '### 4.6 Workflow position display'))
  assert.match(display, /고르기 목록/)
  assert.match(display, /고른 작업 보기/)
  assert.match(display, /Other open tasks/)
  assert.match(display, /D73/)
})

test('SPEC A24(3) holds until /bake-pane is called, and §10 has A111–A123', () => {
  const a24 = spec.split('\n').find((l) => l.startsWith('- A24.'))
  assert.ok(a24)
  assert.match(a24, /\(3\)[^(]*`\/bake-pane`을 부르기 전까지/)
  const acceptance = section(spec, '## 10. Acceptance criteria (완료 조건)')
  for (let n = 111; n <= 123; n++) assert.match(acceptance, new RegExp(`^- A${n}\\. `, 'm'), `A${n} missing`)
})

test('SKILL.md design-first records the task file count after writing them', () => {
  const route = flat(section(skill, '### design-first'))
  assert.match(route, /task files are written, run `bake task files <task-id>` once/)
  assert.match(route, /unattended run add `--spec <spec-id>`/)
})

test('SKILL.md accept records each accepted task file with --done', () => {
  const accept = flat(section(skill, '## 5. Accept, verify, review, hand off'))
  assert.match(accept, /For each accepted result of a task file, run `bake task files <task-id> --done <n>-<slug>\.md`/)
})
