import { describe, expect, it } from 'vitest'
import { type EyeSettings, eyeDiameter, placeEyes, sanitizeEyes } from '../src/core/eyes.ts'
import { DEFAULT_LOCKS, genesToSettings, resolveGenes } from '../src/core/genome.ts'
import { Area, boxesTouch } from '../src/core/placement.ts'
import { SeededRng } from '../src/core/rng.ts'
import { generateSprite } from '../src/core/sprite.ts'
import type { Sprite, SpriteLayer, SpriteSettings } from '../src/core/types.ts'
import { frameOffsets } from '../src/render/rasterize.ts'
import { seedList } from '../tools/presets.ts'

const ROUND: EyeSettings = { count: 2, size: 3, style: 'round', layout: 'symmetric', blink: false }

function settingsFor(seed: number, eyes?: Partial<EyeSettings>, size = 32): SpriteSettings {
  const base = { seed, width: size, height: size, outline: true, palette: { seed } }
  return { ...genesToSettings(resolveGenes(seed, DEFAULT_LOCKS), base), eyes }
}

const eyesOf = (sprite: Sprite) => sprite.layers.filter((layer) => layer.kind === 'eye')

/** The box of an eye layer, without its outline. */
function boxOf(layer: SpriteLayer) {
  const cells = layer.cells.filter((cell) => cell.role !== 'outline')
  const xs = cells.map((cell) => cell.x)
  const ys = cells.map((cell) => cell.y)
  return { x: Math.min(...xs), y: Math.min(...ys), size: Math.max(...xs) - Math.min(...xs) + 1 }
}

/** An area with a filled rectangle in a grid. */
function rectangle(width: number, height: number, x0: number, y0: number, w: number, h: number): Area {
  const mask = new Uint8Array(width * height)
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) mask[y * width + x] = 1
  return new Area(mask, width, height)
}

describe('placement area', () => {
  it('tests boxes as a cell-by-cell check does', () => {
    const rng = new SeededRng(3)
    const width = 12
    const height = 9
    const mask = Uint8Array.from({ length: width * height }, () => (rng.chance(0.8) ? 1 : 0))
    const area = new Area(mask, width, height)
    for (let size = 1; size <= 4; size++) {
      for (let y = -1; y <= height; y++) {
        for (let x = -1; x <= width; x++) {
          for (const margin of [0, 1]) {
            let all = true
            for (let j = y - margin; j < y + size + margin; j++) {
              for (let i = x - margin; i < x + size + margin; i++) {
                if (i < 0 || j < 0 || i >= width || j >= height || !mask[j * width + i]) all = false
              }
            }
            expect(area.fits({ x, y, size }, margin)).toBe(all)
          }
        }
      }
    }
  })

  it('finds boxes that overlap or touch', () => {
    expect(boxesTouch({ x: 0, y: 0, size: 3 }, { x: 4, y: 0, size: 3 })).toBe(false)
    expect(boxesTouch({ x: 0, y: 0, size: 3 }, { x: 3, y: 0, size: 3 })).toBe(true)
    expect(boxesTouch({ x: 0, y: 0, size: 3 }, { x: 1, y: 1, size: 1 })).toBe(true)
  })
})

describe('eye placement', () => {
  const rng = () => new SeededRng(11)

  it('places a mirrored pair with a margin when there is room', () => {
    const area = rectangle(24, 14, 2, 2, 20, 10)
    const eyes = placeEyes([area], ROUND, 32, 32, rng())
    expect(eyes).toHaveLength(2)
    expect(eyes.map((eye) => eye.size)).toEqual([3, 3])
    expect(eyes[1].x).toBe(24 - eyes[0].x - 3)
    expect(eyes[1].y).toBe(eyes[0].y)
    for (const eye of eyes) expect(area.fits(eye, 1)).toBe(true)
  })

  it('makes the eyes smaller, then fewer, only when they do not fit', () => {
    // A pair of 3-pixel eyes needs 7 pixels of width. Here a pair of 2-pixel eyes fits without a margin.
    const narrow = placeEyes([rectangle(10, 7, 2, 2, 6, 3)], ROUND, 32, 32, rng())
    expect(narrow.map((eye) => eye.size)).toEqual([2, 2])
    // No pair fits in 2 × 2 pixels: one eye on the center axis.
    const tiny = placeEyes([rectangle(6, 6, 2, 2, 2, 2)], ROUND, 32, 32, rng())
    expect(tiny).toEqual([{ x: 2, y: 2, size: 2, side: 'center' }])
    expect(placeEyes([rectangle(6, 6, 0, 0, 0, 0)], ROUND, 32, 32, rng())).toEqual([])
    expect(placeEyes([rectangle(24, 14, 2, 2, 20, 10)], { ...ROUND, count: 0 }, 32, 32, rng())).toEqual([])
  })

  it('puts a mirrored pair on two body parts when the first area has no room', () => {
    // Two halves that are not connected: x 2..6 and x 13..17 in a frame of 20 pixels.
    const mask = new Uint8Array(20 * 10)
    for (let y = 2; y <= 7; y++) for (const x of [2, 3, 4, 5, 6, 13, 14, 15, 16, 17]) mask[y * 20 + x] = 1
    const left = new Uint8Array(mask.map((cell, i) => (i % 20 < 10 ? cell : 0)))
    const eyes = placeEyes([new Area(left, 20, 10), new Area(mask, 20, 10)], ROUND, 32, 32, rng())
    expect(eyes.map((eye) => eye.side)).toEqual(['left', 'right'])
    expect(eyes[0].x).toBeLessThanOrEqual(4)
    expect(eyes[1].x).toBe(20 - eyes[0].x - 3)
  })

  it('places an eye that is not mirrored when no mirrored arrangement fits', () => {
    const eyes = placeEyes([rectangle(12, 8, 1, 1, 4, 5)], { ...ROUND, count: 1 }, 32, 32, rng())
    expect(eyes).toHaveLength(1)
    expect(eyes[0].side).toBe('free')
  })

  it('scales the eye size with the square root of the frame size', () => {
    expect(eyeDiameter(3, 32, 32)).toBe(3)
    expect(eyeDiameter(3, 64, 64)).toBe(4)
    expect(eyeDiameter(4, 64, 48)).toBe(5)
    expect(eyeDiameter(1, 16, 16)).toBe(1)
    expect(eyeDiameter(6, 128, 128)).toBe(12)
  })

  it('keeps the eye settings in their ranges', () => {
    expect(sanitizeEyes({ count: 99, size: 0, style: 'laser' as never })).toEqual({ ...ROUND, count: 8, size: 1 })
    expect(sanitizeEyes({})).toEqual(ROUND)
  })
})

describe('placed eyes', () => {
  it('keeps the eyes from holes without eye settings or with the classic style', () => {
    for (const seed of seedList(10)) {
      expect(generateSprite(settingsFor(seed, { ...ROUND, style: 'classic' }))).toEqual(
        generateSprite(settingsFor(seed)),
      )
    }
  })

  it('places each eye on one body part (its parent), not on holes, and on the largest part when it has room', () => {
    const fills = (layer: SpriteLayer) => layer.cells.filter((cell) => cell.role === 'fill').length
    let onLargest = 0
    let total = 0
    for (const size of [32, 64]) {
      for (const seed of seedList(40)) {
        const sprite = generateSprite(settingsFor(seed, ROUND, size))
        const largest = Math.max(...sprite.layers.filter((layer) => layer.kind === 'body').map(fills))
        for (const eye of eyesOf(sprite)) {
          const parent = sprite.layers[eye.parent]
          expect(parent.kind).toBe('body')
          const body = new Set(parent.cells.filter((cell) => cell.role === 'fill').map((cell) => `${cell.x},${cell.y}`))
          const others = new Set(
            sprite.layers
              .filter((layer) => layer !== parent && layer.kind !== 'eye')
              .flatMap((layer) => layer.cells.map((cell) => `${cell.x},${cell.y}`)),
          )
          for (const cell of eye.cells.filter((c) => c.role !== 'outline')) {
            expect(body.has(`${cell.x},${cell.y}`)).toBe(true)
            expect(others.has(`${cell.x},${cell.y}`)).toBe(false)
          }
          total++
          if (fills(parent) === largest) onLargest++
        }
      }
    }
    expect(onLargest / total).toBeGreaterThan(0.9)
  })

  it('gives almost every monster the requested pair of eyes, mirrored', () => {
    const sprites = seedList(100).map((seed) => generateSprite(settingsFor(seed, ROUND)))
    expect(sprites.every((sprite) => eyesOf(sprite).length >= 1)).toBe(true)
    const pairs = sprites.filter((sprite) => eyesOf(sprite).length === 2)
    expect(pairs.length).toBeGreaterThanOrEqual(97)
    for (const sprite of pairs) {
      const [left, right] = eyesOf(sprite).map(boxOf)
      expect(right.y).toBe(left.y)
      expect(right.size).toBe(left.size)
      expect(right.x).toBe(sprite.width - left.x - left.size)
    }
  })

  it('puts the eye of an odd count on the center axis, unless the body does not cover the axis', () => {
    const sprites = seedList(40).map((seed) => generateSprite(settingsFor(seed, { ...ROUND, count: 1, size: 4 })))
    const centered = sprites.filter((sprite) => {
      const eye = boxOf(eyesOf(sprite)[0])
      return eye.x + eye.size / 2 === sprite.width / 2
    })
    expect(centered.length).toBeGreaterThanOrEqual(36)
  })

  it('turns all holes into markings when the eyes are placed', () => {
    for (const seed of seedList(30)) {
      const holes = generateSprite(settingsFor(seed, ROUND, 64)).layers.filter((layer) => layer.kind === 'hole')
      expect(holes.every((layer) => !layer.isEye)).toBe(true)
    }
  })

  it('does not change the shape, the colors or the body', () => {
    for (const seed of seedList(20)) {
      const classic = generateSprite(settingsFor(seed))
      const placed = generateSprite(settingsFor(seed, ROUND))
      expect(placed.shape).toEqual(classic.shape)
      expect([placed.palette, placed.accentPalette, placed.eyePalette]).toEqual([
        classic.palette,
        classic.accentPalette,
        classic.eyePalette,
      ])
      const bodies = (sprite: Sprite) => sprite.layers.filter((layer) => layer.kind === 'body')
      expect(bodies(placed)).toEqual(bodies(classic))
    }
  })

  it('moves each eye with its body layer', () => {
    for (const seed of seedList(20)) {
      const sprite = generateSprite(settingsFor(seed, { ...ROUND, count: 3 }))
      for (const phase of [0.4, 1.7, 3.9, 5.2]) {
        const offsets = frameOffsets(sprite, { phase, motion: 1 })
        sprite.layers.forEach((layer, index) => {
          if (layer.kind === 'eye') expect(offsets[index]).toBe(offsets[layer.parent])
        })
      }
    }
  })

  it('draws a 3-pixel eye as a square of sclera around a pupil, with an outline', () => {
    const sprite = generateSprite(settingsFor(seedList(1)[0], ROUND))
    const eye = eyesOf(sprite)[0]
    const roles = (role: string) => eye.cells.filter((cell) => cell.role === role).length
    expect([roles('fill'), roles('pupil'), roles('outline')]).toEqual([8, 1, 12])
  })

  it('gives the same eyes for the same settings', () => {
    const settings = settingsFor(seedList(3)[2], { ...ROUND, count: 5 })
    expect(generateSprite(settings)).toEqual(generateSprite(settings))
  })
})
