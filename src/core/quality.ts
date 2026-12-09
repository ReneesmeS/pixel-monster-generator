import { DEFAULT_MIN_PART_SIZE } from './layers.ts'
import { deriveSeed } from './rng.ts'
import { bodySize, generateFrameShape, minPartSizeOf, spriteFromShape } from './sprite.ts'
import { STREAM } from './streams.ts'
import type { Grid, Sprite, SpriteSettings } from './types.ts'

/** Limits for a result that looks like a monster. Each value is a part of the body grid. */
const LIMITS = { minFill: 0.15, maxFill: 0.72, minLargestPart: 0.08, minSpanX: 0.5, minSpanY: 0.45 }

export interface Quality {
  /** Body cells, as a part of the body grid. */
  fill: number
  /** Cells of the largest body part, as a part of the body grid. */
  largestPart: number
  /** Width and height of the area with body cells, as a part of the body grid. */
  spanX: number
  spanY: number
  /** 0 when the result is in all limits. Larger values are further from the limits. */
  penalty: number
}

/**
 * Measure a body shape (a grid with the size of the frame, see `generateFrameShape`). The parts are
 * groups of connected cells (4 neighbors), as in the fill step. Parts smaller than `minPartSize` of
 * the largest part do not count, because the layers step drops them.
 */
export function measureQuality(shape: Grid, minPartSize = DEFAULT_MIN_PART_SIZE): Quality {
  const { width, height, data } = shape
  const parts: Array<{ size: number; minX: number; maxX: number; minY: number; maxY: number }> = []
  const seen = new Uint8Array(data.length)
  const stack: number[] = []
  const visit = (index: number) => {
    if (data[index] && !seen[index]) {
      seen[index] = 1
      stack.push(index)
    }
  }
  for (let start = 0; start < data.length; start++) {
    if (!data[start] || seen[start]) continue
    const part = { size: 0, minX: width, maxX: -1, minY: height, maxY: -1 }
    visit(start)
    for (let index = stack.pop(); index !== undefined; index = stack.pop()) {
      const x = index % width
      const y = (index - x) / width
      part.size++
      part.minX = Math.min(part.minX, x)
      part.maxX = Math.max(part.maxX, x)
      part.minY = Math.min(part.minY, y)
      part.maxY = Math.max(part.maxY, y)
      if (x + 1 < width) visit(index + 1)
      if (x > 0) visit(index - 1)
      if (y + 1 < height) visit(index + width)
      if (y > 0) visit(index - width)
    }
    parts.push(part)
  }

  const largest = parts.reduce((max, part) => Math.max(max, part.size), 0)
  const kept = parts.filter((part) => part.size >= largest * minPartSize)
  const body = bodySize(width, height)
  const area = body.width * body.height
  const fill = kept.reduce((sum, part) => sum + part.size, 0)
  const minX = Math.min(...kept.map((part) => part.minX))
  const maxX = Math.max(...kept.map((part) => part.maxX))
  const minY = Math.min(...kept.map((part) => part.minY))
  const maxY = Math.max(...kept.map((part) => part.maxY))
  const spanX = fill > 0 ? (maxX - minX + 1) / body.width : 0
  const spanY = fill > 0 ? (maxY - minY + 1) / body.height : 0
  const quality = { fill: fill / area, largestPart: largest / area, spanX, spanY }
  const penalty =
    Math.max(0, LIMITS.minFill - quality.fill) +
    Math.max(0, quality.fill - LIMITS.maxFill) +
    Math.max(0, LIMITS.minLargestPart - quality.largestPart) +
    Math.max(0, LIMITS.minSpanX - spanX) +
    Math.max(0, LIMITS.minSpanY - spanY)
  return { ...quality, penalty }
}

/**
 * Generate a sprite, and when it does not look like a monster (too empty, too full, too small),
 * try again with a shape seed from the same seed. The palette does not change. The result is
 * the first good attempt, or the best of all attempts. Only the shape is made for each attempt;
 * the other steps run once, for the result.
 */
export function generateMonster(
  settings: SpriteSettings,
  maxAttempts = 12,
): { sprite: Sprite; attempt: number; quality: Quality } {
  const minPartSize = minPartSizeOf(settings)
  let best = { attempt: 0, seed: settings.seed, shape: generateFrameShape(settings) }
  let bestQuality = measureQuality(best.shape, minPartSize)
  for (let attempt = 1; attempt < maxAttempts && bestQuality.penalty > 0; attempt++) {
    const seed = deriveSeed(settings.seed, STREAM.retry + attempt)
    const shape = generateFrameShape({ ...settings, seed })
    const quality = measureQuality(shape, minPartSize)
    if (quality.penalty < bestQuality.penalty) {
      best = { attempt, seed, shape }
      bestQuality = quality
    }
  }
  const sprite = spriteFromShape(best.shape, { ...settings, seed: best.seed })
  return { sprite, attempt: best.attempt, quality: bestQuality }
}
