import type { Raster } from './rasterize.ts'

/** Browsers limit the canvas size. A sprite sheet wraps to more rows before it is this wide. */
export const MAX_SHEET_WIDTH = 8192

/** Scale a raster up by a whole factor, with nearest-neighbor pixels (no smoothing). */
export function scaleRaster(raster: Raster, scale: number): Raster {
  const factor = Math.max(1, Math.floor(scale))
  if (factor === 1) {
    return raster
  }
  const width = raster.width * factor
  const height = raster.height * factor
  const data = new Uint8ClampedArray(width * height * 4)
  const source = new Uint32Array(raster.data.buffer)
  const target = new Uint32Array(data.buffer)
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / factor) * raster.width
    for (let x = 0; x < width; x++) {
      target[y * width + x] = source[row + Math.floor(x / factor)]
    }
  }
  return { width, height, data }
}

/** Columns and rows of a sprite sheet: one row when it fits, more rows when it is too wide. */
export function sheetLayout(frameCount: number, frameWidth: number): { columns: number; rows: number } {
  const columns = Math.max(1, Math.min(frameCount, Math.floor(MAX_SHEET_WIDTH / frameWidth)))
  return { columns, rows: Math.ceil(frameCount / columns) }
}

/**
 * Put the frames into one sprite sheet in playback order: from left to right, then from top to
 * bottom. All frames must have the same size.
 */
export function composeSheet(frames: Raster[]): Raster {
  const { width: frameWidth, height: frameHeight } = frames[0]
  const { columns, rows } = sheetLayout(frames.length, frameWidth)
  const width = columns * frameWidth
  const height = rows * frameHeight
  const data = new Uint8ClampedArray(width * height * 4)
  frames.forEach((frame, index) => {
    const left = (index % columns) * frameWidth
    const top = Math.floor(index / columns) * frameHeight
    for (let y = 0; y < frameHeight; y++) {
      const from = y * frameWidth * 4
      data.set(frame.data.subarray(from, from + frameWidth * 4), ((top + y) * width + left) * 4)
    }
  })
  return { width, height, data }
}

/** The order of the animation frames for playback or export, from the start frame. */
export function playbackOrder(frameCount: number, startFrame: number, direction: 'forward' | 'reverse'): number[] {
  const step = direction === 'reverse' ? -1 : 1
  return Array.from(
    { length: frameCount },
    (_, i) => (((startFrame + step * i) % frameCount) + frameCount) % frameCount,
  )
}
