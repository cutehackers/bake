import { BLOCK_START, htmlToText } from './spechtml.ts'
import { blockHash, resolveRef, type Block, type BlockKind, type ParsedSpec, type TaskFile } from './specblocks.ts'

export const SPEC_EXPORT_FORMAT = 1

export interface SpecExportField { name: string; value: string; line: number }
export interface SpecExportBlock {
  id: string
  kind: BlockKind
  title: string
  text: string
  file: string
  line: number
  hash: string
  fields: SpecExportField[]
}
export interface SpecExportWork { items: string[]; files: string[] }
export interface SpecExport { format: number; spec: string; file: string; blocks: SpecExportBlock[]; work?: SpecExportWork[] }

const TITLE_ELEMENT = /<h3\b[^>]*>[\s\S]*?<\/h3\s*>/i

function bodyText(b: Block): string {
  const fieldLines = new Set(b.fields.map((f) => f.line))
  const body = b.text.split('\n').filter((_, i) => i > 0 && !fieldLines.has(b.line + i)).join('\n')
  if (!BLOCK_START.test(b.text.split('\n')[0])) return body.replace(/^\s*\n/, '').trimEnd()
  return htmlToText(body.replace(TITLE_ELEMENT, '')).trimEnd()
}

function exportBlock(b: Block): SpecExportBlock {
  return {
    id: b.id,
    kind: b.kind,
    title: b.title,
    text: bodyText(b),
    file: b.file,
    line: b.line,
    hash: blockHash(b),
    fields: b.fields.map((f) => ({ name: f.name, value: f.value, line: f.line })),
  }
}

const unique = (values: string[]): string[] => [...new Set(values)]

function ownBlockIds(spec: ParsedSpec, task: TaskFile): string[] {
  return (task.units ?? []).flatMap((u) => {
    const block = resolveRef([spec], spec.id, u.ref)
    return block ? [block.id] : []
  })
}

function exportWork(spec: ParsedSpec, tasks: TaskFile[]): SpecExportWork[] {
  return tasks
    .map((t) => ({ items: unique(ownBlockIds(spec, t)), files: unique(t.files.filter((f) => !f.manual && f.path).map((f) => f.path)) }))
    .filter((w) => w.items.length > 0 && w.files.length > 0)
}

export function exportSpec(spec: ParsedSpec, tasks: TaskFile[] = []): SpecExport {
  const work = exportWork(spec, tasks)
  return {
    format: SPEC_EXPORT_FORMAT,
    spec: spec.id,
    file: spec.file,
    // The spec file's blocks, then those of its research files: a decision's basis often names a fact (X) kept in a
    // research file, and each block carries its own file so its line points into the right one.
    blocks: [...spec.blocks.filter((b) => b.file === spec.file), ...spec.blocks.filter((b) => b.file !== spec.file)].map(exportBlock),
    ...(work.length ? { work } : {}),
  }
}

export function renderSpecExport(spec: ParsedSpec, tasks: TaskFile[] = []): string {
  return JSON.stringify(exportSpec(spec, tasks), null, 2) + '\n'
}
