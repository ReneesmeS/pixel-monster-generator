import { describe, expect, it } from 'vitest'
import type { PaletteSettings, SpriteSettings } from '../src/core/types.ts'
import { rasterizeFrame } from '../src/rasterize.ts'
import { rasterHash, toHex } from '../tools/metrics.ts'
import { APOLLO_BLUE, appSprite, MODES, seedAt } from '../tools/presets.ts'

// Pixel fingerprints of the output for a fixed set of settings. If the output changes, a
// snapshot changes. After an intended visual change, update the snapshots with
// `npm test -- -u`, and examine the snapshot diff before the commit.

interface Case {
  name: string
  seed: number
  sprite?: Partial<SpriteSettings>
  palette?: PaletteSettings
}

const CASES: Case[] = [
  ...[1, 2, 3, 4, 5, 6].map((index) => ({ name: `default settings ${index}`, seed: seedAt(index) })),
  { name: 'symmetry 40', seed: seedAt(7), sprite: { symmetry: 40 } },
  { name: 'no outline', seed: seedAt(8), sprite: { outline: false } },
  { name: '16 x 16', seed: seedAt(9), sprite: { size: { x: 16, y: 16 } } },
  { name: '64 x 48', seed: seedAt(10), sprite: { size: { x: 64, y: 48 } } },
  { name: '12 colors', seed: seedAt(11), sprite: { nColors: 12 } },
  ...MODES.map((mode) => ({
    name: `procedural palette, ${mode}`,
    seed: seedAt(12),
    palette: { mode, seed: 1234, custom_palette: undefined },
  })),
  { name: 'Apollo blue palette with 8 colors', seed: seedAt(13), palette: { custom_palette: APOLLO_BLUE } },
  {
    name: 'procedural palette with adjustments',
    seed: seedAt(14),
    palette: {
      seed: 99,
      custom_palette: undefined,
      hue_shift: 0.3,
      saturation: 1.4,
      brightness: 0.1,
      contrast: 0.25,
      jitter: 0.2,
    },
  },
]

describe('fingerprints', () => {
  it.each(CASES)('$name', ({ seed, sprite: spriteSettings, palette }) => {
    const sprite = appSprite(seed, spriteSettings, palette)
    const width = spriteSettings?.size?.x ?? 32
    const height = spriteSettings?.size?.y ?? 32
    const frames = [0, 4, 8, 12].map((frame) =>
      rasterHash(
        rasterizeFrame(sprite.layers, width, height, { phase: (frame / 16) * Math.PI * 2, amplitudeMultiplier: 0.2 }),
      ),
    )
    expect({
      palette: sprite.palette.map(toHex),
      eyePalette: sprite.eyePalette.map(toHex),
      layers: sprite.layers.length,
      frames,
    }).toMatchSnapshot()
  })
})
