// D125: assertions removed or changed in test files that existed at the base. Pure: callers pass `git diff` text.

export interface AssertionChange {
  file: string
  // The line number on the base side.
  line: number
  text: string
}

const TEST_DIR = /(^|\/)(tests?|spec|__tests__)\//i
const TEST_NAME = /(_test\.|\.test\.|\.spec\.|_spec\.|Tests?\.)[^/]*$/

export function isTestPath(p: string): boolean {
  return TEST_DIR.test(p) || TEST_NAME.test(p)
}

// Check calls of common test frameworks (node:test, jest, vitest, chai, Go testify, XCTest, JUnit, AssertJ, Dart, RSpec, ava).
const ASSERTION = /\b(assert\w*|XCTAssert\w*|assertThat|expect\s*\(|expect\(|should\b|verify\s*\(|toBe\w*|toEqual|toStrictEqual|toThrow\w*|toHaveBeenCalled\w*|toMatch\w*|t\.(is|not|deepEqual|true|false|throws)\b|require\.\w+\()/

// `git diff` output with any context size; `--text` keeps binary-looking files readable.
export function assertionChanges(diff: string): AssertionChange[] {
  const out: AssertionChange[] = []
  let file: string | null = null
  let isNew = false
  let oldLine = 0
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('diff --git ')) {
      const m = / a\/(.*) b\//.exec(raw)
      file = m ? m[1] : null
      isNew = false
      continue
    }
    if (raw.startsWith('new file mode')) {
      isNew = true
      continue
    }
    if (raw.startsWith('--- ') || raw.startsWith('+++ ')) continue
    const h = /^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@/.exec(raw)
    if (h) {
      oldLine = Number(h[1])
      continue
    }
    if (!file || isNew || !isTestPath(file)) continue
    if (raw.startsWith('-')) {
      const text = raw.slice(1).trim()
      if (ASSERTION.test(text)) out.push({ file, line: oldLine, text })
      oldLine += 1
    } else if (raw.startsWith(' ')) oldLine += 1
  }
  return out
}

export function formatAssertionChanges(c: AssertionChange[]): string[] {
  return c.map((x) => `${x.file}:${x.line}: ${x.text}`)
}
