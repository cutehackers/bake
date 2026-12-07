// D54, spec 2026-11-24-pane-workflow-docs D14 (2): what a chip or a terminal row shows for a resource. The kind picks
// the badge; the meta is a file or folder name, never a path. Pure; nothing is read.

import type { PaneResource } from '../view/files.ts'

export interface ResourceChip {
  badge: string
  // A theme colour name for the badge and the border on hover.
  tone: string
  title: string
  meta: string
}

function pathParts(p: string): string[] {
  return p.split('/').filter(Boolean)
}

export function resourceChip(r: Pick<PaneResource, 'label' | 'kind' | 'target' | 'pathKind' | 'role'>): ResourceChip {
  if (r.kind === 'copy') return { badge: 'GIT', tone: 'green', title: 'Branch', meta: r.target }
  if (r.kind === 'url') {
    const num = /\/(\d+)\/?$/.exec(r.target)?.[1]
    return { badge: 'PR', tone: 'blue', title: r.label, meta: num ? `#${num}` : 'link' }
  }
  const parts = pathParts(r.target)
  const name = parts[parts.length - 1] ?? r.target
  // D14: the meta tells what the title does not; a task file's name is its title, and a meta that only repeats the
  // title (`Tasks` · tasks) is left out.
  const meta = r.role === 'task-file' || name.toLowerCase() === r.label.toLowerCase() ? '' : name
  if (r.pathKind === 'dir') return { badge: 'DIR', tone: 'yellow', title: r.label, meta }
  // D128 D7: an HTML spec opens in a browser, so it says so before it is opened.
  if (/\.html?$/i.test(name)) return { badge: 'HTML', tone: 'blue', title: r.label, meta }
  if (/\.md$/i.test(name)) return { badge: 'MD', tone: 'magenta', title: r.label, meta }
  return { badge: 'FILE', tone: 'cyan', title: r.label, meta }
}
