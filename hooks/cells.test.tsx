import { expect, test } from 'claude-code/testing'

import { ACROSS, BLOCKS, cells, columnsFor, DOTS, ROWS, styleFor, STYLES } from './cells'
import type { Run } from './cells'
import { IDLES } from './idles'
import { CLAY, GOLD, GRAY, INK, LINE, paint, PAPER } from './pixels'
import { COMPUTERS, frame, WIDTH } from './scenes'
import type { Helper, Part, Scene } from './scenes'

// How he comes out as characters, in a terminal.

const WORK = ['command', 'reply', 'code', 'read', 'web', 'team', 'stuck'] as const
const SCENES: Scene[] = ['idle', 'ponder', 'think', 'pause', 'done', 'sleep', 'spent', 'compact', ...WORK]
const MANY = { timeoutMs: 30_000 }

/** Draws as he is drawn in a terminal, and puts it back for whoever is next. */
const coarsely = <T,>(draw: () => T): T => {
  paint.isCoarse = true
  try {
    return draw()
  } finally {
    paint.isCoarse = false
  }
}
/** The color of every dot, read back from the characters: 2 to a column and 4 to a row. */
const dotsOf = (rows: readonly Run[][]): (string | undefined)[][] =>
  rows.flatMap(runs =>
    [0, 1, 2, 3].map(j =>
      runs.flatMap(({ text, color, backgroundColor }) =>
        [...text].flatMap(one => [0, 1].map(i => ((Math.max(BLOCKS.indexOf(one), DOTS.indexOf(one)) >> (j * 2 + i)) & 1 ? color : backgroundColor))),
      ),
    ),
  )
/** One character, from what is in it. */
const only = (...parts: Part[]): Run | undefined => cells(parts, 0, 'blocks')[0]?.[0]

test('there is one character for each way to fill eight dots', () => {
  for (const all of [BLOCKS, DOTS]) {
    expect(new Set(all).size).toBe(256)
    expect(all.every(one => [...one].length === 1)).toBe(true)
  }
  // Unicode names them by their dots, counted along the rows: the first and last of the new ones, and some of the old.
  expect([BLOCKS[0b100], BLOCKS[0b11111110]].map(one => one?.codePointAt(0))).toEqual([0x1cd00, 0x1cde5])
  expect([0, 0x0f, 0xf0, 0x55, 0xaa, 0xa5, 0xff].map(mask => BLOCKS[mask]).join('')).toBe(' ▀▄▌▐▚█')
  expect([0, 0b1, 0b10, 0b100, 0b1000000, 0b10000000, 0xff].map(mask => DOTS[mask]).join('')).toBe(' ⠁⠈⠂⡀⢀⣿')
})

test('every frame of every scene fills its characters, in every style, and is little enough to draw', MANY, () => {
  const known = { blocks: new Set(BLOCKS), dots: new Set(DOTS), quarters: new Set(' ▀▄▌▐▚▞▘▝▖▗▛▜▙▟█') }
  const helpers: Helper[] = [{ id: 0, age: 30, place: 0 }]
  const wrong: unknown[] = []
  coarsely(() => {
    for (const scene of SCENES) {
      for (let t = 0; t < 240; t += 5) {
        const room = t % 2
        const parts = frame(scene, t, t % COMPUTERS, undefined, { helpers: room > 0 ? helpers : [], room })
        for (const style of STYLES) {
          const rows = cells(parts, room, style)
          const texts = rows.map(runs => runs.map(({ text }) => text).join(''))
          const isWhole = texts.length === ROWS && texts.every(text => [...text].length === columnsFor(room) && [...text].every(one => known[style].has(one)))
          if (!isWhole || JSON.stringify(rows).length > 20_000) wrong.push([scene, t, style])
        }
      }
    }
  })
  expect(wrong).toEqual([])
})

test('he looks the same with a mini beside him as without', () => {
  coarsely(() => {
    for (const style of STYLES) {
      for (const scene of ['idle', 'command', 'code', 'read'] as const) {
        const alone = dotsOf(cells(frame(scene, 40, 2), 0, style))
        const beside = dotsOf(cells(frame(scene, 40, 2, undefined, { helpers: [{ id: 0, age: 30, place: 0 }], room: 1 }), 1, style))
        expect(beside.map(row => row.slice(-2 * (WIDTH / ACROSS)))).toEqual(alone)
      }
    }
  })
})

/** Which columns his face is in, and his eyes: whatever isn't his own color in there. */
const faceOf = (rows: readonly Run[][]): { face: number[]; eyes: number[] } => {
  const dots = dotsOf(rows)
  const face = dots.map(row => row.flatMap((color, i) => (color === CLAY ? [i] : []))).reduce((most, row) => (row.length > most.length ? row : most), [])
  const eyes = new Set<number>()
  dots.forEach(row => {
    const [from = 0, to = 0] = [row.indexOf(CLAY), row.lastIndexOf(CLAY)]
    row.forEach((color, i) => i > from && i < to && color !== CLAY && eyes.add(i))
  })

  return { face, eyes: [...eyes].sort((a, b) => a - b) }
}

test('both his eyes stay in his face wherever he looks', () => {
  coarsely(() => {
    for (const glance of [-3, -2, -1, 0, 1, 2, 3]) {
      const parts: Part[] = [
        [24, 28, 24, 16, CLAY],
        [28 + glance, 32, 2, 4, INK],
        [42 + glance, 32, 2, 4, INK],
      ]
      const { face, eyes } = faceOf(cells(parts, 0, 'blocks'))
      const [left = 0, right = 0] = [face[0], face.at(-1)]
      expect([glance, eyes.length]).toEqual([glance, 2])
      expect([glance, eyes.every(x => x > left && x < right)]).toEqual([glance, true])
    }
  })
})

test('an eye that is shut can still be seen', () => {
  coarsely(() => {
    for (const style of ['blocks', 'quarters'] as const) {
      for (let y = 28; y < 40; y++) expect([style, y, faceOf(cells([[24, 24, 24, 20, CLAY], [28, y, 4, 1, INK]], 0, style)).eyes.length]).toEqual([style, y, 2])
    }
  })
})

test('in quarters a shut eye is not as dark as an open one, or he would sleep with his eyes wide open', () => {
  const colorsWith = (...eye: Part): boolean => dotsOf(cells([[24, 24, 24, 20, CLAY], eye], 0, 'quarters')).flat().includes(INK)
  expect([colorsWith(28, 32, 2, 4, INK), colorsWith(27, 34, 4, 1, INK)]).toEqual([true, false])
})

test('lines of writing stay apart in every style, wherever the page has scrolled to', () => {
  for (const style of STYLES) {
    for (let y = 0; y < 8; y++) {
      const lines = Array.from({ length: 5 }, (_, i): Part => [8, 10 + y + i * 4, 24, 2, LINE])
      const column = dotsOf(cells([[4, 8, 32, 32, PAPER], ...lines], 0, style)).map(row => row[8])
      // From one line to the next there is always some page, or for dots a gap.
      const changes = column.filter((color, i) => color === LINE && column[i + 1] !== LINE).length
      if (style !== 'dots') expect([style, y, changes >= 2]).toEqual([style, y, true])
      expect([style, y, column.every(color => color === LINE)]).toEqual([style, y, false])
    }
  }
})

test('a screen has its frame on every side, wherever it stands', () => {
  const BLACK = '#0c0c0c'
  for (const style of ['blocks', 'quarters'] as const) {
    for (const x of [0, 1, 2, 3, 57, 58, 59, 60]) {
      for (let y = 0; y <= 8; y++) {
        const dots = dotsOf(cells([[x, y, 36, 30, GRAY], [x + 2, y + 2, 32, 26, BLACK]], 0, style))
        const rows = dots.flatMap((row, i) => (row.includes(BLACK) ? [i] : []))
        const [top = 0, bottom = 0] = [rows[0], rows.at(-1)]
        const middle = dots[Math.floor((top + bottom) / 2)] ?? []
        const [left, right] = [middle.indexOf(BLACK), middle.lastIndexOf(BLACK)]
        const around = [middle[left - 1], middle[right + 1], dots[top - 1]?.[left + 4], dots[bottom + 1]?.[left + 4]]
        expect([style, x, y, around]).toEqual([style, x, y, [GRAY, GRAY, GRAY, GRAY]])
      }
    }
  }
})

test('something on his head keeps its color, and something over it is not painted in his', () => {
  const head: Part = [0, 4, 4, 4, CLAY]
  // A leaf that has landed, and one still on its way down.
  expect(only([0, 2, 4, 2, GOLD], head)).toEqual({ text: BLOCKS[0b11111100], color: GOLD })
  expect(only([0, 0, 2, 2, GOLD], head)).toEqual({ text: '▄', color: CLAY })
  expect(only([0, 0, 2, 2, GOLD])).toEqual({ text: BLOCKS[0b1], color: GOLD })
})

test('a character with nothing behind it keeps the two colors that say the most', () => {
  expect(only([0, 0, 4, 8, PAPER])).toEqual({ text: ' ', backgroundColor: PAPER })
  expect(only([0, 0, 4, 8, PAPER], [0, 2, 4, 2, GRAY])).toEqual({ text: BLOCKS[0b1100], color: GRAY, backgroundColor: PAPER })
  // His own color is worth more than another shade of gray.
  const both = only([0, 0, 4, 8, PAPER], [0, 0, 4, 2, '#e0ddd6'], [0, 6, 4, 2, CLAY])
  expect([both?.color, both?.backgroundColor]).toEqual([CLAY, PAPER])
})

test('all he does to pass the time can be seen, in every style', () => {
  const wrong: unknown[] = []
  coarsely(() => {
    IDLES.forEach(({ name, lasts }, which) => {
      for (const style of STYLES) {
        const looks = new Set<string>()
        for (let t = 0; t < lasts; t += 4) looks.add(JSON.stringify(cells(frame('idle', 0, 0, undefined, undefined, 0, { which, t }), 0, style)))
        if (looks.size < 2) wrong.push([name, style, looks.size])
      }
    })
  })
  expect(wrong).toEqual([])
})

test('a style nobody has heard of is the usual one', () => {
  expect([...STYLES].map(styleFor)).toEqual([...STYLES])
  expect([undefined, '', 'braille', 3].map(styleFor)).toEqual(['blocks', 'blocks', 'blocks', 'blocks'])
})
