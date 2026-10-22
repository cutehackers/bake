// Small argument parser and output helpers for bin/bake.ts.

export interface Args {
  _: string[]
  flags: Record<string, string | true>
  multi: Record<string, string[]>
}

// --name value, --name=value, --flag; repeated flags collect in `multi`.
export function parseArgs(argv: string[], booleans: string[] = []): Args {
  const out: Args = { _: [], flags: {}, multi: {} }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--') {
      out._.push(...argv.slice(i + 1))
      break
    }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=')
      const name = eq > 0 ? a.slice(2, eq) : a.slice(2)
      let value: string | true
      if (eq > 0) value = a.slice(eq + 1)
      else if (booleans.includes(name) || i + 1 >= argv.length || argv[i + 1].startsWith('--')) value = true
      else value = argv[++i]
      out.flags[name] = value
      if (typeof value === 'string') (out.multi[name] ??= []).push(value)
    } else {
      out._.push(a)
    }
  }
  return out
}

export function flag(a: Args, name: string): string | undefined {
  const v = a.flags[name]
  return typeof v === 'string' ? v : undefined
}

export function has(a: Args, name: string): boolean {
  return a.flags[name] !== undefined
}

export class CliError extends Error {
  code: number
  constructor(message: string, code = 1) {
    super(message)
    this.code = code
  }
}

export function out(text: string): void {
  process.stdout.write(text.endsWith('\n') ? text : text + '\n')
}

export function err(text: string): void {
  process.stderr.write(text.endsWith('\n') ? text : text + '\n')
}
