// D102: the repository a remote names, for gh --repo and the account fallback.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { repoSlug } from '../lib/github.ts'

test('D102: owner/name from https, ssh and ssh-alias remotes', () => {
  assert.equal(repoSlug('https://github.com/me/tool.git'), 'me/tool')
  assert.equal(repoSlug('https://github.com/me/tool'), 'me/tool')
  assert.equal(repoSlug('git@github.com:cutehackers/bake.git'), 'cutehackers/bake')
  assert.equal(repoSlug('git@me.github.com:cutehackers/bake.git'), 'cutehackers/bake')
  assert.equal(repoSlug('ssh://git@github.com/o/n.git'), 'o/n')
  assert.equal(repoSlug('/local/path'), null)
  assert.equal(repoSlug(null), null)
})
