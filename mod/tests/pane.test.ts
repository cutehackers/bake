import { expect, test } from 'claude-code/testing'

const PANE = { component: 'Pane', requestId: 'bake', props: { title: 'bake', isFocused: false, bodyColumns: 48, placement: 'dock', scroll: { bodyRows: 30 }, view: undefined } } as const

test('the pane follows /bake stage announcements and marks the gate', async ($: any, on: any) => {
  on('tool.call', () => ({ result: 'ok' }))
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  await $.tool.call({ tool: 'Bash', command: 'bake route design-first' })
  await $.tool.call({ tool: 'Bash', command: 'bake stage spec' })
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect(await term.find({ type: 'Text', text: /● Now · Spec/ })).toBeDefined()
  expect(await term.find({ type: 'Text', text: /Design-first · step 4 of 12/ })).toBeDefined()
  await term.unmount()
  await $.tool.call({ tool: 'AskUserQuestion', questions: [] })
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  const svg = await desk.find({ type: 'Svg' })
  expect(svg).toBeDefined()
  expect(String(svg?.props?.alt ?? '')).toMatch(/YOUR TURN · Spec/)
  await desk.unmount()
})

test('calls inside a subagent do not move the stage', async ($: any, on: any) => {
  on('tool.call', () => ({ result: 'ok' }))
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  await $.tool.call({ tool: 'Bash', command: 'bake stage implement' })
  await $.tool.call({ tool: 'Bash', command: 'bake stage verify', agentId: 'sub1' })
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect(await term.find({ type: 'Text', text: /● Now · Implementation/ })).toBeDefined()
  await term.unmount()
})

test('D52 R6: a stopped bake handoff (an error result) makes the pane your turn with the reason', async ($: any, on: any) => {
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('tool.call', (_$: any, e: any) =>
    String(e.command).startsWith('bake handoff')
      ? { result: { stdout: '', stderr: '' }, text: 'Exit code 2\nhandoff stopped: no bake-reviewer Ready record for 366bbfd0', isError: true }
      : { result: 'ok' },
  )
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  await $.tool.call({ tool: 'Bash', command: 'bake stage handoff' })
  await $.tool.call({ tool: 'Bash', command: 'bake handoff --title "feat: x"' })
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect(await term.find({ type: 'Text', text: /⏸ YOUR TURN · Handoff stopped/ })).toBeDefined()
  expect(await term.find({ type: 'Text', text: /no bake-reviewer Ready record for 366bbfd0\./ })).toBeDefined()
  await term.unmount()
})
