import { expect, test } from 'claude-code/testing'

const PANE = { component: 'Pane', requestId: 'bake', props: { title: 'bake', isFocused: false, bodyColumns: 48, placement: 'dock', scroll: { bodyRows: 30 }, view: undefined } } as const

test('the pane follows /bake stage announcements and marks the gate', async ($: any, on: any) => {
  on('tool.call', () => ({ result: 'ok' }))
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  await $.tool.call({ tool: 'Bash', command: 'bake route design-first' })
  await $.tool.call({ tool: 'Bash', command: 'bake stage spec' })
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect(await term.find({ type: 'Text', text: /▶ Spec/ })).toBeDefined()
  expect(await term.find({ type: 'Text', text: /\[Design-first\]/ })).toBeDefined()
  await term.unmount()
  await $.tool.call({ tool: 'AskUserQuestion', questions: [] })
  const desk = await $.ui.mount({ plugin: 'bake', surface: 'desktop', ...PANE })
  const svg = await desk.find({ type: 'Svg' })
  expect(svg).toBeDefined()
  await desk.unmount()
})

test('calls inside a subagent do not move the stage', async ($: any, on: any) => {
  on('tool.call', () => ({ result: 'ok' }))
  await $.tool.call({ tool: 'Skill', skill: 'bake' })
  await $.tool.call({ tool: 'Bash', command: 'bake stage implement' })
  await $.tool.call({ tool: 'Bash', command: 'bake stage verify', agentId: 'sub1' })
  const term = await $.ui.mount({ plugin: 'bake', surface: 'terminal', ...PANE })
  expect(await term.find({ type: 'Text', text: /▶ Implementation/ })).toBeDefined()
  await term.unmount()
})
