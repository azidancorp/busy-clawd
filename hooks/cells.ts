import { CLAY, HEIGHT, HELPER_WIDTH, INK, PALE, WIDTH } from './pixels'
import type { Part } from './pixels'

// How he is drawn in a terminal, which only has characters: his rectangles, at half their size, as rows of small blocks.

/**
 * What he is made of. `blocks` are two dots across and four down to a character, and look the most like him. `dots` are
 * the same in braille, with the terminal showing in between. `quarters` are only two by two, but they are much older, so
 * nearly every font has them.
 */
export const STYLES = ['blocks', 'dots', 'quarters'] as const
export type Style = (typeof STYLES)[number]
/** The style by that name, or the usual one. */
export const styleFor = (name: unknown): Style => STYLES.find(style => style === name) ?? 'blocks'

/** How many of his pixels make a character, across and down. */
export const ACROSS = 4
export const DOWN = 8
export const ROWS = HEIGHT / DOWN
export const columnsFor = (room: number): number => Math.ceil((WIDTH + room * HELPER_WIDTH) / ACROSS)

// ---- The characters ----

/**
 * A character is known by which of its eight dots are filled, one bit each: the top left, the one beside it, and so on
 * down. Unicode had these before it had the rest, all over the place.
 */
const OLDER: Readonly<Record<number, number>> = {
  0x00: 0x20, 0x01: 0x1cea8, 0x02: 0x1ceab, 0x03: 0x1fb82, 0x05: 0x2598, 0x0a: 0x259d, 0x0f: 0x2580, 0x14: 0x1fbe6, 0x28: 0x1fbe7,
  0x3f: 0x1fb85, 0x40: 0x1cea3, 0x50: 0x2596, 0x55: 0x258c, 0x5a: 0x259e, 0x5f: 0x259b, 0x80: 0x1cea0, 0xa0: 0x2597, 0xa5: 0x259a,
  0xaa: 0x2590, 0xaf: 0x259c, 0xc0: 0x2582, 0xf0: 0x2584, 0xf5: 0x2599, 0xfa: 0x259f, 0xfc: 0x2586, 0xff: 0x2588,
}
const ALL = Array.from({ length: 256 }, (_, mask) => mask)
const BITS = [0, 1, 2, 3, 4, 5, 6, 7] as const
/** The rest follow each other from here, in order. */
const NEWER = 0x1cd00
const newer = ALL.filter(mask => OLDER[mask] === undefined)
export const BLOCKS: readonly string[] = ALL.map(mask => String.fromCodePoint(OLDER[mask] ?? NEWER + newer.indexOf(mask)))
/** Braille numbers its dots down the left, down the right, and then the two at the bottom, which came later. */
const BRAILLE = [0x01, 0x08, 0x02, 0x10, 0x04, 0x20, 0x40, 0x80] as const
export const DOTS: readonly string[] = ALL.map(mask => (mask === 0 ? ' ' : String.fromCodePoint(BRAILLE.reduce((sum, dot, i) => sum + ((mask >> i) & 1) * dot, 0x2800))))

// ---- Their colors ----

type Rgb = readonly [number, number, number]
const known = new Map<string, Rgb>()
const rgb = (color: string): Rgb => {
  const now = known.get(color) ?? ([1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)) as unknown as Rgb)
  known.set(color, now)

  return now
}
const light = (color: string): number => {
  const [red, green, blue] = rgb(color)

  return 0.3 * red + 0.59 * green + 0.11 * blue
}
/** How different two colors look. A color gone gray is missed more than one that got a little lighter or darker. */
const apart = (one: string, other: string): number => {
  const [a, b] = [rgb(one), rgb(other)]
  const lighter = light(one) - light(other)

  return lighter ** 2 + 3 * ((a[0] - b[0] - lighter) ** 2 + (a[2] - b[2] - lighter) ** 2)
}
/** As dark as his eyes, or the screen of a terminal. */
const isDark = (color: string): boolean => light(color) < 60

/** The color that stands in best for all of these, and how far off it is. */
const nearest = (colors: readonly string[]): string | undefined => {
  const off = (color: string): number => colors.reduce((sum, one) => sum + apart(one, color), 0)

  return [...new Set(colors)].sort((a, b) => off(a) - off(b))[0]
}
/** The two that do, the commoner one first. */
const nearestTwo = (colors: readonly string[]): readonly [string, string] | undefined => {
  const each = [...new Set(colors)]
  let best: readonly [string, string] | undefined
  let least = Number.POSITIVE_INFINITY
  each.forEach((a, i) =>
    each.slice(i + 1).forEach(b => {
      const off = colors.reduce((sum, one) => sum + Math.min(apart(one, a), apart(one, b)), 0)
      if (off < least) [best, least] = [[a, b], off]
    }),
  )
  if (best === undefined) return undefined
  const [a, b] = best

  return colors.filter(one => apart(one, a) <= apart(one, b)).length * 2 >= colors.length ? [a, b] : [b, a]
}

/** Some neighbouring characters of the same colors. Without a background, what he stands in front of shows through. */
export type Run = { text: string; color?: string; backgroundColor?: string }
type Dot = string | undefined

const maskOf = (dots: readonly Dot[], isIn: (color: string) => boolean): number => dots.reduce((sum, dot, i) => sum + (dot !== undefined && isIn(dot) ? 1 << i : 0), 0)

/** How far off a color may be and still pass for the other, such as his hands for the rest of him. */
const CLOSE = 5000
/** The dots that hang together, in separate masks, the largest one last. */
const groupsOf = (mask: number): number[] => {
  const groups: number[] = []
  for (let left = mask; left !== 0; ) {
    let group = left & -left
    for (let last = 0; last !== group; ) {
      last = group
      group |= (((group & 0x55) << 1) | ((group & 0xaa) >> 1) | (group << 2) | (group >> 2)) & mask
    }
    groups.push(group)
    left &= ~group
  }
  const size = (group: number): number => BITS.filter(i => (group >> i) & 1).length

  return groups.sort((a, b) => size(a) - size(b))
}
/**
 * A character that something shows through, which leaves it one color. What touches takes that on. Where he is part of it
 * whatever is on top gives its own, such as a leaf on his head: there is plenty of him to see. Anything small that floats by
 * is better left out than in the wrong color.
 */
const openBlock = (dots: readonly Dot[]): Run => {
  // An eye at the edge of a small face would be gone, or a dot of his thought, so they are left open.
  const shown = dots.includes(CLAY) || dots.includes(PALE) ? dots.map(dot => (dot === INK ? undefined : dot)) : dots
  const colorOf = (group: number): string | undefined => {
    const its = shown.map((dot, i) => (((group >> i) & 1) === 1 ? dot : undefined))
    const lit = its.map(dot => (dot === undefined || isDark(dot) ? undefined : dot))
    const top = lit.findIndex(dot => dot !== undefined) & ~1
    const isUnder = lit.includes(CLAY) && !lit.slice(top, top + 2).includes(CLAY)
    const all = lit.every(dot => dot === undefined) ? its : isUnder ? lit.filter(dot => dot !== CLAY) : lit.includes(CLAY) ? [CLAY] : lit

    return nearest(all.filter(dot => dot !== undefined))
  }
  const groups = groupsOf(maskOf(shown, () => true))
  const color = colorOf(groups.at(-1) ?? 0)
  if (color === undefined) return { text: ' ' }
  const mask = groups.filter(group => apart(colorOf(group) ?? color, color) < CLOSE).reduce((sum, group) => sum | group, 0)

  return { text: BLOCKS[mask] ?? ' ', color }
}
/** One character, which has two colors at most. */
const blockOf = (dots: readonly Dot[]): Run => {
  if (dots.includes(undefined)) return openBlock(dots)
  const filled = dots as string[]
  const two = nearestTwo(filled)
  // Nothing but background has no seams, whatever the font.
  if (two === undefined) return { text: ' ', backgroundColor: filled[0] ?? '' }
  const [back, color] = two

  return { text: BLOCKS[maskOf(dots, one => apart(one, color) < apart(one, back))] ?? ' ', color, backgroundColor: back }
}
/** One character of dots, all in one color. Whatever is darker than the rest is a gap between them. */
const dotOf = (dots: readonly Dot[]): Run => {
  const lit = dots.filter(dot => dot !== undefined && !isDark(dot)) as string[]
  const color = nearest(lit)
  if (color === undefined) return { text: ' ' }

  return { text: DOTS[maskOf(dots, one => light(one) > Math.max(...lit.map(light)) - 40)] ?? ' ', color }
}

/** Most of a frame is the same as the last, so what has been worked out is kept, up to this many characters. */
const KEPT = 4000
const made = new Map<string, Run>()
const characterOf = (dots: readonly Dot[], style: Style): Run => {
  const key = `${style === 'dots'} ${dots.join()}`
  const one = made.get(key) ?? (style === 'dots' ? dotOf(dots) : blockOf(dots))
  if (made.size >= KEPT) made.clear()
  made.set(key, one)

  return one
}

// ---- The picture ----

/** Which row of `quarters` some writing is in: the same as the bar behind it, which is a pixel taller on either side. */
const rowOf = ([, y, , h]: Part): number => Math.round((y + Math.ceil(h / 2) - 2) / 4)
/**
 * Lines of writing are as far apart as `quarters` are high, so they would fill the whole page. Every other one is left out
 * there, and the rest get a row each. These are all that have another right above or below them, and whether they stay.
 */
const writingIn = (parts: readonly Part[]): Map<Part, boolean> => {
  // A cursor is a little higher than its line.
  const thin = parts.filter(([, , w, h]) => h === 2 || (h === 3 && w === 2))
  const far = ([x, y, w, h]: Part, [left, top, wide, high]: Part): number => (x < left + wide + 8 && left < x + w + 8 ? Math.abs(y + h / 2 - top - high / 2) : 0)
  const hasOther = (one: Part, from: number, to: number): boolean => thin.some(other => far(one, other) > from && far(one, other) < to)

  return new Map(thin.filter(one => hasOther(one, 3, 5) && !hasOther(one, 1, 3)).map(one => [one, rowOf(one) % 2 === 0]))
}
/** A shut eye is much thinner than `quarters` are high. As dark as an open one it would look wide awake. */
const LID = '#7c4b3a'

/**
 * How far to the right everything is drawn, in his pixels: up against that side, so that he fills the same characters
 * whether or not there is room for anyone beside him.
 */
export const marginFor = (room: number): number => columnsFor(room) * ACROSS - WIDTH - room * HELPER_WIDTH

/** His rectangles, as rows of characters. */
export const cells = (parts: readonly Part[], room: number, style: Style): Run[][] => {
  const columns = columnsFor(room)
  const width = columns * 2
  /** How many dots a character is deep, and how many of his pixels each of them is. */
  const deep = style === 'quarters' ? 2 : 4
  const tall = DOWN / deep
  const height = ROWS * deep
  const dots: Dot[] = Array.from({ length: width * height })
  const writing = style === 'quarters' ? writingIn(parts) : undefined

  /** From which dot to which. Whatever is a pixel of his or more is never lost, such as an eye that is shut. */
  const span = (from: number, long: number, per: number, most: number): readonly [number, number] => {
    const start = Math.round(from / per)

    return [Math.max(0, start), Math.min(most, Math.max(Math.round((from + long) / per), long >= 1 ? start + 1 : start))]
  }
  const isOpenEye = (part?: Part): boolean => part?.[4] === INK && part[2] === 2 && part[3] === 4
  const fill = (color: string, left: number, top: number, right: number, bottom: number): void => {
    for (let j = top; j < bottom; j++) if (left < right) dots.fill(color, j * width + left, j * width + right)
  }
  /** Whether one is a frame around the other, with some of it to see on every side. */
  const isAround = ([fx, fy, fw, fh]: Part, [x, y, w, h]: Part): boolean => w >= 12 && h >= 10 && x > fx && x + w < fx + fw && y > fy && y + h < fy + fh
  parts.forEach((part, i) => {
    const [x, y, w, h, color] = part
    const isKept = writing?.get(part)
    if (isKept === false) return
    let [left, right] = span(x + marginFor(room), w, ACROSS / 2, width)
    let [top, bottom] = isKept === true ? [rowOf(part), rowOf(part) + 1] : span(y, h, tall, height)
    if (isOpenEye(part)) {
      // Halfway between two dots each eye goes toward the other, or one of them would end up on the edge of his face.
      const isSecond = isOpenEye(parts[i - 1]) && parts[i - 1]?.[1] === y
      if (isSecond) [left, right] = [Math.ceil((x + marginFor(room) - 1) / 2), Math.ceil((x + marginFor(room) + 1) / 2)]
      // Among dots a gap of one is easily missed, so there they are twice as wide.
      if (style === 'dots') [left, right] = isSecond ? [left - 1, right] : [left, right + 1]
    }
    // A frame that would end up behind its screen comes out a dot on that side, and where there is no more room the screen
    // gives way.
    const frame = parts[i - 1]
    if (frame !== undefined && isAround(frame, part)) {
      fill(frame[4], Math.max(0, left - 1), Math.max(0, top - 1), Math.min(width, right + 1), Math.min(height, bottom + 1))
      ;[left, top, right, bottom] = [Math.max(1, left), Math.max(1, top), Math.min(width - 1, right), Math.min(height - 1, bottom)]
    }
    const ink = style === 'quarters' && color === INK && h === 1 ? LID : color
    fill(ink, left, top, right, bottom)
  })

  return Array.from({ length: ROWS }, (_, row) => {
    const runs: Run[] = []
    for (let column = 0; column < columns; column++) {
      const mine = Array.from({ length: 8 }, (_, i) => dots[(row * deep + Math.floor(((i >> 1) * deep) / 4)) * width + column * 2 + (i & 1)])
      const one = characterOf(mine, style)
      const last = runs.at(-1)
      if (last !== undefined && last.color === one.color && last.backgroundColor === one.backgroundColor) last.text += one.text
      else runs.push({ ...one })
    }

    return runs
  })
}
