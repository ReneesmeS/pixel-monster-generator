import { describe, expect, it } from 'vitest'
import type { Color, RenderLayer } from '../src/core/types.ts'
import { frameOffsets, rasterizeFrame } from '../src/rasterize.ts'
import { rasterHash } from '../tools/metrics.ts'
import { appSprite } from '../tools/presets.ts'

// Pixel hashes of the 16 frames in a sprite sheet that the browser app exported
// (seed 3569081241, default settings, Move Amount 0.2). Frame order: 0 to 15.
const BROWSER_FRAMES = [
  '1b4be575',
  '1ac18551',
  '1ac18551',
  '1b4be575',
  '27f4065d',
  'a498b65d',
  '36ceb211',
  'ad0dd97d',
  '42303825',
  '6551e149',
  '6551e149',
  '42303825',
  'ad0dd97d',
  '36ceb211',
  'a498b65d',
  '27f4065d',
]

const RED: Color = { r: 1, g: 0, b: 0, a: 1 }
const BLUE: Color = { r: 0, g: 0, b: 1, a: 1 }

function layer(cells: Array<[number, number]>, color: Color, extra: Partial<RenderLayer> = {}): RenderLayer {
  return {
    cells: cells.map(([x, y]) => ({ position: { x, y }, color })),
    isEye: false,
    startTime: 0,
    ...extra,
  }
}

function pixel(data: Uint8ClampedArray, width: number, x: number, y: number): number[] {
  const i = (y * width + x) * 4
  return Array.from(data.slice(i, i + 4))
}

describe('rasterizeFrame', () => {
  it('makes the same pixels as the browser app for all 16 frames', () => {
    const sprite = appSprite(3569081241)
    const hashes = BROWSER_FRAMES.map((_, frame) =>
      rasterHash(
        rasterizeFrame(sprite.layers, 32, 32, { phase: (frame / 16) * Math.PI * 2, amplitudeMultiplier: 0.2 }),
      ),
    )
    expect(hashes).toEqual(BROWSER_FRAMES)
  })

  it('paints later layers over earlier layers', () => {
    const raster = rasterizeFrame([layer([[1, 1]], RED), layer([[1, 1]], BLUE)], 4, 4, { animate: false })
    expect(pixel(raster.data, 4, 1, 1)).toEqual([0, 0, 255, 255])
  })

  it('keeps the background transparent and skips cells outside the frame', () => {
    const raster = rasterizeFrame(
      [
        layer(
          [
            [-1, 0],
            [4, 2],
            [2, 2],
          ],
          RED,
        ),
      ],
      4,
      4,
      { animate: false, clampLayers: false },
    )
    expect(pixel(raster.data, 4, 0, 0)).toEqual([0, 0, 0, 0])
    expect(pixel(raster.data, 4, 2, 2)).toEqual([255, 0, 0, 255])
    expect(raster.data.filter((_, i) => i % 4 === 3 && raster.data[i] > 0).length).toBe(1)
  })

  it('darkens eye layers with the same factor as the canvas renderer', () => {
    const color = { r: 0.8, g: 0.4, b: 0.2, a: 1 }
    const raster = rasterizeFrame([layer([[0, 0]], color, { isEye: true })], 2, 2, { animate: false })
    const shade = 1 - 0.85
    expect(pixel(raster.data, 2, 0, 0)).toEqual([
      Math.round(0.8 * 255 * shade),
      Math.round(0.4 * 255 * shade),
      Math.round(0.2 * 255 * shade),
      255,
    ])
  })

  it('adds a margin around the grid', () => {
    const raster = rasterizeFrame([layer([[0, 0]], RED)], 3, 2, { animate: false, margin: 1 })
    expect([raster.width, raster.height]).toEqual([5, 4])
    expect(pixel(raster.data, 5, 1, 1)).toEqual([255, 0, 0, 255])
  })
})

describe('frameOffsets', () => {
  it('uses the phase and the start time of each layer', () => {
    // amplitude = ((startTime % 5) + 2) * 5 = 10 for startTime 0
    const offsets = frameOffsets([layer([[0, 8]], RED)], 16, { phase: Math.PI / 2, amplitudeMultiplier: 0.2 })
    expect(offsets).toEqual([2])
  })

  it('by default, clamps each layer so that it stays inside the frame', () => {
    const outlineAbove = layer(
      [
        [0, -1],
        [0, 5],
      ],
      RED,
    )
    expect(frameOffsets([outlineAbove], 8, { animate: false })).toEqual([1])
    expect(frameOffsets([outlineAbove], 8, { animate: false, clampLayers: false })).toEqual([0])
  })
})
