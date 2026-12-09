import { describe, expect, it } from 'vitest'
import { generateColorScheme, MAX_COLORS, parseHexColor } from '../src/core/colorSchemeGenerator.ts'
import { lightness } from '../src/core/math.ts'
import { deriveSeed } from '../src/core/rng.ts'
import { generateSprite } from '../src/core/spriteGenerator.ts'
import { isNonDecreasing, toHex, topMinusBottomLightness } from '../tools/metrics.ts'
import { APOLLO_BLUE, appPalette, appSprite, BERRY_NEBULA, MODES, seedList } from '../tools/presets.ts'

describe('palette order', () => {
  it('puts the light on the top edges with the default palette (G1)', () => {
    const lit = seedList(40).filter((seed) => topMinusBottomLightness(appSprite(seed)) > 0)
    expect(lit.length).toBeGreaterThanOrEqual(38)
  })

  it('makes every procedural palette go from dark to light (G2)', () => {
    for (const mode of MODES) {
      for (const seed of seedList(20)) {
        const palette = generateColorScheme(8, appPalette({ mode, seed, custom_palette: undefined }))
        expect(isNonDecreasing(palette.map(lightness))).toBe(true)
      }
    }
  })

  it('keeps the dark-to-light order after hue, saturation, brightness and contrast changes', () => {
    for (const seed of seedList(10)) {
      const palette = generateColorScheme(
        8,
        appPalette({
          seed,
          custom_palette: undefined,
          hue_shift: 0.4,
          saturation: 1.5,
          brightness: -0.2,
          contrast: -0.5,
        }),
      )
      expect(isNonDecreasing(palette.map(lightness))).toBe(true)
    }
  })

  it('sorts a custom palette from dark to light, whatever the input order', () => {
    const palette = generateColorScheme(8, appPalette({ custom_palette: BERRY_NEBULA }))
    expect(palette.map(toHex)).toEqual([...BERRY_NEBULA].reverse())
  })

  it('keeps the dark-to-light order when Colors is not the palette length (G4)', () => {
    const darkToLight = [...BERRY_NEBULA].reverse()
    const fewer = generateColorScheme(6, appPalette({ custom_palette: darkToLight }))
    const more = generateColorScheme(8, appPalette({ custom_palette: APOLLO_BLUE }))
    expect(isNonDecreasing(fewer.map(lightness))).toBe(true)
    expect(isNonDecreasing(more.map(lightness))).toBe(true)
    // With fewer colors, the darkest and the lightest entries stay.
    expect(toHex(fewer[0])).toBe(darkToLight[0])
    expect(toHex(fewer[5])).toBe(darkToLight[7])
  })

  it('does not use the palette seed for a custom palette', () => {
    const a = generateColorScheme(6, appPalette({ seed: 1, custom_palette: BERRY_NEBULA }))
    const b = generateColorScheme(6, appPalette({ seed: 2, custom_palette: BERRY_NEBULA }))
    expect(a).toEqual(b)
  })
})

describe('eye palette', () => {
  it('gives the eyes their own procedural palette (G3)', () => {
    for (const seed of seedList(10)) {
      const sprite = appSprite(seed, {}, { custom_palette: undefined, seed })
      expect(sprite.eyePalette).not.toEqual(sprite.palette)
    }
  })

  it('uses the custom palette for the eyes too', () => {
    const sprite = appSprite(seedList(1)[0])
    expect(sprite.eyePalette).toEqual(sprite.palette)
  })
})

describe('limits and parsing', () => {
  it(`limits the number of colors to ${MAX_COLORS} (U3)`, () => {
    const sprite = generateSprite({
      seed: 1,
      size: { x: 16, y: 16 },
      nColors: 1000,
      outline: true,
      symmetry: 100,
      palette: appPalette({ custom_palette: undefined }),
    })
    expect(sprite.palette).toHaveLength(MAX_COLORS)
    expect(generateColorScheme(Number.POSITIVE_INFINITY, appPalette())).toHaveLength(2)
    expect(generateColorScheme(Number.NaN, appPalette())).toHaveLength(2)
  })

  it('parses #rgb, #rrggbb and #rrggbbaa colors', () => {
    expect(parseHexColor('#fa0')).toEqual(parseHexColor('#ffaa00'))
    expect(parseHexColor('ffaa00')).toEqual({ r: 1, g: 170 / 255, b: 0, a: 1 })
    expect(parseHexColor('#ffaa0080')?.a).toBeCloseTo(128 / 255)
    expect(parseHexColor('#ffaa0')).toBeNull()
    expect(parseHexColor('orange')).toBeNull()
  })

  it('gives each random stream its own seed', () => {
    expect(deriveSeed(1, 1)).toBe(deriveSeed(1, 1))
    expect(deriveSeed(1, 1)).not.toBe(deriveSeed(1, 2))
    expect(deriveSeed(1, 1)).not.toBe(deriveSeed(2, 1))
  })

  it('measures lightness from 0 (black) to 1 (white)', () => {
    expect(lightness({ r: 0, g: 0, b: 0, a: 1 })).toBeCloseTo(0, 5)
    expect(lightness({ r: 1, g: 1, b: 1, a: 1 })).toBeCloseTo(1, 3)
    expect(lightness({ r: 1, g: 1, b: 0, a: 1 })).toBeGreaterThan(lightness({ r: 0, g: 0, b: 1, a: 1 }))
  })
})
