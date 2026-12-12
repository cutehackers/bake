// 블록 형식 spec(D1–D7, D10, spec 2026-11-12-spec-format-units)을 읽고, 쓰인 관계를 검사하고, 색인을 만들고,
// 조각(closure)과 영향 범위(dependents)를 관계로 계산한다. 파일 경로가 아니라 문서 본문과 파싱한 값을 받는 순수 함수다.
// node 내장 모듈을 쓰지 않는다(해시와 UTF-8 길이도 여기서 직접 센다). HTML spec(main:D119)은 lib/spechtml.ts의 줄 꼴로 같은
// 블록과 필드를 읽는다.

import { BLOCK_END, BLOCK_START, FIELD_ATTR, bodyLine, escapeHtml, evidenceAttr, htmlToText, inlineText, isHtmlSpec, unescapeHtml, visibleLines } from './spechtml.ts'

export type BlockKind = 'D' | 'I' | 'A' | 'F' | 'R' | 'X' | 'O' | 'M'
export type SpecFormat = 'blocks' | 'sections'

export interface SourceFile { path: string; text: string }
export interface Field { name: string; value: string; line: number }

export interface Block {
  spec: string
  id: string
  kind: BlockKind
  title: string
  file: string
  /** 제목 줄(1부터). 절 형식의 표 행이면 그 행. */
  line: number
  /** 마지막 줄(포함). 끝의 빈 줄은 뺀다. */
  end: number
  fields: Field[]
  /** 제목부터 end까지의 줄('\n'로 이음). */
  text: string
  /** 블록이 든 `## <n>.` 절 번호. research 파일이나 번호 없는 절이면 null. */
  section: number | null
  /** HTML 블록이 `</article>` 없이 끝났다(main:D119). */
  open?: boolean
}

export interface ParsedSpec {
  id: string
  format: SpecFormat
  /** spec 파일 경로. */
  file: string
  files: SourceFile[]
  blocks: Block[]
  /** `## <n>. Intent` 절 전문(제목 포함). */
  intent: string | null
  nonGoals: string | null
  /** 색인 표시 줄 위치(spec 파일, 1부터, 포함). */
  index: { start: number; end: number } | null
}

export interface TaskItem { text: string; line: number }
export interface TaskPath { path: string; text: string; line: number; manual: boolean }
export interface TaskFile {
  path: string
  id: string | null
  title: string | null
  goal: string | null
  /** `units` 절의 참조. 절이 없으면 null(옛 task 파일). */
  units: { ref: string; line: number }[] | null
  files: TaskPath[]
  checks: TaskPath[]
  blockers: string | null
  /** 옛 task 파일의 `acceptance` 항목. 절이 없으면 null. */
  acceptance: TaskItem[] | null
  doneWhen: TaskItem[]
}

export interface Issue { file: string; line: number; id: string; reason: string }
export interface CheckResult {
  format: SpecFormat
  errors: Issue[]
  warnings: Issue[]
  /** `<file>:<line>: <ID>: <이유>` 줄(오류 다음 경고). 절 형식이면 `format: sections` 한 줄. */
  lines: string[]
  exitCode: 0 | 1
}
export interface CheckOptions {
  /** 참조와 `replaces`를 풀 다른 spec(별칭 문서는 id를 별칭으로 파싱해 넣는다). */
  others?: ParsedSpec[]
  /** 이 spec의 task 파일. 배치에 task 틀이 있을 때만 넘긴다(색인 task 칸과 (8) 규칙). */
  tasks?: TaskFile[]
  /** 저장소 루트 기준 경로가 있는지. 없으면 모두 없다고 본다. */
  exists?: (path: string) => boolean
}

export interface Fragment {
  spec: string
  notFound: string[]
  intent: string | null
  nonGoals: string | null
  global: Block[]
  closure: Block[]
  requested: Block[]
  covering: Block[]
}

export interface ImpactSpec { spec: string; blocks: Block[]; covering: Block[]; tasks: string[] }
export interface Impact { notFound: string[]; specs: ImpactSpec[] }

export const INDEX_START = '<!-- bake: index -->'
export const INDEX_END = '<!-- bake: index end -->'
export const BLOCK_BYTES = 2000
export const FILE_BYTES = 40000

export const FIELD_ORDER: Record<BlockKind, readonly string[]> = {
  D: ['by', 'status', 'area', 'basis', 'depends', 'replaces'],
  I: ['by', 'area', 'basis', 'replaces'],
  A: ['covers', 'check', 'evidence'],
  F: ['basis'],
  R: ['basis'],
  X: ['source', 'basis'],
  O: ['decides'],
  M: ['from', 'rel', 'to', 'at', 'by'],
}
export const REQUIRED: Record<BlockKind, readonly string[]> = {
  D: ['by', 'status'], I: ['by'], A: ['covers', 'check'], F: ['basis'], R: ['basis'], X: ['source'], O: ['decides'], M: ['from', 'rel', 'to'],
}
export const RELATION_FIELDS: readonly string[] = ['basis', 'depends', 'covers', 'replaces', 'decides']
const FOLLOW = ['basis', 'depends']
const STATUSES = ['proposed', 'decided']
/** 종류마다 놓이는 `## <n>.` 절 번호. X는 research 파일이나 §1. */
const SECTION_OF: Record<Exclude<BlockKind, 'X'>, number> = { I: 4, M: 4, D: 5, F: 6, R: 7, A: 8, O: 9 }
// D136: a minimap relation. `rel` is a lowerCamel verb phrase, `from`/`to` are concept names (not files), `at` lists code
// places. M blocks are not reference targets: prose such as "M4" in older specs stays plain text.
const REL = /^[a-z][A-Za-z0-9]*$/
// A file path: no space, a slash, and an extension or a trailing slash (`lib/order.ts`, `lib/order/`), or a bare
// code file name that starts in lower case (`order.ts`). Concept names such as `Node.js`, `CI/CD` or `API v1.2` pass.
const FILE_LIKE = /^(?=\S+$)(?:.*[/\\].*(?:\.[A-Za-z0-9]{1,5}|[/\\])|[a-z_][\w-]*\.(?:[cm]?[jt]sx?|dart|py|go|rs|java|kts?|swift|rb|php|cs|c|h|cpp|hpp|json|ya?ml|toml|md|html|css|scss|sql|sh))$/
// A code place: a path with `/` or `.` that does not end in `.` (so `e.g.` is prose), or a build file without an
// extension; then an optional `#Symbol` or `:lines@sha`.
const CODE_PLACE = /^(?:[^\s,#:@]*[/.][^\s,#:@]*[^\s,#:@.]|[A-Z][A-Za-z]*file|BUILD(?:\.bazel)?|WORKSPACE)(?:#[A-Za-z_$][\w$.]*|:\d+(?:-\d+)?@[0-9a-f]{7,40})?$/
const TRIED = /^시험 \((.+)\)$/

// §4.4.2, D85: `check` lists test file paths (no spaces), then optionally `수동: <할 일>` as free text. A shell
// command (`node --test …`) has spaces in a path item (D138).
function validCheck(v: string): boolean {
  const i = v.indexOf('수동:')
  const paths = (i < 0 ? v : v.slice(0, i)).split(',').map((x) => x.trim()).filter((x) => x !== '')
  if (i < 0 && paths.length === 0) return false
  return paths.every((x) => !/\s/.test(x))
}

// --- 바이트와 해시 ---

function codePoints(s: string, each: (cp: number) => void): void {
  for (const ch of s) each(ch.codePointAt(0)!)
}

/** UTF-8 바이트 수. */
export function utf8Length(s: string): number {
  let n = 0
  codePoints(s, (cp) => { n += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4 })
  return n
}

/** UTF-8 바이트 위의 FNV-1a 32비트, 16진 8자. */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5
  const byte = (b: number) => { h ^= b; h = Math.imul(h, 0x01000193) >>> 0 }
  codePoints(s, (cp) => {
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd
    if (cp < 0x80) byte(cp)
    else if (cp < 0x800) { byte(0xc0 | (cp >> 6)); byte(0x80 | (cp & 63)) }
    else if (cp < 0x10000) { byte(0xe0 | (cp >> 12)); byte(0x80 | ((cp >> 6) & 63)); byte(0x80 | (cp & 63)) }
    else { byte(0xf0 | (cp >> 18)); byte(0x80 | ((cp >> 12) & 63)); byte(0x80 | ((cp >> 6) & 63)); byte(0x80 | (cp & 63)) }
  })
  return h.toString(16).padStart(8, '0')
}

/** 블록 본문 해시(앞 8자). `evidence` 줄은 뺀다(D5, D8). */
export function blockHash(b: Block): string {
  const skip = new Set(b.fields.filter((f) => f.name === 'evidence').map((f) => f.line))
  const lines = b.text.split('\n').filter((_, i) => !skip.has(b.line + i))
  return fnv1a(lines.join('\n'))
}

// --- 참조 ---

const REF_BODY = '(?:([A-Za-z0-9][A-Za-z0-9._-]*):)?([DIAFRXO]\\d+)'
const REF_ANCHORED = new RegExp(`^${REF_BODY}$`)
const refScanner = () => new RegExp(`(?<![\\w.:/-])${REF_BODY}(?!\\w)`, 'g')

export interface Ref { spec: string | null; id: string }

/** `<ID>` 또는 `<spec-id>:<ID>`. `A-1` 꼴과 그 밖의 것은 null. */
export function parseRef(s: string): Ref | null {
  const m = REF_ANCHORED.exec(s.trim())
  return m ? { spec: m[1] ?? null, id: m[2] } : null
}

/** 문장 속 참조 낱말(접두어와 숫자). */
export function findRefs(line: string): { ref: string; index: number }[] {
  const out: { ref: string; index: number }[] = []
  for (const m of line.matchAll(refScanner())) out.push({ ref: m[0], index: m.index })
  return out
}

const keyOf = (b: Block) => `${b.spec}:${b.id}`

/** 참조를 블록으로 푼다. 맨 ID는 `from` spec 안에서, spec id는 정확히 같은 것만(줄인 이름은 풀리지 않는다). */
export function resolveRef(specs: ParsedSpec[], from: string | null, ref: string): Block | null {
  const r = parseRef(ref)
  if (!r) return null
  const specId = r.spec ?? from
  if (specId === null) return null
  const s = specs.find((x) => x.id === specId)
  return s?.blocks.find((b) => b.id === r.id) ?? null
}

function fieldValues(b: Block, names: readonly string[]): { field: Field; token: string }[] {
  const out: { field: Field; token: string }[] = []
  for (const f of b.fields) {
    if (!names.includes(f.name)) continue
    for (const t of f.value.split(',')) if (t.trim()) out.push({ field: f, token: t.trim() })
  }
  return out
}

function targets(specs: ParsedSpec[], b: Block, names: readonly string[]): Block[] {
  const out: Block[] = []
  for (const { token } of fieldValues(b, names)) {
    const t = resolveRef(specs, b.spec, token)
    if (t) out.push(t)
  }
  return out
}

const isGlobal = (b: Block) => (b.fields.find((f) => f.name === 'area')?.value ?? '').split(',').some((a) => a.trim() === 'global')

// --- 파싱 ---

interface Scan { lines: string[]; fence: boolean[] }

function scan(text: string): Scan {
  const lines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l))
  const fence: boolean[] = []
  // An HTML spec has no Markdown code fences (main:D119): a ``` line there is text, not a fence.
  if (isHtmlSpec(text)) return { lines, fence: lines.map(() => false) }
  let inFence = false
  for (const l of lines) {
    const opener = /^\s*(```|~~~)/.test(l)
    fence.push(inFence || opener)
    if (opener) inFence = !inFence
  }
  return { lines, fence }
}

const BLOCK_HEAD = /^###\s+([DIAFRXOM])(\d+)\.\s*(.*)$/
const TABLE_ROW = /^\|\s*([DIAFRXO]\d+)\s*\|([^|]*)/
const FIELD_LINE = /^- ([a-z][a-z_-]*):[ \t]?(.*)$/
const isBoundary = (l: string) => /^#{1,3}(\s|$)/.test(l)

function parseFile(spec: string, file: SourceFile, format: SpecFormat, research: boolean): Block[] {
  const { lines, fence } = scan(file.text)
  const blocks: Block[] = []
  let section: number | null = null
  for (let i = 0; i < lines.length; i++) {
    if (fence[i]) continue
    const l = lines[i]
    const sec = /^##\s+(\d+)\./.exec(l)
    if (/^##\s/.test(l)) section = sec ? Number(sec[1]) : null
    const head = BLOCK_HEAD.exec(l)
    if (head) {
      let j = i + 1
      while (j < lines.length && !(isBoundary(lines[j]) && !fence[j])) j++
      let end = j - 1
      while (end > i && lines[end].trim() === '') end--
      const fields: Field[] = []
      if (format === 'blocks' || research) {
        for (let k = i + 1; k <= end; k++) {
          const f = FIELD_LINE.exec(lines[k])
          if (!f) break
          fields.push({ name: f[1], value: f[2].trim(), line: k + 1 })
        }
      }
      blocks.push({
        spec, id: head[1] + head[2], kind: head[1] as BlockKind, title: head[3].trim(), file: file.path,
        line: i + 1, end: end + 1, fields, text: lines.slice(i, end + 1).join('\n'), section: research ? null : section,
      })
      continue
    }
    const row = format === 'sections' ? TABLE_ROW.exec(l) : null
    if (row) {
      blocks.push({
        spec, id: row[1], kind: row[1][0] as BlockKind, title: row[2].trim(), file: file.path,
        line: i + 1, end: i + 1, fields: [], text: l, section,
      })
    }
  }
  return blocks
}

function sectionText(lines: string[], re: RegExp): string | null {
  const i = lines.findIndex((l) => re.test(l))
  if (i < 0) return null
  let j = i + 1
  while (j < lines.length && !/^#{1,2}\s/.test(lines[j])) j++
  while (j > i + 1 && lines[j - 1].trim() === '') j--
  return lines.slice(i, j).join('\n')
}

function findIndex(s: Scan): { start: number; end: number } | null {
  const start = s.lines.findIndex((l, i) => !s.fence[i] && l.trim() === INDEX_START)
  if (start < 0) return null
  const end = s.lines.findIndex((l, i) => i > start && !s.fence[i] && l.trim() === INDEX_END)
  return end < 0 ? null : { start: start + 1, end: end + 1 }
}

/**
 * spec 파일과 그 research 파일을 블록으로 읽는다. 색인 표시 줄이 있으면 블록 형식, 없으면 절 형식(D10)이다.
 * 절 형식은 `### <ID>.` 제목과 `| <ID> |` 표 행을 필드 없는 블록으로 읽는다(참조만 풀리고 관계는 없다).
 */
export function parseSpec(id: string, spec: SourceFile, research: SourceFile[] = []): ParsedSpec {
  const s = scan(spec.text)
  const index = findIndex(s)
  const format: SpecFormat = index ? 'blocks' : 'sections'
  const html = isHtmlSpec(spec.text)
  const read = (f: SourceFile, fmt: SpecFormat, r: boolean) => ((f === spec ? html : isHtmlSpec(f.text)) ? parseHtmlFile(id, f, r) : parseFile(id, f, fmt, r))
  const blocks = read(spec, format, false)
  for (const r of research) blocks.push(...read(r, 'blocks', true))
  // A Markdown section is its `## ` heading; an HTML one is its `<h2>` text (main:D119).
  const part = (name: string) => {
    const title = `(?:\\d+\\.\\s*)?${name}\\b`
    return html ? htmlSectionText(s.lines, new RegExp(`^${title}`, 'i')) : sectionText(s.lines, new RegExp(`^##\\s+${title}`, 'i'))
  }
  return {
    id, format, file: spec.path, files: [spec, ...research], blocks,
    intent: part('Intent'),
    nonGoals: part('Non-goals'),
    index,
  }
}

// --- HTML (main:D119) ---

/** HTML 파일의 블록: `<article class="block" id>` 줄, 한 줄에 하나인 `data-` 필드, `<h3>` 제목, `</article>`까지. */
function parseHtmlFile(spec: string, file: SourceFile, research: boolean): Block[] {
  const { lines } = scan(file.text)
  const blocks: Block[] = []
  let section: number | null = null
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    const sec = /<section\b[^>]*\bdata-section="(\d+)"/.exec(l)
    if (sec) section = Number(sec[1])
    else if (/<\/?section\b/.test(l)) section = null
    const head = BLOCK_START.exec(l)
    if (!head) continue
    const fields: Field[] = []
    let k = i + 1
    if (!head[3]) {
      for (; k < lines.length; k++) {
        const f = FIELD_ATTR.exec(lines[k])
        if (!f) break
        fields.push({ name: f[1], value: unescapeHtml(f[2]).trim(), line: k + 1 })
        if (f[3]) { k++; break }
      }
    }
    let end = -1
    let open = false
    for (let j = k; j < lines.length; j++) {
      if (BLOCK_END.test(lines[j])) { end = j; break }
      if (BLOCK_START.test(lines[j]) || /<\/?section\b/.test(lines[j]) || /<\/body\b/.test(lines[j])) { end = j - 1; open = true; break }
    }
    if (end < 0) { end = lines.length - 1; open = true }
    while (open && end > i && lines[end].trim() === '') end--
    const titleLine = lines.slice(i, end + 1).join('\n')
    const h3 = /<h3\b[^>]*>([\s\S]*?)<\/h3\s*>/i.exec(titleLine)
    const id = head[1] + head[2]
    const title = h3 ? inlineText(h3[1]).replace(new RegExp(`^${id}\\.\\s*`), '') : ''
    blocks.push({
      spec, id, kind: head[1] as BlockKind, title, file: file.path,
      line: i + 1, end: end + 1, fields, text: lines.slice(i, end + 1).join('\n'), section: research ? null : section,
      ...(open ? { open: true } : {}),
    })
    i = end
  }
  return blocks
}

/** 이름이 맞는 `<h2>` 절을 Markdown 꼴 글로(그 `<h2>`부터 `</section>` 앞까지). */
function htmlSectionText(lines: string[], re: RegExp): string | null {
  const i = lines.findIndex((l) => { const m = /<h2\b[^>]*>([\s\S]*?)<\/h2\s*>/i.exec(l); return m !== null && re.test(inlineText(m[1])) })
  if (i < 0) return null
  let j = i + 1
  while (j < lines.length && !/<\/section\s*>|<section\b/.test(lines[j])) j++
  return htmlToText(lines.slice(i, j).join('\n')).trimEnd()
}

/** 참조를 셀 글, 파일의 줄마다. Markdown은 줄 그대로, HTML은 보이는 글과 필드 값(main:D119 (4)). */
function refLines(spec: ParsedSpec, file: SourceFile): string[] {
  const { lines } = scan(file.text)
  if (!isHtmlSpec(file.text)) return lines
  const out = visibleLines(file.text)
  for (const b of spec.blocks) if (b.file === file.path) for (const f of b.fields) out[f.line - 1] = f.value
  return out
}

/** 블록을 사람이 쓴 글로: HTML 블록은 Markdown 꼴로 바꾼다. */
export function blockText(b: Block): string {
  return BLOCK_START.test(b.text.split('\n')[0]) ? htmlToText(b.text).trimEnd() : b.text
}

const startsWithBarePath = (token: string) => !token.includes('`') && /\/|\.\w+$/.test(token)

function taskPath(text: string, line: number): TaskPath {
  const t = text.trim()
  if (/^수동:/.test(t)) return { path: '', text: t, line, manual: true }
  const tick = /`([^`]+)`/.exec(t)
  const first = t.split(/\s+/)[0]
  const p = tick && !startsWithBarePath(first) ? tick[1].trim() : first
  return { path: p, text: t, line, manual: false }
}

/** task 파일(D8 항목, 옛 `acceptance` 항목 포함)을 읽는다. 없는 항목은 null이나 빈 목록이다. */
export function parseTask(path: string, text: string): TaskFile {
  const { lines } = scan(text)
  const sections = new Map<string, TaskItem[]>()
  let cur: TaskItem[] | null = null
  for (let i = 0; i < lines.length; i++) {
    const h = /^##\s+(.+?)\s*$/.exec(lines[i])
    if (h) { cur = []; sections.set(h[1].trim().toLowerCase(), cur); continue }
    if (/^#\s/.test(lines[i])) { cur = null; continue }
    if (cur && lines[i].trim()) cur.push({ text: lines[i].trim().replace(/^-\s+/, ''), line: i + 1 })
  }
  const one = (name: string) => {
    const items = sections.get(name)
    return items && items.length ? items.map((x) => x.text).join(' ') : null
  }
  const unitItems = sections.get('units')
  const units = unitItems
    ? unitItems.flatMap((it) => it.text.replace(/\([^)]*\)/g, ' ').split(/[,\s]+/).filter((t) => t && t !== '없음')
      .map((ref) => ({ ref, line: it.line })))
    : null
  return {
    path,
    id: one('id'),
    title: one('title'),
    goal: one('goal'),
    units,
    files: (sections.get('files') ?? []).map((it) => taskPath(it.text, it.line)),
    checks: (sections.get('checks') ?? []).map((it) => taskPath(it.text, it.line)),
    blockers: one('blockers'),
    acceptance: sections.get('acceptance') ?? null,
    doneWhen: sections.get('done-when') ?? [],
  }
}

// --- 색인 ---

const cell = (s: string) => s.replace(/\|/g, '\\|')
const baseName = (p: string) => p.split('/').pop() ?? p

function coveringIn(specs: ParsedSpec[], within: ParsedSpec[], keys: Set<string>): Block[] {
  const out: Block[] = []
  for (const s of within) for (const b of s.blocks) {
    if (b.kind !== 'A') continue
    if (targets(specs, b, ['covers']).some((t) => keys.has(keyOf(t)))) out.push(b)
  }
  return out
}

function unitKeys(specs: ParsedSpec[], specId: string, t: TaskFile): Set<string> {
  const out = new Set<string>()
  for (const u of t.units ?? []) {
    const b = resolveRef(specs, specId, u.ref)
    if (b) out.add(keyOf(b))
  }
  return out
}

/**
 * 색인(표시 줄 포함)을 만든다. 이 spec의 블록마다 ID, 제목, status, 관계, 덮는 조건, area, 해시를 쓴다.
 * `tasks`를 넘기면(배치에 task 틀이 있을 때) task 파일 칸을 더한다.
 */
export function renderIndex(spec: ParsedSpec, tasks?: TaskFile[]): string {
  const set = [spec]
  const head = ['ID', 'title', 'status', 'relations', 'covered by', 'area', 'hash', ...(tasks ? ['tasks'] : [])]
  const html = isHtmlSpec(spec.files[0]?.text ?? '')
  // HTML: the same columns as one <table>, a row per line (main:D119 (4)).
  const row = (cells: string[], tag = 'td') => (html ? `<tr>${cells.map((c) => `<${tag}>${escapeHtml(c)}</${tag}>`).join('')}</tr>` : `| ${cells.map(cell).join(' | ')} |`)
  const out = html ? [INDEX_START, '<table>', row(head, 'th')] : [INDEX_START, `| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`]
  const taskKeys = (tasks ?? []).map((t) => ({ name: baseName(t.path), keys: unitKeys(set, spec.id, t) }))
  for (const b of spec.blocks) {
    const get = (n: string) => b.fields.find((f) => f.name === n)?.value ?? ''
    const rel = RELATION_FIELDS.filter((n) => get(n)).map((n) => `${n} ${get(n)}`).join('; ')
    const cov = coveringIn(set, set, new Set([keyOf(b)])).map((a) => a.id).join(', ')
    const cells = [b.id, b.title, get('status'), rel, cov, get('area'), blockHash(b)]
    if (tasks) cells.push(taskKeys.filter((t) => t.keys.has(keyOf(b))).map((t) => t.name).join(', '))
    out.push(row(cells))
  }
  if (html) out.push('</table>')
  out.push(INDEX_END)
  return out.join('\n')
}

/** 표시 줄 사이(표시 줄 포함)만 `index`로 바꾼다. 표시 줄이 없으면 null. 표시 줄 밖의 바이트는 그대로다. */
export function replaceIndex(text: string, index: string): string | null {
  const s = scan(text)
  const at = findIndex(s)
  if (!at) return null
  const offsets: number[] = [0]
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') offsets.push(i + 1)
  const from = offsets[at.start - 1]
  const endLine = s.lines[at.end - 1]
  const to = offsets[at.end - 1] + endLine.length
  return text.slice(0, from) + index + text.slice(to)
}

function storedHashes(lines: string[]): Map<string, string> {
  const out = new Map<string, string>()
  let idCol = -1
  let hashCol = -1
  for (const l of lines) {
    const tr = l.trim().startsWith('<tr>')
    if (!l.trim().startsWith('|') && !tr) continue
    const cells = tr
      ? [...l.matchAll(/<t[hd]>([\s\S]*?)<\/t[hd]>/g)].map((m) => unescapeHtml(m[1]).trim())
      : l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim())
    if (idCol < 0) { idCol = cells.indexOf('ID'); hashCol = cells.indexOf('hash'); continue }
    if (cells.every((c) => /^-+$/.test(c))) continue
    if (idCol >= 0 && hashCol >= 0 && cells[idCol]) out.set(cells[idCol], cells[hashCol] ?? '')
  }
  return out
}

// --- 관계 그래프 ---

/** 이 블록에 basis·depends로 기대는 블록(직접). */
function reverseEdges(specs: ParsedSpec[]): Map<string, Block[]> {
  const rev = new Map<string, Block[]>()
  for (const s of specs) for (const b of s.blocks) for (const t of targets(specs, b, FOLLOW)) {
    const k = keyOf(t)
    if (!rev.has(k)) rev.set(k, [])
    if (!rev.get(k)!.includes(b)) rev.get(k)!.push(b)
  }
  return rev
}

/** start에 전이적으로 기대는 블록(start 제외, 방문 표시로 순환을 끊는다). */
function relying(rev: Map<string, Block[]>, start: Block[]): Block[] {
  const seen = new Set(start.map(keyOf))
  const out: Block[] = []
  const queue = [...start]
  while (queue.length) {
    const b = queue.shift()!
    for (const d of rev.get(keyOf(b)) ?? []) {
      if (seen.has(keyOf(d))) continue
      seen.add(keyOf(d))
      out.push(d)
      queue.push(d)
    }
  }
  return out
}

const displayId = (b: Block, home: string) => (b.spec === home ? b.id : `${b.spec}:${b.id}`)

// --- 검사 ---

function splitTop(s: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of s) {
    if (ch === '(') depth++
    if (ch === ')') depth = Math.max(0, depth - 1)
    if (ch === ',' && depth === 0) { out.push(cur); cur = '' } else cur += ch
  }
  out.push(cur)
  return out.map((x) => x.trim()).filter(Boolean)
}

const validBy = (v: string) => splitTop(v).every((p) => /^사람 \(.+\)$/.test(p) || /^가정( \(.+\))?$/.test(p) || TRIED.test(p))

export function formatIssue(i: Issue): string {
  return `${i.file}:${i.line}: ${i.id}: ${i.reason}`
}

/**
 * spec 하나를 D4의 (1)–(8)로 검사한다. 절 형식이면 `format: sections`와 exit 0이다.
 * `others`는 참조와 대체를 풀 다른 spec, `tasks`는 이 spec의 task 파일이다.
 */
export function checkSpec(spec: ParsedSpec, opts: CheckOptions = {}): CheckResult {
  if (spec.format === 'sections') return { format: 'sections', errors: [], warnings: [], lines: ['format: sections'], exitCode: 0 }
  const all = [spec, ...(opts.others ?? []).filter((s) => s.id !== spec.id)]
  const errors: Issue[] = []
  const warnings: Issue[] = []
  const err = (file: string, line: number, id: string, reason: string) => errors.push({ file, line, id, reason })

  const replaced = new Set<string>()
  for (const s of all) for (const b of s.blocks) for (const t of targets(all, b, ['replaces'])) replaced.add(keyOf(t))
  const coveredBy = (b: Block) => coveringIn(all, all, new Set([keyOf(b)]))

  const refs = new Map(spec.files.map((f) => [f.path, refLines(spec, f)]))
  const refsOf = (path: string) => refs.get(path) ?? []
  const seen = new Set<string>()
  for (const b of spec.blocks) {
    const self = keyOf(b)
    if (b.open) err(b.file, b.line, b.id, '블록이 닫히지 않았다')
    // (6) 중복 ID, 자리, 필드
    if (seen.has(b.id)) err(b.file, b.line, b.id, '중복 ID')
    seen.add(b.id)
    // X: a research file, or §1 Problem when the layout has no research template (D1, D7).
    if (b.kind === 'X' ? b.file === spec.file && b.section !== 1 : b.file !== spec.file || b.section !== SECTION_OF[b.kind]) {
      err(b.file, b.line, b.id, b.kind === 'X' ? '자리와 맞지 않는 종류: X는 research 파일이나 §1에 둔다' : `자리와 맞지 않는 종류: ${b.kind}는 §${SECTION_OF[b.kind]}에 둔다`)
    }
    const order = FIELD_ORDER[b.kind]
    const names = new Set<string>()
    let last = -1
    for (const f of b.fields) {
      const at = order.indexOf(f.name)
      if (at < 0) { err(b.file, f.line, b.id, `모르는 필드: ${f.name}`); continue }
      if (names.has(f.name)) { err(b.file, f.line, b.id, `필드가 두 번 있다: ${f.name}`); continue }
      names.add(f.name)
      if (at < last) err(b.file, f.line, b.id, `필드 순서가 어긋난다: ${f.name}`)
      last = Math.max(last, at)
      if (f.name === 'status' && f.value && !STATUSES.includes(f.value)) err(b.file, f.line, b.id, `모르는 값: status: ${f.value}`)
      if (f.name === 'by' && f.value && !validBy(f.value)) err(b.file, f.line, b.id, `모르는 값: by: ${f.value}`)
      if (f.name === 'rel' && f.value && !REL.test(f.value)) err(b.file, f.line, b.id, `모르는 값: rel: ${f.value}`)
      if ((f.name === 'from' || f.name === 'to') && f.value && FILE_LIKE.test(f.value)) err(b.file, f.line, b.id, `개념 이름이 아니다: ${f.name}: ${f.value} (코드 자리는 at에 적는다)`)
      if (f.name === 'at' && f.value && !f.value.split(',').every((x) => CODE_PLACE.test(x.trim()))) err(b.file, f.line, b.id, `모르는 값: at: ${f.value}`)
      if (f.name === 'check' && f.value && !validCheck(f.value)) err(b.file, f.line, b.id, `check는 테스트 파일 경로나 수동: <할 일>이다: ${f.value}`)
    }
    for (const r of REQUIRED[b.kind]) {
      const f = b.fields.find((x) => x.name === r)
      if (!f || !f.value) err(b.file, f?.line ?? b.line, b.id, `필수 필드가 없다: ${r}`)
    }
    // (2)(3) 관계 필드
    const rel = new Set<string>()
    for (const { field, token } of fieldValues(b, RELATION_FIELDS)) {
      if (!parseRef(token)) { err(b.file, field.line, b.id, `모르는 값: ${field.name}: ${token}`); continue }
      const t = resolveRef(all, b.spec, token)
      if (!t) { err(b.file, field.line, b.id, `풀리지 않는 참조: ${token}`); continue }
      rel.add(keyOf(t))
      if (FOLLOW.includes(field.name) || field.name === 'covers') {
        if (replaced.has(keyOf(t))) err(b.file, field.line, b.id, `대체된 블록을 가리킨다: ${token}`)
      }
    }
    // (1)(2) 관계 필드 줄 밖의 참조. A 블록의 `evidence` 줄은 관계가 아니라 근거 글이라 세지 않는다. 해시도 그 줄을
    // 빼므로(D5), 근거 줄만 바꾼 변경은 check 결과를 바꿀 수 없다(D8).
    // D136: `by: 시험 (X<n>)` names a fact that is also in basis (the by line is then a relation line, below).
    const byField = b.fields.find((f) => f.name === 'by')
    for (const part of byField?.value ? splitTop(byField.value) : []) {
      const m = TRIED.exec(part)
      if (!m) continue
      for (const { ref } of findRefs(m[1])) {
        const t = resolveRef(all, b.spec, ref)
        if (t && t.kind !== 'X') err(b.file, byField!.line, b.id, `시험의 근거가 X 블록이 아니다: ${ref}`)
      }
    }
    const relLines = new Set(b.fields.filter((f) => RELATION_FIELDS.includes(f.name) || (b.kind === 'A' && f.name === 'evidence') || f.name === 'at').map((f) => f.line))
    const byLine = b.fields.find((f) => f.name === 'by')?.line
    const fileLines = refsOf(b.file)
    const lines = fileLines.slice(b.line - 1, b.end)
    for (let i = 0; i < lines.length; i++) {
      const ln = b.line + i
      if (relLines.has(ln)) continue
      for (const { ref } of findRefs(lines[i])) {
        const t = resolveRef(all, b.spec, ref)
        if (!t) { err(b.file, ln, b.id, `풀리지 않는 참조: ${ref}`); continue }
        const k = keyOf(t)
        if (k === self || rel.has(k)) continue
        if (ln === byLine && t.kind === 'O' && targets(all, t, ['decides']).some((x) => keyOf(x) === self)) continue
        err(b.file, ln, b.id, ln === byLine && t.kind === 'O'
          ? `by의 질문 ${ref}의 decides에 이 블록이 없다`
          : `관계 필드에 없는 참조: ${ref}`)
      }
    }
    // (4)(5)
    if ((b.kind === 'D' || b.kind === 'I') && !replaced.has(self) && coveredBy(b).length === 0) err(b.file, b.line, b.id, '덮는 수용 조건이 없다')
    if (b.kind === 'F') {
      const basis = b.fields.find((f) => f.name === 'basis')
      if (basis?.value && !targets(all, b, ['basis']).some((t) => t.kind === 'D')) err(b.file, basis.line, b.id, '기대는 결정이 없다')
      if (coveredBy(b).length === 0) err(b.file, b.line, b.id, '덮는 수용 조건이 없다')
    }
  }

  // (2) 블록 밖 산문의 참조(색인 안은 뺀다)
  for (const file of spec.files) {
    const lines = refsOf(file.path)
    const inBlock = new Set<number>()
    for (const b of spec.blocks) if (b.file === file.path) for (let l = b.line; l <= b.end; l++) inBlock.add(l)
    for (let i = 0; i < lines.length; i++) {
      const ln = i + 1
      if (inBlock.has(ln)) continue
      if (file.path === spec.file && spec.index && ln >= spec.index.start && ln <= spec.index.end) continue
      for (const { ref } of findRefs(lines[i])) if (!resolveRef(all, spec.id, ref)) err(file.path, ln, ref, '풀리지 않는 참조')
    }
  }

  // (7) 색인
  if (spec.index) {
    const { lines } = scan(spec.files[0].text)
    const stored = lines.slice(spec.index.start - 1, spec.index.end)
    const fresh = renderIndex(spec, opts.tasks).split('\n')
    const same = stored.length === fresh.length && stored.every((l, i) => l.trimEnd() === fresh[i])
    if (!same) {
      const hashes = storedHashes(stored)
      const changed = spec.blocks.filter((b) => hashes.get(b.id) !== blockHash(b))
      if (changed.length === 0) err(spec.file, spec.index.start, 'index', '색인 오래됨: bake spec index를 다시 돌린다')
      const rev = reverseEdges(all)
      for (const c of changed) {
        err(c.file, c.line, c.id, '색인 오래됨: 본문이 바뀌었다')
        for (const d of relying(rev, [c])) err(d.file, d.line, d.id, `다시 확인: ${displayId(c, d.spec)}에 기댄다`)
      }
    }
  }

  // (8) task 파일
  if (opts.tasks && opts.tasks.length) {
    const exists = opts.exists ?? (() => false)
    const inTask = new Set<string>()
    for (const t of opts.tasks) {
      for (const u of t.units ?? []) {
        const b = resolveRef(all, spec.id, u.ref)
        if (!b) err(t.path, u.line, u.ref, '풀리지 않는 unit')
        else inTask.add(keyOf(b))
      }
      const files = new Set(t.files.map((f) => f.path))
      for (const c of t.checks) {
        if (c.manual || exists(c.path) || files.has(c.path)) continue
        err(t.path, c.line, c.path, 'checks 경로가 저장소와 files에 없다')
      }
    }
    for (const b of spec.blocks) if (b.kind === 'A' && !inTask.has(keyOf(b))) err(b.file, b.line, b.id, '어느 task의 units에도 없다')
  }

  // 크기 경고
  for (const b of spec.blocks) {
    const n = utf8Length(blockText(b))
    if (n > BLOCK_BYTES) warnings.push({ file: b.file, line: b.line, id: b.id, reason: `${n} bytes > ${BLOCK_BYTES}` })
  }
  // A file is measured without its generated index (D4, 2026-11-12): the warning is about what a person writes.
  for (const f of spec.files) {
    const a = f.text.indexOf(INDEX_START)
    const z = a < 0 ? -1 : f.text.indexOf(INDEX_END, a)
    const rest = z < 0 ? f.text : f.text.slice(0, a) + f.text.slice(z + INDEX_END.length)
    // HTML is measured as the text a person reads: no <head>, no tags (main:D119 (4)).
    const counted = isHtmlSpec(f.text) ? htmlToText(rest) : rest
    const n = utf8Length(counted)
    if (n > FILE_BYTES) warnings.push({ file: f.path, line: 1, id: 'file', reason: `${n} bytes${z < 0 ? '' : ' outside the index'} > ${FILE_BYTES}` })
  }

  const byPlace = (a: Issue, b: Issue) => (a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1)
  errors.sort(byPlace)
  warnings.sort(byPlace)
  return {
    format: 'blocks', errors, warnings,
    lines: [...errors, ...warnings].map(formatIssue),
    exitCode: errors.length ? 1 : 0,
  }
}

// --- 조각과 영향 ---

/**
 * `bake spec show`의 조각(D6). 시작 집합은 요청한 블록과 `specId`의 `area: global` 블록이고,
 * basis·depends의 전이 폐포를 다른 spec까지 따라간다. 블록마다 한 번만 낸다.
 */
export function closure(specs: ParsedSpec[], specId: string, refs: string[]): Fragment {
  const home = specs.find((s) => s.id === specId)
  const shown = new Set<string>()
  const notFound: string[] = []
  const requested: Block[] = []
  for (const r of refs) {
    const b = home ? resolveRef(specs, specId, r) : null
    if (!b) { notFound.push(r); continue }
    if (shown.has(keyOf(b))) continue
    shown.add(keyOf(b))
    requested.push(b)
  }
  const global = (home?.blocks ?? []).filter((b) => isGlobal(b) && !shown.has(keyOf(b)))
  for (const b of global) shown.add(keyOf(b))
  const start = [...requested, ...global]
  const closed: Block[] = []
  const queue = [...start]
  while (queue.length) {
    const b = queue.shift()!
    for (const t of targets(specs, b, FOLLOW)) {
      if (shown.has(keyOf(t))) continue
      shown.add(keyOf(t))
      closed.push(t)
      queue.push(t)
    }
  }
  const covering = coveringIn(specs, specs, new Set(start.map(keyOf))).filter((a) => !shown.has(keyOf(a)))
  for (const a of covering) shown.add(keyOf(a))
  return {
    spec: specId, notFound, intent: home?.intent ?? null, nonGoals: home?.nonGoals ?? null,
    global, closure: closed, requested, covering,
  }
}

/** 조각을 D6의 순서로 낸다: Intent, Non-goals, 전역 블록, 폐포, 요청한 블록, 덮는 수용 조건. 가리키는 쪽(아래 방향)은 impact만 낸다. */
export function renderFragment(f: Fragment): string {
  const out: string[] = f.notFound.map((r) => `${r}: not found`)
  const part = (title: string, blocks: Block[]) => {
    if (!blocks.length) return
    out.push('', `## ${title}`)
    for (const b of blocks) out.push('', `<!-- ${b.spec} ${b.file}:${b.line}-${b.end} -->`, blockText(b))
  }
  if (f.intent) out.push('', f.intent)
  if (f.nonGoals) out.push('', f.nonGoals)
  part('area: global', f.global)
  part('basis, depends', f.closure)
  part('requested', f.requested)
  part('covered by', f.covering)
  while (out.length && out[0] === '') out.shift()
  return out.join('\n') + '\n'
}

/**
 * `bake spec impact`(D6). 참조에 basis·depends로 전이적으로 기대는 블록, 그것(과 참조)을 덮는 수용 조건,
 * 그 조건을 `units`에 가진 task 파일을 spec별로 낸다. `tasks`는 spec id → task 파일.
 */
export function dependents(specs: ParsedSpec[], specId: string | null, refs: string[], tasks: Record<string, TaskFile[]> = {}): Impact {
  const notFound: string[] = []
  const start: Block[] = []
  for (const r of refs) {
    const b = resolveRef(specs, specId, r)
    if (!b) notFound.push(r)
    else if (!start.includes(b)) start.push(b)
  }
  const deps = relying(reverseEdges(specs), start)
  const keys = new Set([...start, ...deps].map(keyOf))
  const out: ImpactSpec[] = []
  for (const s of specs) {
    const blocks = deps.filter((b) => b.spec === s.id)
    const covering = coveringIn(specs, [s], keys)
    const coverKeys = new Set(covering.map(keyOf))
    const files = (tasks[s.id] ?? []).filter((t) => [...unitKeys(specs, s.id, t)].some((k) => coverKeys.has(k))).map((t) => t.path)
    if (blocks.length || covering.length || files.length) out.push({ spec: s.id, blocks, covering, tasks: files })
  }
  return { notFound, specs: out }
}

export function renderImpact(imp: Impact): string {
  const out: string[] = imp.notFound.map((r) => `${r}: not found`)
  for (const s of imp.specs) {
    out.push('', `## ${s.spec}`)
    for (const b of s.blocks) out.push(`- ${b.id}. ${b.title} (${b.file}:${b.line})`)
    for (const b of s.covering) out.push(`- covered by ${b.id}. ${b.title} (${b.file}:${b.line})`)
    for (const t of s.tasks) out.push(`- task ${t}`)
  }
  while (out.length && out[0] === '') out.shift()
  return out.join('\n') + '\n'
}

// --- evidence ---

/** 수용 조건 `aId`의 `- evidence:` 줄만 바꾼다. 조건이나 그 줄이 없으면 null. 다른 바이트는 그대로다. */
export function setEvidence(text: string, aId: string, value: string): string | null {
  if (isHtmlSpec(text)) return setHtmlEvidence(text, aId, value)
  const s = scan(text)
  const head = s.lines.findIndex((l, i) => !s.fence[i] && BLOCK_HEAD.test(l) && BLOCK_HEAD.exec(l)![1] + BLOCK_HEAD.exec(l)![2] === aId)
  if (head < 0 || aId[0] !== 'A') return null
  let at = -1
  for (let k = head + 1; k < s.lines.length; k++) {
    const f = FIELD_LINE.exec(s.lines[k])
    if (!f) break
    if (f[1] === 'evidence') { at = k; break }
  }
  if (at < 0) return null
  // One inert line (review 2026-11-12): line breaks become spaces and HTML comment markers are escaped, so the
  // value can neither add lines to the block nor hide the rest of the spec when it is rendered.
  const v = oneLine(value).replace(/<!--/g, '&lt;!--').replace(/-->/g, '--&gt;')
  return replaceLine(text, at, s.lines[at].length, v ? `- evidence: ${v}` : '- evidence:')
}

const oneLine = (value: string) => value.replace(/\s*[\r\n]+\s*/g, ' ').trim()

/** `text` with line `at` (0-based, `len` characters without its line break) replaced by `line`. */
function replaceLine(text: string, at: number, len: number, line: string): string {
  let from = 0
  for (let i = 0; i < at; i++) from = text.indexOf('\n', from) + 1
  return text.slice(0, from) + line + text.slice(from + len)
}

/** HTML spec: only the value of `data-evidence` in block `aId` changes, escaped, on one line (main:D119 (6)). */
function setHtmlEvidence(text: string, aId: string, value: string): string | null {
  if (aId[0] !== 'A') return null
  const { lines } = scan(text)
  const body = bodyLine(lines)
  const head = lines.findIndex((l, i) => i > body && BLOCK_START.exec(l)?.slice(1, 3).join('') === aId)
  if (head < 0 || BLOCK_START.exec(lines[head])![3]) return null
  let at = -1
  for (let k = head + 1; k < lines.length; k++) {
    const f = FIELD_ATTR.exec(lines[k])
    if (!f) break
    if (f[1] === 'evidence') { at = k; break }
    if (f[3]) break
  }
  if (at < 0) return null
  return replaceLine(text, at, lines[at].length, evidenceAttr(lines[at], oneLine(value)))
}
