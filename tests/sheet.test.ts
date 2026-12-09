import { describe, expect, it } from 'vitest'
import type { Raster } from '../src/render/rasterize.ts'
import { composeSheet, MAX_SHEET_WIDTH, playbackOrder, scaleRaster, sheetLayout } from '../src/render/sheet.ts'

/** A raster of one solid color, where the red channel is the frame number. */
function solid(width: number, height: number, frame: number): Raster {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) {
    data.set([frame, 0, 0, 255], i)
  }
  return { width, height, data }
}

const redAt = (raster: Raster, x: number, y: number) => raster.data[(y * raster.width + x) * 4]

describe('playbackOrder', () => {
  it('starts at the start frame and goes forward or in reverse', () => {
    expect(playbackOrder(4, 0, 'forward')).toEqual([0, 1, 2, 3])
    expect(playbackOrder(4, 2, 'forward')).toEqual([2, 3, 0, 1])
    expect(playbackOrder(4, 1, 'reverse')).toEqual([1, 0, 3, 2])
  })
})

describe('composeSheet', () => {
  it('puts the frames from left to right in playback order (E2)', () => {
    const frames = playbackOrder(5, 3, 'forward').map((frame) => solid(4, 2, frame))
    const sheet = composeSheet(frames)
    expect([sheet.width, sheet.height]).toEqual([20, 2])
    expect([0, 1, 2, 3, 4].map((tile) => redAt(sheet, tile * 4, 1))).toEqual([3, 4, 0, 1, 2])
  })

  it('wraps to more rows when the sheet is too wide for a canvas (E3)', () => {
    const frameWidth = 1024
    const { columns, rows } = sheetLayout(20, frameWidth)
    expect(columns * frameWidth).toBeLessThanOrEqual(MAX_SHEET_WIDTH)
    expect(columns * rows).toBeGreaterThanOrEqual(20)

    const sheet = composeSheet(Array.from({ length: 10 }, (_, frame) => solid(frameWidth, 1, frame)))
    expect(sheet.width).toBe(MAX_SHEET_WIDTH)
    expect(sheet.height).toBe(2)
    expect(redAt(sheet, 0, 1)).toBe(8)
  })
})

describe('scaleRaster', () => {
  it('scales up with whole pixels and no smoothing', () => {
    const raster: Raster = { width: 2, height: 1, data: new Uint8ClampedArray([10, 0, 0, 255, 20, 0, 0, 255]) }
    const scaled = scaleRaster(raster, 3)
    expect([scaled.width, scaled.height]).toEqual([6, 3])
    expect([0, 1, 2, 3, 4, 5].map((x) => redAt(scaled, x, 2))).toEqual([10, 10, 10, 20, 20, 20])
    expect(scaleRaster(raster, 1)).toBe(raster)
  })
})
