// Path comparison that survives symlinks and macOS's case-insensitive file system (review: ~/.BAKE).

import fs from 'node:fs'
import path from 'node:path'

// The real path of `p`, or of its nearest existing parent with the rest appended; lower-cased on macOS.
export function realish(p: string, base = process.cwd()): string {
  let cur = path.resolve(base, p)
  const rest: string[] = []
  for (;;) {
    try {
      cur = path.join(fs.realpathSync(cur), ...rest.reverse())
      break
    } catch {
      const parent = path.dirname(cur)
      if (parent === cur) break
      rest.push(path.basename(cur))
      cur = parent
    }
  }
  return process.platform === 'darwin' ? cur.toLowerCase() : cur
}

export function isInside(child: string, root: string, base = process.cwd()): boolean {
  const c = realish(child, base)
  const r = realish(root)
  return c === r || c.startsWith(r + path.sep)
}

// Inside the worktree but not in its .git file or directory.
export function isEditableIn(file: string, worktree: string, base = process.cwd()): boolean {
  if (!isInside(file, worktree, base)) return false
  const rel = path.relative(realish(worktree), realish(file, base))
  return !rel.split(path.sep).some((seg) => seg === '.git')
}
