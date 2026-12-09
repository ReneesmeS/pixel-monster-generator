import { fillShape } from './fill.ts'
import { createGrid, setCell } from './grid.ts'
import { buildLayers } from './layers.ts'
import { clampColorCount, generateColorScheme } from './palette.ts'
import { deriveSeed, SeededRng } from './rng.ts'
import { generateShape } from './shape.ts'
import type { Sprite, SpriteSettings } from './types.ts'

/** Frame sizes (width and height, in pixels) that the generator accepts. */
export const MIN_FRAME_SIZE = 16
export const MAX_FRAME_SIZE = 128
export const DEFAULT_FRAME_SIZE = 32

/** A valid frame size for any input. */
export function clampFrameSize(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_FRAME_SIZE
  }
  return Math.min(MAX_FRAME_SIZE, Math.max(MIN_FRAME_SIZE, Math.floor(value)))
}

/** The largest offset of the bob animation, in pixels: about 1/16 of the frame height. */
export function maxBobFor(height: number): number {
  return Math.max(1, Math.round(height / 16))
}

/**
 * Generate one sprite for a frame of `width` × `height` pixels. The same settings always give
 * the same sprite. The body leaves room for the outline (1 pixel on each side) and for the
 * bob animation (`maxBob` pixels above and below), so every animation frame fits.
 */
export function generateSprite(settings: SpriteSettings): Sprite {
  const width = clampFrameSize(settings.width)
  const height = clampFrameSize(settings.height)
  const maxBob = maxBobFor(height)
  const colorCount = clampColorCount(settings.colorCount)

  const bodyWidth = width - 2
  const bodyHeight = height - 2 - maxBob * 2
  const body = generateShape(bodyWidth, bodyHeight, settings.symmetry, new SeededRng(settings.seed))
  const shape = createGrid(width, height)
  for (let y = 0; y < bodyHeight; y++) {
    for (let x = 0; x < bodyWidth; x++) {
      setCell(shape, x + 1, y + 1 + maxBob, body.data[y * bodyWidth + x])
    }
  }

  // The eyes get their own palette from a separate random stream, as in the original algorithm.
  // A custom palette does not use the seed, so with a custom palette the eyes use the same colors.
  const palette = generateColorScheme(colorCount, settings.palette)
  const eyePalette = generateColorScheme(colorCount, {
    ...settings.palette,
    seed: deriveSeed(settings.palette.seed ?? 0, 1),
  })

  const { bodies, holes } = fillShape(shape, palette, colorCount, settings.outline, new SeededRng(settings.seed))
  return { width, height, maxBob, shape, layers: buildLayers(bodies, holes), palette, eyePalette }
}
