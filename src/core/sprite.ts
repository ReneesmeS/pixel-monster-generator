import { fillShape } from './fill.ts'
import { buildLayers } from './layers.ts'
import { clampColorCount, generateColorScheme } from './palette.ts'
import { deriveSeed, SeededRng } from './rng.ts'
import { generateShape } from './shape.ts'
import type { Sprite, SpriteSettings } from './types.ts'

/** The smallest grid that the generator accepts. */
export const MIN_SPRITE_SIZE = 8

function gridSize(value: number): number {
  return Number.isFinite(value) ? Math.max(MIN_SPRITE_SIZE, Math.floor(value)) : MIN_SPRITE_SIZE
}

/** Generate one sprite. The same settings always give the same sprite. */
export function generateSprite(settings: SpriteSettings): Sprite {
  const width = gridSize(settings.width)
  const height = gridSize(settings.height)
  const colorCount = clampColorCount(settings.colorCount)

  const shape = generateShape(width, height, settings.symmetry, new SeededRng(settings.seed))

  // The eyes get their own palette from a separate random stream, as in the original algorithm.
  // A custom palette does not use the seed, so with a custom palette the eyes use the same colors.
  const palette = generateColorScheme(colorCount, settings.palette)
  const eyePalette = generateColorScheme(colorCount, {
    ...settings.palette,
    seed: deriveSeed(settings.palette.seed ?? 0, 1),
  })

  const { bodies, holes } = fillShape(shape, palette, colorCount, settings.outline, new SeededRng(settings.seed))
  return { width, height, shape, layers: buildLayers(bodies, holes), palette, eyePalette }
}
