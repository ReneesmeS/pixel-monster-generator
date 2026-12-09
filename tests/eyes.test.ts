import { describe, expect, it } from 'vitest'
import {
  EYE_STYLES,
  type EyeSettings,
  eyeDiameter,
  eyePixels,
  isBlinking,
  placeEyes,
  sanitizeEyes,
} from '../src/core/eyes.ts'
import { DEFAULT_LOCKS, genesToSettings, resolveGenes } from '../src/core/genome.ts'
import { Area, boxesTouch } from '../src/core/placement.ts'
import { SeededRng } from '../src/core/rng.ts'
import { generateSprite } from '../src/core/sprite.ts'
import type { Sprite, SpriteLayer, SpriteSettings } from '../src/core/types.ts'
import { cellColor, frameOffsets, rasterizeSprite } from '../src/render/rasterize.ts'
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
    // The area is left of the axis (x 1..4 of 12), so neither an eye on the axis nor a pair fits.
    const eyes = placeEyes([rectangle(12, 8, 1, 1, 4, 5)], { ...ROUND, count: 1 }, 32, 32, rng())
    expect(eyes).toHaveLength(1)
    expect(eyes[0].side).toBe('left')
    expect(eyes[0].x + eyes[0].size).toBeLessThanOrEqual(5)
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

describe('eye styles', () => {
  const roles = (pixels: ReturnType<typeof eyePixels>, role: string) => pixels.filter((pixel) => pixel.role === role)

  it('draws every style inside its box, at every size', () => {
    for (const style of EYE_STYLES) {
      for (let size = 1; size <= 6; size++) {
        for (const side of ['left', 'right', 'center'] as const) {
          const pixels = eyePixels(style, size, 8, side)
          expect(pixels.length).toBeGreaterThan(0)
          for (const { dx, dy } of pixels) {
            expect(dx >= 0 && dy >= 0 && dx < size && dy < size).toBe(true)
          }
          // Each cell once.
          expect(new Set(pixels.map(({ dx, dy }) => `${dx},${dy}`)).size).toBe(pixels.length)
        }
      }
    }
  })

  it('keeps the look of each style at 4 pixels', () => {
    const at = (style: (typeof EYE_STYLES)[number], side: 'left' | 'right' | 'center' = 'left') =>
      eyePixels(style, 4, 8, side)
    // Round: a pupil and a light highlight. Dot: no sclera, only the pupil and its highlight.
    expect(roles(at('round'), 'pupil').length).toBeGreaterThan(0)
    expect(roles(at('dot'), 'fill')).toHaveLength(1)
    // Slit: the pupil is one column. Glow: no pupil.
    expect(new Set(roles(at('slit'), 'pupil').map((pixel) => pixel.dx)).size).toBe(1)
    expect(roles(at('glow'), 'pupil')).toHaveLength(0)
    // Sleepy: a lid on the top row. Angry: a lid on the inner side, mirrored for the right eye.
    expect(roles(at('sleepy'), 'lid').every((pixel) => pixel.dy === 0)).toBe(true)
    expect(roles(at('sleepy'), 'lid').length).toBeGreaterThan(0)
    const left = roles(at('angry', 'left'), 'lid').map(({ dx, dy }) => `${dx},${dy}`)
    const right = roles(at('angry', 'right'), 'lid').map(({ dx, dy }) => `${3 - dx},${dy}`)
    expect(left.length).toBeGreaterThan(0)
    expect(new Set(right)).toEqual(new Set(left))
    const lid = roles(at('angry', 'left'), 'lid')
    expect(lid.filter((pixel) => pixel.dx >= 2).length).toBeGreaterThan(lid.filter((pixel) => pixel.dx < 2).length)
  })

  it('gives a lid the body color under it', () => {
    for (const seed of seedList(10)) {
      const sprite = generateSprite(settingsFor(seed, { ...ROUND, style: 'sleepy', size: 4 }))
      const body = sprite.layers[eyesOf(sprite)[0].parent]
      const shadeAt = new Map(
        body.cells.filter((cell) => cell.role === 'fill').map((cell) => [`${cell.x},${cell.y}`, cell.shade]),
      )
      for (const eye of eyesOf(sprite)) {
        for (const cell of eye.cells.filter((c) => c.role === 'lid')) {
          expect(cell.shade).toBe(shadeAt.get(`${cell.x},${cell.y}`))
          expect(cellColor(sprite, eye, cell)).toEqual(sprite.palette[cell.shade])
        }
      }
    }
  })

  it('draws bead eyes without an outline', () => {
    const sprite = generateSprite(settingsFor(seedList(1)[0], { ...ROUND, style: 'dot' }))
    expect(eyesOf(sprite).every((eye) => eye.cells.every((cell) => cell.role !== 'outline'))).toBe(true)
  })
})

describe('eye arrangements', () => {
  it('puts a row of eyes on one line, centered, with gaps', () => {
    let rows = 0
    for (const seed of seedList(40)) {
      const sprite = generateSprite(settingsFor(seed, { ...ROUND, count: 3, size: 2, layout: 'row' }))
      const boxes = eyesOf(sprite)
        .map(boxOf)
        .sort((a, b) => a.x - b.x)
      if (boxes.length !== 3 || new Set(boxes.map((box) => box.y)).size !== 1) continue
      rows++
      expect(boxes[0].x + boxes[2].x + boxes[2].size).toBe(sprite.width)
      for (let i = 1; i < boxes.length; i++)
        expect(boxes[i].x - (boxes[i - 1].x + boxes[i - 1].size)).toBeGreaterThanOrEqual(1)
    }
    // A row needs a wide part of the body. The other monsters get fewer eyes in the row.
    expect(rows).toBeGreaterThanOrEqual(30)
  })

  it('scatters eyes that do not touch, and not always mirrored', () => {
    let notMirrored = 0
    for (const seed of seedList(30)) {
      const sprite = generateSprite(settingsFor(seed, { ...ROUND, count: 4, size: 2, layout: 'scattered' }))
      const boxes = eyesOf(sprite).map(boxOf)
      expect(boxes.length).toBeGreaterThanOrEqual(3)
      for (let a = 0; a < boxes.length; a++) {
        for (let b = a + 1; b < boxes.length; b++) {
          const apart = boxes[a].x + boxes[a].size < boxes[b].x || boxes[b].x + boxes[b].size < boxes[a].x
          const vertical = boxes[a].y + boxes[a].size < boxes[b].y || boxes[b].y + boxes[b].size < boxes[a].y
          expect(apart || vertical).toBe(true)
        }
      }
      const mirrored = boxes.every((box) =>
        boxes.some((other) => other.y === box.y && other.x === sprite.width - box.x - box.size),
      )
      if (!mirrored) notMirrored++
    }
    expect(notMirrored).toBeGreaterThan(20)
  })
})

describe('blink', () => {
  const phaseOf = (frame: number, frames: number) => (frame / frames) * Math.PI * 2

  it('closes the eyes in about 1/8 of the frames, and in at least one frame', () => {
    for (const frames of [4, 8, 16, 64]) {
      for (const seed of seedList(10)) {
        const eye = eyesOf(generateSprite(settingsFor(seed, { ...ROUND, blink: true })))[0]
        const closed = Array.from({ length: frames }, (_, f) => isBlinking(eye.blink, phaseOf(f, frames), frames))
        expect(closed.filter(Boolean)).toHaveLength(Math.max(1, Math.round(frames / 8)))
      }
    }
  })

  it('draws closed eyes in the blink frames, and open eyes at rest', () => {
    for (const seed of seedList(10)) {
      const sprite = generateSprite(settingsFor(seed, { ...ROUND, size: 4, blink: true }))
      const eyes = eyesOf(sprite)
      const blinkFrame =
        Array.from({ length: 16 }, (_, f) => f).find((f) => isBlinking(eyes[0].blink, phaseOf(f, 16), 16)) ?? -1
      const closed = rasterizeSprite(sprite, { phase: phaseOf(blinkFrame, 16), motion: 0, frames: 16 })
      const rest = rasterizeSprite(sprite)
      const pixel = (data: Uint8ClampedArray, x: number, y: number) =>
        Array.from(data.slice(4 * (y * sprite.width + x), 4 * (y * sprite.width + x) + 3))
      const rgb = (color: { r: number; g: number; b: number }) =>
        [color.r, color.g, color.b].map((v) => Math.round(v * 255))
      for (const eye of eyes) {
        // All eyes close together. A closed eye has no pupil: body colors and a dark line.
        expect(isBlinking(eye.blink, phaseOf(blinkFrame, 16), 16)).toBe(true)
        expect(eye.closedCells?.some((cell) => cell.role === 'pupil')).toBe(false)
        for (const cell of eye.closedCells ?? []) {
          expect(pixel(closed.data, cell.x, cell.y)).toEqual(rgb(cellColor(sprite, eye, cell)))
        }
        for (const cell of eye.cells.filter((c) => c.role === 'pupil')) {
          expect(pixel(rest.data, cell.x, cell.y)).toEqual(rgb(cellColor(sprite, eye, cell)))
        }
      }
    }
  })

  it('does not move the eyes when blinking is on, and has no blink when it is off', () => {
    for (const seed of seedList(10)) {
      const open = eyesOf(generateSprite(settingsFor(seed, ROUND)))
      const blinking = eyesOf(generateSprite(settingsFor(seed, { ...ROUND, blink: true })))
      expect(blinking.map((eye) => eye.cells)).toEqual(open.map((eye) => eye.cells))
      expect(open.every((eye) => eye.closedCells === undefined && eye.blink === undefined)).toBe(true)
    }
  })
})
