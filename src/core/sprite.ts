import { fillShape } from './fill.ts'
import { createGrid, setCell } from './grid.ts'
import { buildLayers, DEFAULT_MIN_PART_SIZE } from './layers.ts'
import { clamp } from './math.ts'
import { clampColorCount, generateColorScheme } from './palette.ts'
import { deriveSeed, SeededRng } from './rng.ts'
import { CLASSIC_SHAPE, ENVELOPES, generateShape, type ShapeSettings } from './shape.ts'
import { STREAM } from './streams.ts'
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

/** Shape settings in their valid ranges. Missing or invalid values use the original algorithm. */
export function sanitizeShape(shape: Partial<ShapeSettings> = {}): ShapeSettings {
  const number = (value: number | undefined, fallback: number, min: number, max: number, whole = false) => {
    if (value === undefined || Number.isNaN(value)) return fallback
    const clamped = clamp(value, min, max)
    return whole ? Math.round(clamped) : clamped
  }
  return {
    symmetry: number(shape.symmetry, CLASSIC_SHAPE.symmetry, 0, 100),
    density: number(shape.density, CLASSIC_SHAPE.density, 0, 1),
    envelope: shape.envelope && ENVELOPES.includes(shape.envelope) ? shape.envelope : CLASSIC_SHAPE.envelope,
    limbs: number(shape.limbs, CLASSIC_SHAPE.limbs, 0, 12, true),
    limbSteps: number(shape.limbSteps, CLASSIC_SHAPE.limbSteps, 0, 2000, true),
    straightness: number(shape.straightness, CLASSIC_SHAPE.straightness, 0, 0.99),
    smoothing: number(shape.smoothing, CLASSIC_SHAPE.smoothing, 0, 8, true),
  }
}

/** The largest offset of the bob animation, in pixels: about 1/16 of the frame height. */
export function maxBobFor(height: number): number {
  return Math.max(1, Math.round(height / 16))
}

/** The size of the body grid in a frame: room for the outline on each side and for the bob above and below. */
export function bodySize(frameWidth: number, frameHeight: number): { width: number; height: number } {
  const width = clampFrameSize(frameWidth)
  const height = clampFrameSize(frameHeight)
  return { width: width - 2, height: height - 2 - maxBobFor(height) * 2 }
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

  const { width: bodyWidth, height: bodyHeight } = bodySize(width, height)
  const body = generateShape(
    bodyWidth,
    bodyHeight,
    sanitizeShape(settings.shape),
    new SeededRng(settings.seed),
    new SeededRng(deriveSeed(settings.seed, STREAM.asymmetry)),
  )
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
    seed: deriveSeed(settings.palette.seed ?? 0, STREAM.eyePalette),
  })

  const { bodies, holes } = fillShape(shape, palette, colorCount, settings.outline, new SeededRng(settings.seed))
  const minPartSize = clamp(settings.minPartSize ?? DEFAULT_MIN_PART_SIZE, 0, 1)
  return { width, height, maxBob, shape, layers: buildLayers(bodies, holes, minPartSize), palette, eyePalette }
}
