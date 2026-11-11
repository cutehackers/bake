// D77: /bake-setup passes on the fix when bake doctor says bake is off here.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

test('bake-setup skill tells the person the enable command when enabled is NO', () => {
  const s = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'skills', 'bake-setup', 'SKILL.md'), 'utf8')
  assert.match(s, /enabled/)
  assert.match(s, /claude plugin enable bake@bake --scope local/)
})
