import { describe, expect, it } from 'vitest'
import type { EyeSettings } from '../src/core/eyes.ts'
import { DEFAULT_LOCKS, genesToSettings, resolveGenes } from '../src/core/genome.ts'
import {
  MOUTH_STYLES,
  type MouthSettings,
  mouthPixels,
  mouthWidth,
  placeMouth,
  sanitizeMouth,
} from '../src/core/mouths.ts'
import { Area } from '../src/core/placement.ts'
import { SeededRng } from '../src/core/rng.ts'
import { generateSprite } from '../src/core/sprite.ts'
import type { Sprite, SpriteSettings } from '../src/core/types.ts'
import { frameOffsets } from '../src/render/rasterize.ts'
import { seedList } from '../tools/presets.ts'

const EYES: EyeSettings = { count: 2, size: 3, style: 'round', layout: 'symmetric', blink: false }
const SMILE: MouthSettings = { style: 'smile', size: 4 }

function settingsFor(
  seed: number,
  mouth?: Partial<MouthSettings>,
  eyes: Partial<EyeSettings> = EYES,
  size = 32,
): SpriteSettings {
  const base = { seed, width: size, height: size, outline: true, palette: { seed } }
  return { ...genesToSettings(resolveGenes(seed, DEFAULT_LOCKS), base), eyes, mouth }
}

const mouthOf = (sprite: Sprite) => sprite.layers.find((layer) => layer.kind === 'mouth')

function boxOf(cells: Array<{ x: number; y: number }>) {
  const xs = cells.map((cell) => cell.x)
  const ys = cells.map((cell) => cell.y)
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs) + 1,
    height: Math.max(...ys) - Math.min(...ys) + 1,
  }
}

function rectangle(width: number, height: number, x0: number, y0: number, w: number, h: number): Area {
  const mask = new Uint8Array(width * height)
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) mask[y * width + x] = 1
  return new Area(mask, width, height)
}

describe('mouth placement', () => {
  const rng = () => new SeededRng(5)

  it('centers the mouth with a margin when there is room, near the best row', () => {
    const mouth = placeMouth(rectangle(20, 16, 2, 2, 16, 12), 'smile', 4, 4, 8, rng())
    expect(mouth).toEqual({ x: 8, y: 8, width: 4, height: 2 })
  })

  it('makes the mouth smaller, then moves it near the axis, only when it does not fit', () => {
    // 4 pixels of width around the axis: a 6-pixel mouth becomes 4 pixels wide, without a margin.
    expect(placeMouth(rectangle(20, 10, 8, 2, 4, 6), 'line', 6, 0, 4, rng())?.width).toBe(4)
    // The axis has no body: the mouth goes next to it.
    const mask = new Uint8Array(20 * 10)
    for (let y = 2; y < 8; y++) for (let x = 2; x < 9; x++) mask[y * 20 + x] = 1
    const mouth = placeMouth(new Area(mask, 20, 10), 'line', 4, 0, 4, rng())
    expect(mouth?.width).toBe(4)
    expect((mouth?.x ?? 0) + 4).toBeLessThanOrEqual(9)
    expect(placeMouth(rectangle(20, 10, 0, 0, 0, 0), 'line', 4, 0, 4, rng())).toBeUndefined()
  })

  it('scales the width as the eye size, and keeps the settings in their ranges', () => {
    expect([mouthWidth(4, 32, 32), mouthWidth(4, 64, 64), mouthWidth(2, 16, 16), mouthWidth(8, 128, 128)]).toEqual([
      4, 6, 2, 16,
    ])
    expect(sanitizeMouth({ size: 99, style: 'shout' as never })).toEqual({ style: 'smile', size: 8 })
  })
})

describe('mouth shapes', () => {
  const rows = (style: (typeof MOUTH_STYLES)[number], width: number, height: number) => {
    const lines = Array.from({ length: height }, () => '.'.repeat(width).split(''))
    for (const { dx, dy, role } of mouthPixels(style, width, height, 8)) lines[dy][dx] = role === 'pupil' ? 'X' : 'o'
    return lines.map((line) => line.join(''))
  }

  it('draws a line, a smile and a frown', () => {
    expect(rows('line', 4, 1)).toEqual(['XXXX'])
    expect(rows('smile', 4, 2)).toEqual(['X..X', '.XX.'])
    expect(rows('frown', 4, 2)).toEqual(['.XX.', 'X..X'])
  })

  it('draws an open mouth with a tongue, fangs, and a grin with teeth', () => {
    expect(rows('open', 4, 2)).toEqual(['XXXX', 'XooX'])
    expect(rows('open', 6, 3)).toEqual(['.XXXX.', 'XXXXXX', '.oooo.'])
    expect(rows('fangs', 4, 2)).toEqual(['oXXo', 'XXXX'])
    expect(rows('fangs', 6, 3)).toEqual(['XoXXoX', 'XoXXoX', 'XXXXXX'])
    expect(rows('grin', 6, 3)).toEqual(['ooXooX', 'XXXXXX', 'ooXooX'])
  })

  it('draws every style inside its box, at every width, and a short line at 2 pixels', () => {
    for (const style of MOUTH_STYLES.filter((name) => name !== 'none')) {
      for (let width = 2; width <= 8; width++) {
        const height =
          width <= 2 ? 1 : style === 'line' ? 1 : style === 'smile' || style === 'frown' ? 2 : width >= 6 ? 3 : 2
        const pixels = mouthPixels(style, width, height, 8)
        expect(pixels.length).toBeGreaterThan(0)
        expect(pixels.every(({ dx, dy }) => dx >= 0 && dy >= 0 && dx < width && dy < height)).toBe(true)
        expect(new Set(pixels.map(({ dx, dy }) => `${dx},${dy}`)).size).toBe(pixels.length)
      }
      expect(rows(style, 2, 1)).toEqual(['XX'])
    }
  })

  it('outlines the teeth of a grin when the outline is on', () => {
    for (const seed of seedList(10)) {
      const grin = { style: 'grin' as const, size: 6 }
      const outlined = mouthOf(generateSprite(settingsFor(seed, grin)))
      const plain = mouthOf(generateSprite({ ...settingsFor(seed, grin), outline: false }))
      // A grin of 2 pixels is a short line, without teeth or an outline.
      if (!outlined || !plain || boxOf(outlined.cells.filter((cell) => cell.role !== 'outline')).height < 2) continue
      const outlines = (layer: typeof outlined) => layer.cells.filter((cell) => cell.role === 'outline').length
      expect(outlines(outlined)).toBeGreaterThan(0)
      expect(outlines(plain)).toBe(0)
    }
  })
})

describe('placed mouths', () => {
  it('puts the mouth on the body part of the eyes, below them, not on holes or eyes', () => {
    for (const seed of seedList(60)) {
      const sprite = generateSprite(settingsFor(seed, SMILE))
      const mouth = mouthOf(sprite)
      if (!mouth) continue
      const part = sprite.layers[mouth.parent]
      expect(part.kind).toBe('body')
      const body = new Set(part.cells.filter((cell) => cell.role === 'fill').map((cell) => `${cell.x},${cell.y}`))
      const others = new Set(
        sprite.layers
          .filter((layer) => layer !== part && layer !== mouth)
          .flatMap((layer) => layer.cells.map((cell) => `${cell.x},${cell.y}`)),
      )
      const eyeBottom = Math.max(
        -1,
        ...sprite.layers
          .filter((layer) => layer.kind === 'eye' && layer.parent === mouth.parent)
          .flatMap((layer) => layer.cells.map((cell) => cell.y)),
      )
      for (const cell of mouth.cells) {
        expect(body.has(`${cell.x},${cell.y}`)).toBe(true)
        expect(others.has(`${cell.x},${cell.y}`)).toBe(false)
        expect(cell.y).toBeGreaterThanOrEqual(eyeBottom + 2)
      }
    }
  })

  it('gives almost every monster a mouth, centered on most of them', () => {
    const sprites = seedList(100).map((seed) => generateSprite(settingsFor(seed, SMILE)))
    const mouths = sprites.map(mouthOf)
    // A monster has no mouth only when its eyes are on the lowest rows of their body part.
    expect(mouths.filter(Boolean).length).toBeGreaterThanOrEqual(90)
    const centered = sprites.filter((sprite) => {
      const mouth = mouthOf(sprite)
      if (!mouth) return false
      const box = boxOf(mouth.cells)
      return 2 * box.x + box.width === sprite.width
    })
    expect(centered.length).toBeGreaterThanOrEqual(75)
  })

  it('does not change the shape, the colors or the eyes', () => {
    for (const seed of seedList(20)) {
      const without = generateSprite(settingsFor(seed))
      const withMouth = generateSprite(settingsFor(seed, SMILE))
      expect(withMouth.shape).toEqual(without.shape)
      expect(withMouth.palette).toEqual(without.palette)
      expect(withMouth.layers.filter((layer) => layer.kind !== 'mouth')).toEqual(without.layers)
      expect(generateSprite(settingsFor(seed, { style: 'none', size: 4 }))).toEqual(without)
    }
  })

  it('places a mouth without eyes, and moves it with its body part', () => {
    for (const seed of seedList(20)) {
      const sprite = generateSprite(settingsFor(seed, SMILE, { ...EYES, count: 0 }))
      const index = sprite.layers.findIndex((layer) => layer.kind === 'mouth')
      if (index < 0) continue
      for (const phase of [0.5, 2.5, 4.5]) {
        const offsets = frameOffsets(sprite, { phase, motion: 1 })
        expect(offsets[index]).toBe(offsets[sprite.layers[index].parent])
      }
    }
  })

  it('gives the same mouth for the same settings', () => {
    const settings = settingsFor(seedList(4)[3], { style: 'frown', size: 6 })
    expect(generateSprite(settings)).toEqual(generateSprite(settings))
  })
})
