import { generateSprite } from '../src/core/spriteGenerator.ts'
import type { PaletteSettings, SpriteResult, SpriteSettings } from '../src/core/types.ts'

/** The default palette of the app, in the order that the app uses (lightest first). */
export const BERRY_NEBULA = ['#6ceded', '#6cb9c9', '#6d85a5', '#6e5181', '#6f1d5c', '#4f1446', '#2e0a30', '#0d001a']

/** A built-in palette of the app with 6 colors, darkest first. */
export const APOLLO_BLUE = ['#172038', '#253a5e', '#3c5e8b', '#4f8fba', '#73bed3', '#a4dddb']

export const MODES = ['random', 'warm', 'cool', 'pastel', 'monochrome'] as const

/** The palette settings that the app sends when the controls have their default values. */
export function appPalette(overrides: PaletteSettings = {}): PaletteSettings {
  return {
    mode: 'random',
    hue_shift: 0,
    saturation: 1,
    brightness: 0,
    contrast: 0,
    jitter: 0,
    seed: 1,
    custom_palette: BERRY_NEBULA,
    ...overrides,
  }
}

/** A sprite with the default settings of the app: 32 × 32, 8 colors, outline, symmetry 100. */
export function appSprite(
  seed: number,
  overrides: Partial<SpriteSettings> = {},
  palette: PaletteSettings = {},
): SpriteResult {
  return generateSprite({
    seed,
    size: { x: 32, y: 32 },
    nColors: 8,
    outline: true,
    symmetry: 100,
    ...overrides,
    palette: appPalette(palette),
  })
}

/** A fixed seed that is spread over the full 32-bit range, like the seeds that the app makes. */
export function seedAt(index: number): number {
  return Math.imul(index + 1, 0x9e3779b1) >>> 0
}

export function seedList(count: number): number[] {
  return Array.from({ length: count }, (_, index) => seedAt(index))
}
