import { describe, expect, it } from 'vitest'
import { lightness, oklab } from '../src/core/math.ts'
import { oklchToColor } from '../src/core/oklch.ts'
import { generateColorScheme, generatePalettes, MAX_COLORS, PALETTE_MODES, parseHexColor } from '../src/core/palette.ts'
import { deriveSeed } from '../src/core/rng.ts'
import { generateSprite } from '../src/core/sprite.ts'
import type { Color } from '../src/core/types.ts'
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
        const { body, accent, eyes } = generatePalettes(8, appPalette({ mode, seed, customColors: undefined }))
        for (const palette of [body, accent, eyes]) {
          expect(isNonDecreasing(palette.map(lightness))).toBe(true)
        }
      }
    }
  })

  it('keeps the dark-to-light order after hue, saturation, brightness and contrast changes', () => {
    for (const seed of seedList(10)) {
      const palette = generateColorScheme(
        8,
        appPalette({
          seed,
          customColors: undefined,
          hueShift: 0.4,
          saturation: 1.5,
          brightness: -0.2,
          contrast: -0.5,
        }),
      )
      expect(isNonDecreasing(palette.map(lightness))).toBe(true)
    }
  })

  it('sorts a custom palette from dark to light, whatever the input order', () => {
    const palette = generateColorScheme(8, appPalette({ customColors: BERRY_NEBULA }))
    expect(palette.map(toHex)).toEqual([...BERRY_NEBULA].reverse())
  })

  it('keeps the dark-to-light order when Colors is not the palette length (G4)', () => {
    const darkToLight = [...BERRY_NEBULA].reverse()
    const fewer = generateColorScheme(6, appPalette({ customColors: darkToLight }))
    const more = generateColorScheme(8, appPalette({ customColors: APOLLO_BLUE }))
    expect(isNonDecreasing(fewer.map(lightness))).toBe(true)
    expect(isNonDecreasing(more.map(lightness))).toBe(true)
    // With fewer colors, the darkest and the lightest entries stay.
    expect(toHex(fewer[0])).toBe(darkToLight[0])
    expect(toHex(fewer[5])).toBe(darkToLight[7])
  })

  it('does not use the palette seed for a custom palette', () => {
    const a = generateColorScheme(6, appPalette({ seed: 1, customColors: BERRY_NEBULA }))
    const b = generateColorScheme(6, appPalette({ seed: 2, customColors: BERRY_NEBULA }))
    expect(a).toEqual(b)
  })
})

describe('eye palette', () => {
  it('gives the eyes their own procedural palette (G3)', () => {
    for (const seed of seedList(10)) {
      const sprite = appSprite(seed, {}, { customColors: undefined, seed })
      expect(sprite.eyePalette).not.toEqual(sprite.palette)
    }
  })

  it('uses the custom palette for the eyes too', () => {
    const sprite = appSprite(seedList(1)[0])
    expect(sprite.eyePalette).toEqual(sprite.palette)
  })
})

const chromaOf = (color: Color) => Math.hypot(oklab(color).a, oklab(color).b)
const hueOf = (color: Color) => ((Math.atan2(oklab(color).b, oklab(color).a) * 180) / Math.PI + 360) % 360
const hueDistance = (a: number, b: number) => Math.min(Math.abs(a - b) % 360, 360 - (Math.abs(a - b) % 360))
const RAMP_MODES = PALETTE_MODES.filter((mode) => mode !== 'classic')
const ramps = (mode: string, seed: number) => generatePalettes(8, { mode, seed })

describe('color ramps (Palettes v2)', () => {
  it('converts OKLCH colors back to the same sRGB colors', () => {
    for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#808080', '#6ceded', '#2e0a30']) {
      const color = parseHexColor(hex) as Color
      const { l, a, b } = oklab(color)
      const back = oklchToColor(l, Math.hypot(a, b), (Math.atan2(b, a) * 180) / Math.PI)
      expect(toHex(back)).toBe(hex)
    }
  })

  it('reduces the chroma of a color outside sRGB, and keeps its lightness and hue', () => {
    const color = oklchToColor(0.5, 0.4, 150)
    for (const channel of [color.r, color.g, color.b]) {
      expect(channel).toBeGreaterThanOrEqual(0)
      expect(channel).toBeLessThanOrEqual(1)
    }
    expect(lightness(color)).toBeCloseTo(0.5, 3)
    expect(hueDistance(hueOf(color), 150)).toBeLessThan(1)
    expect(chromaOf(color)).toBeLessThan(0.4)
  })

  it('keeps the darkest color away from the black outline, with a wide range of lightness', () => {
    for (const mode of RAMP_MODES) {
      for (const seed of seedList(30)) {
        const { body } = ramps(mode, seed)
        expect(lightness(body[0])).toBeGreaterThan(0.28)
        expect(lightness(body[7]) - lightness(body[0])).toBeGreaterThan(0.25)
      }
    }
  })

  it('gives every mode color, except monochrome', () => {
    for (const mode of RAMP_MODES) {
      for (const seed of seedList(30)) {
        const most = Math.max(...ramps(mode, seed).body.map(chromaOf))
        if (mode === 'monochrome') {
          expect(most).toBeLessThan(0.035)
        } else {
          expect(most).toBeGreaterThan(0.06)
        }
      }
    }
  })

  it('keeps warm and cool bodies in their hue ranges', () => {
    for (const seed of seedList(30)) {
      expect(hueOf(ramps('warm', seed).body[4])).toBeGreaterThan(5)
      expect(hueOf(ramps('warm', seed).body[4])).toBeLessThan(105)
      expect(hueOf(ramps('cool', seed).body[4])).toBeGreaterThan(140)
      expect(hueOf(ramps('cool', seed).body[4])).toBeLessThan(310)
    }
  })

  it('gives the eyes a hue far from the body hue, so that they stand out', () => {
    for (const mode of RAMP_MODES.filter((name) => name !== 'monochrome')) {
      for (const seed of seedList(30)) {
        const { body, eyes } = ramps(mode, seed)
        expect(hueDistance(hueOf(body[4]), hueOf(eyes[4]))).toBeGreaterThan(90)
      }
    }
  })

  it('keeps the classic palettes: a separate eye stream, also for the accents', () => {
    for (const seed of seedList(10)) {
      const classic = generatePalettes(8, { mode: 'classic', seed })
      expect(classic.accent).toEqual(classic.eyes)
      expect(classic.eyes).not.toEqual(classic.body)
      // A missing mode gives the classic palettes.
      expect(generatePalettes(8, { seed })).toEqual(classic)
    }
  })

  it('uses a custom palette for the body, the accents and the eyes', () => {
    const { body, accent, eyes } = generatePalettes(6, { customColors: APOLLO_BLUE })
    expect(accent).toEqual(body)
    expect(eyes).toEqual(body)
  })
})

describe('limits and parsing', () => {
  it(`limits the number of colors to ${MAX_COLORS} (U3)`, () => {
    const sprite = generateSprite({
      seed: 1,
      width: 16,
      height: 16,
      colorCount: 1000,
      outline: true,
      palette: appPalette({ customColors: undefined }),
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
