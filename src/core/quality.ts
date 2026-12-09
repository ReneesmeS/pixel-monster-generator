import { deriveSeed } from './rng.ts'
import { bodySize, generateSprite } from './sprite.ts'
import { STREAM } from './streams.ts'
import type { Sprite, SpriteSettings } from './types.ts'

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

export function measureQuality(sprite: Sprite): Quality {
  const body = bodySize(sprite.width, sprite.height)
  const area = body.width * body.height
  let fill = 0
  let largest = 0
  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const layer of sprite.layers) {
    if (layer.kind !== 'body') continue
    let count = 0
    for (const cell of layer.cells) {
      if (cell.role !== 'fill') continue
      count++
      minX = Math.min(minX, cell.x)
      maxX = Math.max(maxX, cell.x)
      minY = Math.min(minY, cell.y)
      maxY = Math.max(maxY, cell.y)
    }
    fill += count
    largest = Math.max(largest, count)
  }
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
 * the first good attempt, or the best of all attempts.
 */
export function generateMonster(settings: SpriteSettings, maxAttempts = 12): { sprite: Sprite; attempt: number } {
  let best = { sprite: generateSprite(settings), attempt: 0 }
  let bestPenalty = measureQuality(best.sprite).penalty
  for (let attempt = 1; attempt < maxAttempts && bestPenalty > 0; attempt++) {
    const sprite = generateSprite({ ...settings, seed: deriveSeed(settings.seed, STREAM.retry + attempt) })
    const penalty = measureQuality(sprite).penalty
    if (penalty < bestPenalty) {
      best = { sprite, attempt }
      bestPenalty = penalty
    }
  }
  return best
}
