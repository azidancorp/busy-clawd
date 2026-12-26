import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { BLOCKS, columnsFor, DOTS, ROWS } from './cells'
import { CLAY, INK } from './pixels'

// The whole of him in a terminal: where he stands, what he is made of, and what he hears.

const beside = ({ floatColumns = 40, floatRows = 8 } = {}) =>
  ({
    plugin: 'busy-clawd',
    component: 'BesidePrompt',
    requestId: 'site:beside-prompt',
    props: { maxColumns: 50, floatRows, floatColumns, isWorking: false, view: {} },
    surface: 'terminal',
  }) as const
const engine = (on: On): void => {
  mock.clock(on, { now: 1_000_000 })
  on('agent.list', () => ({ value: [] }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
}
type Drawn = { find: (query: { type: 'Client' }) => Promise<unknown>; findAll: (query: { type: 'Text' | 'Box'; in: string }) => Promise<readonly { text: string; props: Record<string, unknown> }[]> }
const textsOf = async (ui: Drawn) => ui.findAll({ type: 'Text', in: 'clawd-0' })
/** Everything he is made of, in one line, and only what has his eyes in it. */
const lineOf = async (ui: Drawn): Promise<string> => (await textsOf(ui)).map(({ text }) => text).join('')
const lookOf = async (ui: Drawn): Promise<string> => JSON.stringify((await textsOf(ui)).filter(({ props }) => props.color === INK || props.backgroundColor === INK).map(({ text, props }) => [text, props.color]))

test('in a terminal he is nothing but characters, as wide and as high as he says', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(beside())
  await ui.advance(100)
  const line = await lineOf(ui)
  expect([...line].length).toBe(ROWS * columnsFor(1))
  expect([...line].every(one => BLOCKS.includes(one))).toBe(true)
  expect((await textsOf(ui)).some(({ props }) => props.color === CLAY || props.backgroundColor === CLAY)).toBe(true)
  // Whatever he doesn't cover shows what is behind it.
  expect((await ui.findAll({ type: 'Box', in: 'clawd-0' })).some(({ props }) => 'backgroundColor' in props)).toBe(false)
  expect((await ui.find({ type: 'Client' }))?.props).toMatchObject({ width: columnsFor(1), height: ROWS })
  await ui.unmount()
})

test('without room for him he stays away, and with less room his mini does', async ($, on) => {
  engine(on)
  for (const [room, columns] of [[{ floatRows: 5 }, undefined], [{ floatColumns: 26 }, undefined], [{ floatColumns: 27 }, columnsFor(0)], [{ floatColumns: 36 }, columnsFor(0)], [{ floatColumns: 37 }, columnsFor(1)]] as const) {
    const ui = await $.ui.mount(beside(room))
    expect([room, (await ui.find({ type: 'Client' }))?.props.width]).toEqual([room, columns])
    expect(await ui.keepsBeneath()).toBe(columns === undefined)
    await ui.unmount()
  }
})

test('he follows a response there too, with a mini beside him while an agent works', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(beside())
  const pass = async (tenths: number): Promise<void> => {
    for (let i = 0; i < tenths; i++) await ui.advance(100)
  }
  /** Whether there is anything at all where the mini would be. */
  const hasMini = async (): Promise<boolean> => {
    const line = [...(await lineOf(ui))]
    return line.some((one, i) => i % columnsFor(1) < columnsFor(1) - columnsFor(0) && one !== ' ')
  }
  await pass(2)
  const standing = await lineOf(ui)
  await $.turn.start({ text: 'hi', turnId: 't1' })
  await pass(20)
  expect(await lineOf(ui)).not.toBe(standing)
  expect(await hasMini()).toBe(false)
  await $.turn.start({ text: '', turnId: 'a', agentId: 'a' })
  await pass(20)
  expect(await hasMini()).toBe(true)
  await $.turn.complete({ turnId: 'a', agentId: 'a', reason: 'answer', answer: 'done', durationMs: 1, isAborted: false })
  await pass(60)
  expect(await hasMini()).toBe(false)
  await ui.unmount()
})

test('a press on him gets a smile, with or without the fraction of a cell, and one beside him nothing', async ($, on) => {
  engine(on)
  for (const [x, y, isHim, fine] of [[19, 4, true, undefined], [19, 4, true, { x: 19.4, y: 4.6 }], [30, 1, false, undefined], [2, 4, false, undefined]] as const) {
    const ui = await $.ui.mount(beside())
    await ui.advance(100)
    const before = await lookOf(ui)
    await ui.pointer({ type: 'down', x, y, button: 'right', ...(fine && { fine }) })
    await ui.advance(300)
    expect([x, y, await lookOf(ui)]).toEqual([x, y, before])
    await ui.pointer({ type: 'down', x, y, button: 'left', ...(fine && { fine }) })
    await ui.advance(300)
    expect([x, y, (await lookOf(ui)) !== before]).toEqual([x, y, isHim])
    await ui.unmount()
  }
})

for (const [style, isOne] of [['dots', (one: string) => DOTS.includes(one)], ['quarters', (one: string) => ' ▀▄▌▐▚▞▘▝▖▗▛▜▙▟█'.includes(one)]] as const) test(`he can be made of ${style} instead`, { options: { style } }, async ($, on) => {
  engine(on)
  const ui = await $.ui.mount(beside())
  await ui.advance(100)
  const line = await lineOf(ui)
  expect([...line].every(isOne)).toBe(true)
  expect(line.trim().length > 0).toBe(true)
  await ui.unmount()
})

test('the app draws him as it always has, whatever he is made of in a terminal', { options: { style: 'dots' } }, async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...beside({ floatColumns: 150, floatRows: 14 }), surface: 'desktop' })
  await ui.advance(100)
  expect(await ui.findAll({ type: 'Text', in: 'clawd-0' })).toHaveLength(0)
  expect((await ui.findAll({ type: 'Box', in: 'clawd-0' })).some(({ props }) => props.backgroundColor === CLAY)).toBe(true)
  await ui.unmount()
})
