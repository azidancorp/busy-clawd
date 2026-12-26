import { CLAY, HEIGHT, HELPER_WIDTH, INK, PALE, WIDTH } from './pixels'
import type { Part } from './pixels'

// How he is drawn in a terminal, which only has characters: his rectangles, at half their size, as rows of small blocks.

/**
 * What he is made of. `blocks` are two dots across and four down to a character, and look the most like him. `dots` are
 * the same in braille, with the terminal showing in between. `quarters` are only two by two, but every font has them.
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

// ---- Their colours ----

type Rgb = readonly [number, number, number]
const known = new Map<string, Rgb>()
const rgb = (color: string): Rgb => {
  const now = known.get(color) ?? ([1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)) as unknown as Rgb)
  known.set(color, now)

  return now
}
const mixed = (one: string, other: string): string => `#${rgb(one).map((n, i) => Math.round((n + (rgb(other)[i] ?? 0)) / 2).toString(16).padStart(2, '0')).join('')}`
const light = (color: string): number => {
  const [red, green, blue] = rgb(color)

  return 0.3 * red + 0.59 * green + 0.11 * blue
}
/** How different two colours look. A colour gone gray is missed more than one that got a little lighter or darker. */
const apart = (one: string, other: string): number => {
  const [a, b] = [rgb(one), rgb(other)]
  const lighter = light(one) - light(other)

  return lighter ** 2 + 3 * ((a[0] - b[0] - lighter) ** 2 + (a[2] - b[2] - lighter) ** 2)
}
/** As dark as his eyes, or the screen of a terminal. */
const isDark = (color: string): boolean => light(color) < 60

/** The colour that stands in best for all of these, and how far off it is. */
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

/** Some neighbouring characters of the same colours. Without a background, what he stands in front of shows through. */
export type Run = { text: string; color?: string; backgroundColor?: string }
type Dot = string | undefined

const maskOf = (dots: readonly Dot[], isIn: (color: string) => boolean): number => dots.reduce((sum, dot, i) => sum + (dot !== undefined && isIn(dot) ? 1 << i : 0), 0)

/** How far off a colour may be and still pass for the other, such as his hands for the rest of him. */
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
 * A character that something shows through, which leaves it one colour. What touches takes that on. Where he is part of it
 * whatever is on top gives its own, such as a leaf on his head: there is plenty of him to see. Anything small that floats by
 * is better left out than in the wrong colour.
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
/** One character, which has two colours at most. */
const blockOf = (dots: readonly Dot[]): Run => {
  if (dots.includes(undefined)) return openBlock(dots)
  const filled = dots as string[]
  const two = nearestTwo(filled)
  // Nothing but background has no seams, whatever the font.
  if (two === undefined) return { text: ' ', backgroundColor: filled[0] ?? '' }
  const [back, color] = two

  return { text: BLOCKS[maskOf(dots, one => apart(one, color) < apart(one, back))] ?? ' ', color, backgroundColor: back }
}
/** One character of dots, all in one colour. Whatever is darker than the rest is a gap between them. */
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

/** A dot of his eyes in his face, whichever is which. */
const isEye = (one: string, other: string): boolean => (one === INK && other === CLAY) || (one === CLAY && other === INK)
/**
 * Two dots as one, the second under the first, with what is above and below the two. Lines of writing, which would fill
 * their page, are mixed into it instead. His eyes stay sharp, and as tall as they are wherever they start.
 */
const folded = (above: Dot, top: Dot, bottom: Dot, below: Dot): Dot => {
  if (top === undefined || bottom === undefined || top === bottom) return top ?? bottom
  if (isEye(top, bottom)) return bottom === INK && below === INK ? CLAY : INK

  return top === below || bottom === above ? mixed(top, bottom) : top
}

/**
 * How far to the right everything is drawn, in his pixels: up against that side, so that he fills the same characters
 * whether or not there is room for anyone beside him.
 */
export const marginFor = (room: number): number => columnsFor(room) * ACROSS - WIDTH - room * HELPER_WIDTH

/** His rectangles, as rows of characters. */
export const cells = (parts: readonly Part[], room: number, style: Style): Run[][] => {
  const columns = columnsFor(room)
  const width = columns * 2
  const height = ROWS * 4
  const dots: Dot[] = Array.from({ length: width * height })

  /** From which dot to which. Whatever is a pixel of his or more is never lost, such as an eye that is shut. */
  const span = (from: number, long: number, most: number): readonly [number, number] => {
    const start = Math.round(from / 2)

    return [Math.max(0, start), Math.min(most, Math.max(Math.round((from + long) / 2), long >= 1 ? start + 1 : start))]
  }
  const isOpenEye = (part?: Part): boolean => part?.[4] === INK && part[2] === 2 && part[3] === 4
  parts.forEach((part, i) => {
    const [x, y, w, h, color] = part
    let [left, right] = span(x + marginFor(room), w, width)
    if (isOpenEye(part)) {
      // Halfway between two dots each eye goes toward the other, or one of them would end up on the edge of his face.
      const isSecond = isOpenEye(parts[i - 1]) && parts[i - 1]?.[1] === y
      if (isSecond) [left, right] = [Math.ceil((x + marginFor(room) - 1) / 2), Math.ceil((x + marginFor(room) + 1) / 2)]
      // Among dots a gap of one is easily missed, so there they are twice as wide.
      if (style === 'dots') [left, right] = isSecond ? [left - 1, right] : [left, right + 1]
    }
    const [top, bottom] = span(y, h, height)
    for (let j = top; j < bottom; j++) if (left < right) dots.fill(color, j * width + left, j * width + right)
  })
  const at = (x: number, y: number): Dot => dots[y * width + x]
  const inQuarters = (x: number, y: number): Dot => {
    const top = y - (y % 2)

    return folded(at(x, top - 1), at(x, top), at(x, top + 1), at(x, top + 2))
  }

  return Array.from({ length: ROWS }, (_, row) => {
    const runs: Run[] = []
    for (let column = 0; column < columns; column++) {
      const mine = Array.from({ length: 8 }, (_, i) => (style === 'quarters' ? inQuarters : at)(column * 2 + (i & 1), row * 4 + (i >> 1)))
      const one = characterOf(mine, style)
      const last = runs.at(-1)
      if (last !== undefined && last.color === one.color && last.backgroundColor === one.backgroundColor) last.text += one.text
      else runs.push({ ...one })
    }

    return runs
  })
}
