import { PALETTE_MODES } from '../src/core/palette.ts'
import { generateSprite } from '../src/core/sprite.ts'
import type { PaletteSettings, Sprite, SpriteSettings } from '../src/core/types.ts'

/** The default palette of the app, in the order that the app lists it (lightest first). */
export const BERRY_NEBULA = ['#6ceded', '#6cb9c9', '#6d85a5', '#6e5181', '#6f1d5c', '#4f1446', '#2e0a30', '#0d001a']

/** A built-in palette of the app with 6 colors, darkest first. */
export const APOLLO_BLUE = ['#172038', '#253a5e', '#3c5e8b', '#4f8fba', '#73bed3', '#a4dddb']

export const MODES = PALETTE_MODES

/** The palette settings that the app sends when the controls have their default values. */
export function appPalette(overrides: PaletteSettings = {}): PaletteSettings {
  return {
    mode: 'classic',
    hueShift: 0,
    saturation: 1,
    brightness: 0,
    contrast: 0,
    jitter: 0,
    seed: 1,
    customColors: BERRY_NEBULA,
    ...overrides,
  }
}

/** A sprite with the default settings of the app: 32 × 32, 8 colors, outline, the original shape settings. */
export function appSprite(
  seed: number,
  overrides: Partial<SpriteSettings> = {},
  palette: PaletteSettings = {},
): Sprite {
  return generateSprite({
    seed,
    width: 32,
    height: 32,
    colorCount: 8,
    outline: true,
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
