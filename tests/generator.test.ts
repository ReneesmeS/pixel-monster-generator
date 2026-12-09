import { describe, expect, it } from 'vitest'
import { generateColorScheme } from '../src/core/colorSchemeGenerator.ts'
import { generateSprite } from '../src/core/spriteGenerator.ts'
import { toHex } from '../tools/metrics.ts'
import { APOLLO_BLUE, appPalette, appSprite, MODES, seedList } from '../tools/presets.ts'

describe('generateSprite', () => {
  it('makes the same sprite from the same settings', () => {
    for (const seed of seedList(5)) {
      expect(appSprite(seed)).toEqual(appSprite(seed))
    }
  })

  it('makes a mirrored shape when symmetry is 100', () => {
    for (const width of [17, 32, 33]) {
      for (const seed of seedList(10)) {
        const { map } = appSprite(seed, { size: { x: width, y: 24 } })
        for (let x = 0; x < map.length; x++) {
          expect(map[x]).toEqual(map[map.length - 1 - x])
        }
      }
    }
  })

  it('does not change the shape when only the palette changes', () => {
    for (const seed of seedList(5)) {
      const a = appSprite(seed, {}, { custom_palette: undefined, seed: 1 })
      const b = appSprite(seed, {}, { custom_palette: undefined, seed: 2, mode: 'warm' })
      expect(a.map).toEqual(b.map)
    }
  })

  it('draws the outline of the body in black', () => {
    const sprite = appSprite(seedList(1)[0])
    const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < 32 && y < 32 && sprite.map[x][y]
    // In a body group, the outline cells are the cells where the shape map is empty.
    const outline = sprite.groups.flatMap((group) =>
      group.arr.filter(({ position }) => !filled(position.x, position.y)),
    )
    expect(outline.length).toBeGreaterThan(0)
    for (const cell of outline) {
      expect(cell.color).toEqual({ r: 0, g: 0, b: 0, a: 1 })
    }
  })

  it('accepts the sizes and color counts that the app allows', () => {
    for (const nColors of [2, 12]) {
      const sprite = generateSprite({
        seed: 7,
        size: { x: 64, y: 8 },
        nColors,
        outline: false,
        symmetry: 0,
        palette: appPalette({ custom_palette: undefined }),
      })
      expect(sprite.palette).toHaveLength(nColors)
      expect(sprite.layers.length).toBeGreaterThan(0)
    }
  })
})

describe('generateColorScheme', () => {
  it('makes the requested number of colors, with all channels from 0 to 1', () => {
    for (const mode of MODES) {
      for (let nColors = 2; nColors <= 12; nColors++) {
        const palette = generateColorScheme(nColors, appPalette({ mode, seed: nColors, custom_palette: undefined }))
        expect(palette).toHaveLength(nColors)
        for (const color of palette) {
          for (const channel of [color.r, color.g, color.b, color.a]) {
            expect(channel).toBeGreaterThanOrEqual(0)
            expect(channel).toBeLessThanOrEqual(1)
          }
        }
      }
    }
  })

  it('keeps a dark-to-light custom palette unchanged when it has the requested number of colors', () => {
    const palette = generateColorScheme(6, appPalette({ custom_palette: APOLLO_BLUE }))
    expect(palette.map(toHex)).toEqual(APOLLO_BLUE)
  })

  it('makes the same palette from the same seed', () => {
    const settings = appPalette({ mode: 'pastel', seed: 42, custom_palette: undefined })
    expect(generateColorScheme(8, settings)).toEqual(generateColorScheme(8, settings))
  })
})
