// D44: company documents (Jira, Confluence, ...) are never copied into specs, research or task files.
// Prompts carry the rule: source link and a summary in your own words only.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8')

test('D44: /bake, its research step, and bake-specifier carry the company-document rule', () => {
  const rule = /company documents? \(Jira, Confluence[^)]*\)[^\n]*\n?[^\n]*never copy/i
  const skill = read('skills/bake/SKILL.md')
  assert.match(skill, rule)
  assert.match(skill, /source link \(URL or issue key\)/)
  const research = skill.slice(skill.indexOf('### research-first'), skill.indexOf('## 4.'))
  assert.match(research, /source link/)
  for (const f of ['agents/bake-specifier.md', 'agents/bake-tasker.md']) {
    const text = read(f)
    assert.match(text, rule, f)
    assert.match(text, /source link \(URL or issue key\)/, f)
  }
})
