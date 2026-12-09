import { describe, expect, it } from 'vitest'
import { createGrid } from '../src/core/grid.ts'
import type { Color, Sprite, SpriteLayer } from '../src/core/types.ts'
import { frameOffsets, rasterizeSprite } from '../src/render/rasterize.ts'

const RED: Color = { r: 1, g: 0, b: 0, a: 1 }
const BLUE: Color = { r: 0, g: 0, b: 1, a: 1 }

function layer(cells: Array<[number, number]>, shade = 0, extra: Partial<SpriteLayer> = {}): SpriteLayer {
  return {
    kind: 'body',
    isEye: false,
    parent: -1,
    startTime: 0,
    cells: cells.map(([x, y]) => ({ x, y, role: 'fill' as const, shade })),
    ...extra,
  }
}

function sprite(
  width: number,
  height: number,
  layers: SpriteLayer[],
  palette = [RED, BLUE],
  eyePalette = palette,
): Sprite {
  return { width, height, shape: createGrid(width, height), layers, palette, eyePalette }
}

function pixel(data: Uint8ClampedArray, width: number, x: number, y: number): number[] {
  const i = (y * width + x) * 4
  return Array.from(data.slice(i, i + 4))
}

describe('rasterizeSprite', () => {
  it('paints later layers over earlier layers', () => {
    const raster = rasterizeSprite(sprite(4, 4, [layer([[1, 1]], 0), layer([[1, 1]], 1)]), { animate: false })
    expect(pixel(raster.data, 4, 1, 1)).toEqual([0, 0, 255, 255])
  })

  it('keeps the background transparent and skips cells outside the frame', () => {
    const raster = rasterizeSprite(
      sprite(4, 4, [
        layer([
          [-1, 0],
          [4, 2],
          [2, 2],
        ]),
      ]),
      {
        animate: false,
        clampLayers: false,
      },
    )
    expect(pixel(raster.data, 4, 0, 0)).toEqual([0, 0, 0, 0])
    expect(pixel(raster.data, 4, 2, 2)).toEqual([255, 0, 0, 255])
    expect(raster.data.filter((_, i) => i % 4 === 3 && raster.data[i] > 0).length).toBe(1)
  })

  it('draws outline cells in black and hole cells with the eye palette', () => {
    const outline: SpriteLayer = { ...layer([]), cells: [{ x: 0, y: 0, role: 'outline', shade: 1 }] }
    const hole = layer([[1, 0]], 0, { kind: 'hole', parent: 0 })
    const raster = rasterizeSprite(sprite(2, 1, [outline, hole], [RED], [BLUE]), { animate: false })
    expect(pixel(raster.data, 2, 0, 0)).toEqual([0, 0, 0, 255])
    expect(pixel(raster.data, 2, 1, 0)).toEqual([0, 0, 255, 255])
  })

  it('draws pupil cells dark and the rest of an eye in the eye palette', () => {
    const color = { r: 0.8, g: 0.4, b: 0.2, a: 1 }
    const eye: SpriteLayer = {
      ...layer([[1, 0]], 0, { kind: 'hole', isEye: true }),
      cells: [
        { x: 0, y: 0, role: 'pupil', shade: 0 },
        { x: 1, y: 0, role: 'fill', shade: 0 },
      ],
    }
    const raster = rasterizeSprite(sprite(2, 1, [eye], [RED], [color]), { animate: false })
    expect(pixel(raster.data, 2, 0, 0)).toEqual([
      Math.round(0.8 * 0.15 * 255),
      Math.round(0.4 * 0.15 * 255),
      Math.round(0.2 * 0.15 * 255),
      255,
    ])
    expect(pixel(raster.data, 2, 1, 0)).toEqual([204, 102, 51, 255])
  })

  it('adds a margin around the grid', () => {
    const raster = rasterizeSprite(sprite(3, 2, [layer([[0, 0]])]), { animate: false, margin: 1 })
    expect([raster.width, raster.height]).toEqual([5, 4])
    expect(pixel(raster.data, 5, 1, 1)).toEqual([255, 0, 0, 255])
  })
})

describe('frameOffsets', () => {
  it('uses the phase and the start time of each layer', () => {
    // amplitude = ((startTime % 5) + 2) * 5 = 10 for startTime 0
    const offsets = frameOffsets([layer([[0, 8]])], 16, { phase: Math.PI / 2, amplitudeMultiplier: 0.2 })
    expect(offsets).toEqual([2])
  })

  it('by default, clamps each layer so that it stays inside the frame', () => {
    const outlineAbove = layer([
      [0, -1],
      [0, 5],
    ])
    expect(frameOffsets([outlineAbove], 8, { animate: false })).toEqual([1])
    expect(frameOffsets([outlineAbove], 8, { animate: false, clampLayers: false })).toEqual([0])
  })
})
