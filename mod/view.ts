// spec 2026-11-24-arch-restructure I6, D10, D11, D12: the pane and the floor drawn from the State alone.
// view(state, el, dispatch, frame) builds the element tree with the factory `el` (the ui.render event's Box, Text, Button,
// Link, Svg) from lib/view (what is said) and lib/draw (colour, width, wrap, chip). It never calls `$`: a press makes a
// Msg and hands it to `dispatch`, which register.ts sends through reduce. What the pane draws comes from state.ts
// `drawn`, one function for the own task and a picked one. Pure: lib/ and ./state.ts only, so test/mod-view.spec.ts
// runs it under node:test.

import { paneModel, specHref } from '../lib/view/pane.ts'
import type { PaneSpecLink } from '../lib/view/pane.ts'
import { actionLabel, filesModel, MISSING_NOTE } from '../lib/view/files.ts'
import type { FileAction, FileGroup, FileItem, PaneResource } from '../lib/view/files.ts'
import { floorItemKey } from '../lib/view/floor.ts'
import type { FloorItem } from '../lib/view/floor.ts'
import { renderFilesLines, renderFloorLines, renderInboxLines, renderLines, specButtonText, summaryLines } from '../lib/draw/term.ts'
import type { TermLine } from '../lib/draw/term.ts'
import { renderSvg, renderSvgSplit } from '../lib/draw/svg.ts'
import { resourceChip } from '../lib/draw/chip.ts'
import { activityModel } from '../lib/view/activity.ts'
import type { ActivityModel, RowMark } from '../lib/view/activity.ts'
import { paneLayout } from '../lib/view/layout.ts'
import { answerArgs, itemPlan } from '../lib/inboxplan.ts'
import type { ItemPlan } from '../lib/inboxplan.ts'
import { adapterOf, drawn, drawnBranch, drawnDocs, drawnFolder, drawnInbox, drawnLive, drawnSpec, drawnTimeline, firstInboxItem } from './state.ts'
import type { Msg, OpenAction, State } from './state.ts'

// One element maker: props in, an element out.
type Make = (props: Record<string, unknown>) => unknown

// The element factory of a ui.render event. Svg is there only where the surface draws it.
export interface El {
  Box: Make
  Text: Make
  Button: Make
  Link: Make
  Svg?: Make
}

export type Dispatch = (m: Msg) => void

// What the ui.render event says about where the pane is drawn.
export interface Frame {
  surface: string
  // props.bodyColumns of the event.
  bodyColumns?: number
  // When it is drawn (register.ts reads the clock), for `running 7m`.
  now?: number
}

// A button's press: on a phone it says so.
type Press = { surface?: unknown } | undefined

const isMobile = (press: Press): boolean => press?.surface === 'mobile'

function clock(ms: number): string {
  const d = new Date(ms)
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
}

function graphicalOf(f: Frame, el: El): boolean {
  return (f.surface === 'desktop' || f.surface === 'vscode') && Boolean(el.Svg)
}

function clockSeconds(ms: number): string {
  return clock(ms) + ':' + String(new Date(ms).getSeconds()).padStart(2, '0')
}

const ROW_MARK: Record<RowMark, string> = { done: '✓', current: '●', waiting: '⏸', failed: '✗' }
const DETAIL_MARK = { dot: '·', ok: '✓', fail: '✗' }

// spec 2026-12-16-pane-activity D2–D5: Activity, drawn as Text and Buttons on every surface so it never scales with
// the pane. A finished row with lines is a Button that opens and closes it; the running row is open. The amber of a
// row is the person's turn only (D128 D3).
function activityTree(el: El, dispatch: Dispatch, m: ActivityModel, terminal: boolean): unknown[] {
  const rows: unknown[] = [el.Text({ key: 'activity-head', bold: true, children: ['Activity'] })]
  if (m.hiddenRows) rows.push(el.Text({ key: 'activity-earlier', dimColor: true, children: [`+ ${m.hiddenRows} earlier stage${m.hiddenRows === 1 ? '' : 's'}`] }))
  for (const r of m.rows) {
    const title = `${ROW_MARK[r.mark]} ${r.label}${r.expandable ? (r.open ? ' ▾' : ' ▸') : ''}`
    const running = r.mark === 'current' || r.mark === 'waiting'
    const onPress = () => dispatch({ kind: 'activity-toggle', key: r.key })
    const head = r.expandable
      ? terminal
        ? el.Button({ key: `activity-${r.key}`, onPress, children: [title] })
        : el.Button({ key: `activity-${r.key}`, plain: true, label: title, onPress })
      : el.Text({ key: `activity-${r.key}`, children: [title], bold: running, ...(r.mark === 'waiting' ? { color: 'yellow' } : {}) })
    const tailing = [r.dur, r.note].filter(Boolean).join(' · ')
    rows.push(el.Box({ key: `activity-row-${r.key}`, flexDirection: 'row', columnGap: 1, children: [head, ...(tailing ? [el.Text({ dimColor: true, wrap: 'truncate-end', children: [tailing] })] : [])] }))
    if (r.open) {
      if (r.hidden) rows.push(el.Text({ key: `activity-hidden-${r.key}`, dimColor: true, children: [`    + ${r.hidden} earlier`] }))
      r.detail.forEach((d, i) => rows.push(el.Text({ key: `activity-line-${r.key}-${i}`, dimColor: d.mark === 'dot', wrap: 'truncate-end', children: [`    ${clockSeconds(d.at)}  ${DETAIL_MARK[d.mark]} ${d.text}`] })))
    }
  }
  return [el.Box({ key: 'activity', flexDirection: 'column', children: rows })]
}

function textLines(Text: Make, lines: TermLine[], truncate = true): unknown[] {
  return lines.map((l) =>
    Text({
      children: [l.text],
      ...(l.color ? { color: l.color } : {}),
      ...(l.bold ? { bold: true } : {}),
      ...(l.dim ? { dimColor: true } : {}),
      ...(truncate ? { wrap: 'truncate-end' } : {}),
    }),
  )
}

// D73: below the own view after /bake-pane: the pick list as buttons, my turn first. Each button is the
// summary's first line, with its second line dim beneath.
function pickTree(s: State, el: El, dispatch: Dispatch, terminal: boolean): unknown[] {
  if (s.pickList === null) return []
  const head = el.Text({ children: [s.pickList.length ? `Other open tasks · read ${clock(s.pickReadAt)}` : 'No other open tasks'], bold: true })
  const rows = s.pickList.map((p, i) => {
    const [first, second] = summaryLines(p, { project: false })
    const onPress = () => dispatch({ kind: 'pick', id: p.id, now: Date.now() })
    const button = terminal ? el.Button({ key: `pick-${i}`, onPress, children: [first.text] }) : el.Button({ key: `pick-${i}`, plain: true, label: first.text, onPress })
    return el.Box({ key: `pick-row-${i}`, flexDirection: 'column', children: [button, el.Text({ dimColor: true, children: ['  ' + second.text], wrap: 'truncate-end' })] })
  })
  return [el.Box({ key: 'pick-list', flexDirection: 'column', marginTop: terminal ? 0 : 'md', children: [head, ...rows] })]
}

function backButton(el: El, dispatch: Dispatch, terminal: boolean): unknown {
  const onPress = () => dispatch({ kind: 'unpick', now: Date.now() })
  return terminal ? el.Button({ key: 'pick-back', onPress, children: ['← This session'] }) : el.Button({ key: 'pick-back', plain: true, label: '← This session', onPress })
}

// D109: back from a task opened on the floor.
function floorBack(el: El, dispatch: Dispatch, terminal: boolean): unknown {
  const onPress = () => dispatch({ kind: 'floor-back' })
  return terminal ? el.Button({ key: 'floor-back', onPress, children: ['← Floor'] }) : el.Button({ key: 'floor-back', plain: true, label: '← Floor', onPress })
}

// main:D122: the VS Code button under the header runs `code <folder>` on the Mac. A phone draws none (D110).
function vscodeButton(el: El, dispatch: Dispatch, s: State, f: Frame, terminal: boolean): unknown | null {
  const folder = drawnFolder(s)
  if (!folder || f.surface === 'mobile') return null
  const label = folder.split('/').filter(Boolean).pop() || folder
  const onPress = (press: Press) => dispatch({ kind: 'open-file', target: folder, label, action: 'vscode', mobile: isMobile(press) })
  return el.Button({ key: 'vscode', plain: true, label: terminal ? '[VS Code]' : 'VS Code', onPress })
}

// D128 D7, D10: the spec button. The terminal draws its line as a Link to the file at the block; a picture has no
// buttons, so under it a Button opens the same address on the Mac. A phone draws none (D110).
function specButton(el: El, dispatch: Dispatch, link: PaneSpecLink, f: Frame, terminal: boolean): unknown | null {
  const href = specHref(link)
  if (terminal) return el.Link({ key: 'spec-link', href, label: '  ' + specButtonText(link) })
  if (f.surface === 'mobile') return null
  const label = specButtonText(link)
  const onPress = (press: Press) => dispatch({ kind: 'open-file', target: href, label: 'the spec', action: 'open', mobile: isMobile(press) })
  return el.Button({ key: 'spec-open', label, variant: 'primary', onPress })
}

// spec 2026-11-24-pane-workflow-docs D6, D14: the actions drawn as their own buttons. `finder` runs `open` on the folder.
const OPENS: FileAction[] = ['open', 'reveal', 'finder']
const opens = (a: FileAction): a is Exclude<OpenAction, 'vscode'> => OPENS.includes(a)

// spec 2026-11-24-pane-workflow-docs D4, D7, D11, D14: the Files list from filesModel, in groups with a header and a
// count. A press on the name runs the item's primary action (D14 (3)): a file opens, a folder shows in Finder, a branch
// copies, a PR is a Link, and on a phone or for a missing path it copies. The terminal draws renderFilesLines rows: a
// path that is there is a file:// Link, then the open actions as text buttons. Remote surfaces draw one round chip per
// item (badge, marks, name, dim meta, and the actions with words, always drawn: D128 D9). A missing path is dim with
// `not yet` (D7).
function filesTree(el: El, dispatch: Dispatch, terminal: boolean, groups: FileGroup[]): unknown[] {
  if (!groups.length) return []
  const copy = (r: PaneResource) => (press: Press) => dispatch({ kind: 'copy', resource: r, surface: press?.surface })
  const run = (item: FileItem, a: FileAction) => (press: Press) =>
    dispatch(opens(a) ? { kind: 'open-file', target: item.resource.target, label: item.resource.label, action: a, mobile: isMobile(press) } : { kind: 'copy', resource: item.resource, surface: press?.surface })
  const openers = (item: FileItem, i: number) =>
    item.actions.filter(opens).map((a) => el.Button({ key: `${a}-${i}`, plain: true, label: actionLabel(a, terminal, item.resource), onPress: run(item, a) }))
  // The name: a Link for a web page, else a Button that runs the primary action.
  const nameOf = (item: FileItem, key: string, label: string) =>
    item.primary === 'link'
      ? el.Link({ key, href: item.resource.target, label })
      : terminal && opens(item.primary) && item.resource.kind === 'path'
        ? el.Link({ key, href: 'file://' + item.resource.target, label })
        : el.Button({ key, plain: true, label, ...(item.missing ? { dimColor: true } : {}), onPress: run(item, item.primary) })
  if (terminal) {
    // The row text without the open actions: those are drawn as Buttons beside it.
    const lines = renderFilesLines(groups.map((g) => ({ ...g, items: g.items.map((it) => ({ ...it, actions: it.actions.filter((a) => !OPENS.includes(a)) })) })))
    const rows: unknown[] = [el.Text({ children: ['Files'], bold: true })]
    let n = 0
    let i = 0
    for (const g of groups) {
      rows.push(...textLines(el.Text, [lines[n++]]))
      for (const item of g.items) {
        const line = lines[n++]
        const name = nameOf(item, `resource-${i}`, line.text)
        const buttons = openers(item, i)
        rows.push(buttons.length ? el.Box({ key: `row-${i}`, flexDirection: 'row', gap: 1, children: [name, ...buttons] }) : name)
        i++
      }
    }
    return rows
  }
  const children: unknown[] = []
  let i = 0
  for (const g of groups) {
    children.push(el.Box({ key: `group-${g.id}`, flexDirection: 'row', gap: 'xs', children: [el.Text({ bold: true, children: [g.title] }), el.Text({ dimColor: true, children: [String(g.count)] })] }))
    for (const item of g.items) {
      const r = item.resource
      const c = resourceChip(r)
      const name = nameOf(item, `resource-${i}`, c.title)
      const actions = [...openers(item, i), el.Button({ key: `copy-${i}`, plain: true, label: actionLabel('copy', false, r), onPress: copy(r) })]
      if (r.kind === 'url') actions.push(el.Link({ key: `link-${i}`, href: r.target, label: actionLabel('link', false, r) }))
      const marks = [
        ...(item.current ? [el.Text({ bold: true, color: c.tone, children: ['●'] })] : []),
        ...(item.done ? [el.Text({ color: 'green', children: ['✓'] })] : []),
      ]
      children.push(
        el.Box({
          key: `chip-${i}`,
          flexDirection: 'row',
          alignItems: 'center',
          // D128 D9: the actions go under the name when the chip is too narrow for one line.
          flexWrap: 'wrap',
          gap: 'sm',
          paddingX: 1,
          paddingY: 0,
          borderStyle: 'round',
          // A dim border vanished on a dark Desktop theme; gray stays visible at rest (A61).
          borderColor: 'gray',
          hover: { borderColor: c.tone },
          children: [
            // A coloured Text, not a bordered Box: a Desktop draws a bordered badge taller than the line (A61).
            el.Text({ color: c.tone, weight: 'semibold', children: [c.badge] }),
            ...marks,
            name,
            el.Text({ dimColor: true, children: [[c.meta, item.missing ? MISSING_NOTE : ''].filter(Boolean).map((t) => '· ' + t).join(' ')] }),
            el.Box({ flexDirection: 'row', gap: 'xs', children: actions }),
          ],
        }),
      )
      i++
    }
  }
  return [
    el.Box({
      flexDirection: 'column',
      marginTop: 'md',
      children: [
        el.Text({ children: ['Files'], bold: true }),
        // A list, one chip per line as wide as the pane (A61).
        el.Box({ key: 'files-list', flexDirection: 'column', alignItems: 'stretch', gap: 'xs', marginTop: 'xs', children }),
      ],
    }),
  ]
}

function planOf(i: FloorItem): ItemPlan {
  return itemPlan({ id: i.id, project: i.project, kind: i.kind, title: i.title, body: i.body ?? '', task_id: i.task_id ?? null, questions: i.questions, details: i.details })
}

// The opened item: its body, the recommendation, a row of options per question, and its actions. D110: a press from
// a phone says so in its Msg, and reduce makes it wait for Confirm on the Mac.
function itemDetail(s: State, el: El, dispatch: Dispatch, i: FloorItem, surface: string): unknown[] {
  const key = floorItemKey(i)
  const plan = planOf(i)
  const out: unknown[] = []
  const body = (i.body ?? '').split('\n').filter((l) => l.trim()).slice(0, 8)
  for (const [n, l] of body.entries()) out.push(el.Text({ key: `body-${key}-${n}`, dimColor: true, children: ['    ' + l], wrap: 'truncate-end' }))
  const rec = plan.questions.length ? plan.questions.map((q) => q.recommended).join(', ') : plan.actions.find((a) => a.recommended)?.label
  if (rec) out.push(el.Text({ key: `rec-${key}`, children: [`    Recommended: ${rec}${plan.reason ? ` · ${plan.reason}` : ''}`], wrap: 'truncate-end' }))
  const c = s.floorConfirm
  if (c?.key === key) {
    out.push(el.Box({ key: `confirm-row-${key}`, flexDirection: 'row', gap: 'sm', children: [
      el.Button({ key: `confirm-${key}`, label: `Confirm on the Mac: ${c.label}`, variant: 'primary', onPress: () => dispatch({ kind: 'floor-confirm', args: c.args }) }),
      el.Button({ key: `cancel-${key}`, label: 'Cancel', onPress: () => dispatch({ kind: 'floor-cancel' }) }),
    ] }))
    return out
  }
  for (const [qi, q] of plan.questions.entries()) {
    if (plan.questions.length > 1) out.push(el.Text({ key: `q-${key}-${qi}`, children: ['    ' + q.question], wrap: 'truncate-end' }))
    const buttons = q.options.map((o, oi) => {
      const chosen = s.floorChoices[q.question] === o
      return el.Button({
        key: `choice-${key}-${qi}-${oi}`,
        label: (chosen ? '✓ ' : '') + o,
        ...(o === q.recommended ? { variant: 'primary' } : {}),
        onPress: (press: Press) => dispatch({ kind: 'floor-choice', item: i, question: q.question, option: o, questions: plan.questions.length, mobile: isMobile(press) }),
      })
    })
    out.push(el.Box({ key: `choices-${key}-${qi}`, flexDirection: 'row', flexWrap: 'wrap', gap: 'sm', children: buttons }))
  }
  if (plan.questions.length > 1) {
    const ready = plan.questions.every((q) => s.floorChoices[q.question])
    if (ready) out.push(el.Button({ key: `send-${key}`, label: 'Send', variant: 'primary', onPress: (press: Press) => dispatch({ kind: 'floor-send', item: i, mobile: isMobile(press) }) }))
  }
  const actions = plan.actions
    .map((a, ai) => ({ a, ai }))
    .filter(({ a }) => !(a.mac && surface === 'mobile'))
    .map(({ a, ai }) => {
      const k = `action-${key}-${ai}`
      if (a.link) return el.Link({ key: k, href: a.link, label: a.label })
      return el.Button({ key: k, label: a.label, ...(a.recommended ? { variant: 'primary' } : {}), onPress: (press: Press) => dispatch({ kind: 'floor-action', key, label: a.label, args: a.args ?? null, mobile: isMobile(press) }) })
    })
  if (actions.length) out.push(el.Box({ key: `actions-${key}`, flexDirection: 'row', flexWrap: 'wrap', gap: 'sm', children: actions }))
  return out
}

// D128 D8: the inbox line is a button that opens the first waiting item in place, as a floor row does; the opened
// item answers through the floor's own Msgs (D109, D110).
function inboxRows(s: State, el: El, dispatch: Dispatch, line: unknown, surface: string): unknown[] {
  const item = firstInboxItem(s)
  if (!item) return [line]
  const key = floorItemKey(item)
  const button = el.Button({ key: `inbox-${key}`, plain: true, onPress: () => dispatch({ kind: 'floor-item', key }), children: [line] })
  return [button, ...(s.floorOpen === key ? itemDetail(s, el, dispatch, item, surface) : [])]
}

// D128 D8, D10: under a picture the inbox has the terminal's lines, as a theme would draw them: the header in bold,
// the first item as a real button with its title (a yellow line on a light theme is hard to read), and the count of
// more in a softer tone.
function inboxTree(s: State, el: El, dispatch: Dispatch, lines: TermLine[], surface: string): unknown[] {
  if (!lines.length) return []
  const rows: unknown[] = []
  for (const l of lines) {
    if (l.role !== 'inbox') {
      rows.push(el.Text({ children: [l.text.trim()], ...(l.bold ? { bold: true } : {}), ...(l.dim ? { dimColor: true } : {}) }))
      continue
    }
    const item = firstInboxItem(s)
    if (!item) continue
    const key = floorItemKey(item)
    const label = l.text.trim().replace(/^▸ /, '')
    rows.push(el.Button({ key: `inbox-${key}`, label, onPress: () => dispatch({ kind: 'floor-item', key }) }))
    if (s.floorOpen === key) rows.push(...itemDetail(s, el, dispatch, item, surface))
  }
  return [el.Box({ key: 'inbox', flexDirection: 'column', alignItems: 'flex-start', gap: 'xs', marginTop: 'sm', children: rows })]
}

// D109: the floor as Box/Text/Button on every screen, drawn from the floor lines. A task row opens that task; an
// item row opens its plan.
function floorTree(s: State, el: El, dispatch: Dispatch, surface: string): unknown {
  const rows: unknown[] = []
  for (const line of renderFloorLines(s.floor)) {
    const r = line.row
    if (r.kind === 'task') {
      const t = r.task
      const onPress = () => dispatch({ kind: 'pick', id: t.id, project: t.project, spec: r.summary.title ?? null, now: Date.now() })
      rows.push(el.Button({ key: `task-${t.project}/${t.id}`, plain: true, onPress, children: textLines(el.Text, [line]) }))
    } else if (r.kind === 'item') {
      const key = floorItemKey(r.item)
      rows.push(el.Button({ key: `item-${key}`, plain: true, onPress: () => dispatch({ kind: 'floor-item', key }), children: textLines(el.Text, [line]) }))
      if (s.floorOpen === key) rows.push(...itemDetail(s, el, dispatch, r.item, surface))
    } else rows.push(...textLines(el.Text, [line], r.kind === 'task-sub')) // only task lines truncate; the title, 'no tasks' and inbox header wrap, as before
  }
  return el.Box({ flexDirection: 'column', children: rows })
}

// The render log line for this draw (register.ts writes it through a `log` Msg), or null when nothing is logged.
export function renderEntry(s: State, el: El, f: Frame): Record<string, unknown> | null {
  if (s.view === 'floor' && !s.picked) return { surface: f.surface, view: s.view, kind: 'tree', tasks: s.floor.tasks.length, items: s.floor.items.length }
  if (!s.ctx) return null
  const d = drawn(s)
  return { surface: f.surface, view: s.view, kind: graphicalOf(f, el) ? 'svg' : 'lines', project: d.state.project, stage: d.state.stage, waiting: d.state.waiting, route: d.state.route, task: d.ctx?.id ?? null }
}

// The pane: the floor while it is open (and no task is picked on it), else the drawn task or this session's stage
// as an Svg on a graphical surface and as lines elsewhere, its Files, and the way back or the pick list.
export function view(s: State, el: El, dispatch: Dispatch, f: Frame): unknown {
  const { Box, Text, Svg } = el
  if (s.view === 'floor' && !s.picked) return floorTree(s, el, dispatch, f.surface)
  if (!s.ctx) return Text({ children: ['bake: no project yet'] })
  const drawSvg = graphicalOf(f, el)
  // spec 2026-12-16-pane-activity D1: the picture is drawn at its own pixel width, never wider than its class allows.
  const layout = paneLayout(f.bodyColumns)
  const width = layout.imageWidth
  const d = drawn(s)
  // A task picked on the floor may be another project's: draw it with that project's graph.
  const own = s.picked && s.picked.project !== s.stage.project ? adapterOf(s, s.picked.project) : s.ctx.adapter
  const model = paneModel(own.graph, d.state, own.skill ?? 'bake', d.ctx, drawnBranch(s), drawnSpec(s), drawnInbox(s))
  const cols = Math.max(24, f.bodyColumns ?? 48)
  const docs = drawnDocs(s)
  // spec 2026-11-24-pane-workflow-docs D11: a remote surface folds task files; the stage marks the current documents.
  const groups = docs ? filesModel(docs.list, { surface: f.surface, stage: d.state.stage, exists: docs.exists, taskFiles: docs.taskFiles }) : []
  const files = groups.flatMap((g) => g.items.map((it) => it.resource))
  const lines = renderLines(model, cols)
  const own2 = s.picked ? null : s.taskId
  const activityOf = activityModel({
    spans: drawnTimeline(s),
    label: (id) => own.graph.nodes.find((n) => n.id === id)?.label ?? id,
    live: drawnLive(s),
    taskId: s.picked ? s.picked.id : own2,
    now: f.now ?? 0,
    open: s.activityOpen,
    ended: Boolean(d.ctx?.ended),
  })
  const activity = activityOf ? activityTree(el, dispatch, activityOf, !drawSvg) : []
  const code = vscodeButton(el, dispatch, s, f, !drawSvg)
  // D73: a picked task gets a way back on top; the own view gets the pick list below.
  const top = s.picked ? [s.view === 'floor' ? floorBack(el, dispatch, !drawSvg) : backButton(el, dispatch, !drawSvg)] : []
  const below = s.picked ? [] : pickTree(s, el, dispatch, !drawSvg)
  if (drawSvg && Svg) {
    const alt = lines.map((l) => l.text).join('\n') + (files.length ? `\nFiles: ${files.map((r) => r.label).join(', ')}` : '')
    const spec = model.card.spec ? specButton(el, dispatch, model.card.spec, f, false) : null
    // D128 D10: a picture has no buttons. The spec button and the inbox go where the terminal draws them, under the
    // context line: the picture is cut there and they sit between its two halves.
    const inbox = inboxTree(s, el, dispatch, renderInboxLines(model.inbox), f.surface)
    const between = [...(spec ? [spec] : []), ...inbox]
    let picture: unknown[]
    if (between.length) {
      const split = renderSvgSplit(model, width)
      picture = [Svg({ key: 'pane-head', source: split.head, alt, width }), ...between, Svg({ key: 'pane-stages', source: split.stages, alt: 'Stages', width })]
    } else picture = [Svg({ source: renderSvg(model, width), alt, width })]
    if (!files.length && !top.length && !below.length && !code && !between.length && !activity.length) return picture[0]
    // D1: a wide pane puts the card and the stages on the left and Activity and Files on the right.
    if (layout.columns) {
      const left = Box({ key: 'pane-left', flexDirection: 'column', width: Math.ceil(width / 8) + 1, flexShrink: 0, children: [...top, ...picture, ...(code ? [code] : [])] })
      const right = Box({ key: 'pane-right', flexDirection: 'column', flexGrow: 1, flexShrink: 1, gap: 'md', children: [...activity, ...filesTree(el, dispatch, false, groups), ...below] })
      return Box({ flexDirection: 'row', columnGap: 'md', alignItems: 'flex-start', children: [left, right] })
    }
    return Box({ flexDirection: 'column', children: [...top, ...picture, ...(code ? [code] : []), ...(activity.length ? [Box({ key: 'activity-gap', marginTop: 'md', children: activity })] : []), ...filesTree(el, dispatch, false, groups), ...below] })
  }
  // D122: on the terminal the button sits beside the branch line, or beside the title when there is no branch.
  const head = textLines(Text, lines)
  const specAt = lines.findIndex((l) => l.role === 'spec')
  if (specAt >= 0 && model.card.spec) head[specAt] = specButton(el, dispatch, model.card.spec, f, true)
  const inboxAt = lines.findIndex((l) => l.role === 'inbox')
  if (inboxAt >= 0) head.splice(inboxAt, 1, ...inboxRows(s, el, dispatch, head[inboxAt], f.surface))
  if (code) {
    const at = Math.max(0, lines.findIndex((l) => l.role === 'branch'))
    head[at] = Box({ key: 'head-row', flexDirection: 'row', gap: 1, children: [head[at], code] })
  }
  return Box({ flexDirection: 'column', children: [...top, ...head, ...(activity.length ? [Text({ children: [''] }), ...activity] : []), ...(files.length ? [Text({ children: [''] })] : []), ...filesTree(el, dispatch, true, groups), ...(below.length ? [Text({ children: [''] }), ...below] : [])] })
}
