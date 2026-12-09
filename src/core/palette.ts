import { clamp, clampColor, hsvToColor, rgbToHsv, sortByLightness, TWO_PI, wrap01 } from './math.ts'
import { colorRamp } from './oklch.ts'
import { deriveSeed, SeededRng } from './rng.ts'
import { STREAM } from './streams.ts'
import type { Color, PaletteMode, PaletteSettings } from './types.ts'

/** All palette modes. `classic` is the palette of the original algorithm; the others are OKLCH color ramps. */
export const PALETTE_MODES: PaletteMode[] = ['random', 'classic', 'warm', 'cool', 'pastel', 'monochrome']

/** The generator accepts from 2 to MAX_COLORS colors. */
export const MAX_COLORS = 32

/** A valid number of palette colors (2 to MAX_COLORS) for any input. */
export function clampColorCount(value: number): number {
  return Number.isFinite(value) ? clamp(Math.floor(value), 2, MAX_COLORS) : 2
}

/** The palettes of one monster. Each palette is sorted from dark to light and has the same number of colors. */
export interface Palettes {
  body: Color[]
  /** For the holes in the body that are not eyes (markings). */
  accent: Color[]
  eyes: Color[]
}

/** A missing or unknown mode gives `classic`, the palette of the original algorithm. */
function resolveMode(mode: PaletteSettings['mode']): PaletteMode {
  if (typeof mode === 'string') {
    const normalized = mode.toLowerCase()
    if (PALETTE_MODES.includes(normalized as PaletteMode)) {
      return normalized as PaletteMode
    }
  }
  return 'classic'
}

/** Parse #rgb, #rrggbb or #rrggbbaa (the # is optional). Returns null for other text. */
export function parseHexColor(input: string): Color | null {
  let hex = input.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    hex = hex
      .split('')
      .map((digit) => digit + digit)
      .join('')
  }
  if (!/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(hex)) {
    return null
  }

  const r = Number.parseInt(hex.slice(0, 2), 16) / 255
  const g = Number.parseInt(hex.slice(2, 4), 16) / 255
  const b = Number.parseInt(hex.slice(4, 6), 16) / 255
  const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1

  return { r, g, b, a }
}

/**
 * Pick `count` entries from a palette that is sorted from dark to light, and keep that order.
 * With fewer colors than entries, the picks are spread evenly (the darkest and the lightest stay).
 * With more colors than entries, neighboring picks use the same entry.
 */
function resample(sorted: Color[], count: number): Color[] {
  if (sorted.length === 1) {
    return Array.from({ length: count }, () => sorted[0])
  }
  return Array.from({ length: count }, (_, i) => sorted[Math.round((i * (sorted.length - 1)) / (count - 1))])
}

function buildCustomPalette(source: PaletteSettings['customColors'], count: number): Color[] {
  const base: Color[] = []
  if (Array.isArray(source)) {
    for (const item of source) {
      if (typeof item === 'string') {
        const parsed = parseHexColor(item)
        if (parsed) {
          base.push(parsed)
        }
      } else if (item && typeof item === 'object') {
        const color = item as Color
        if (typeof color.r === 'number' && typeof color.g === 'number' && typeof color.b === 'number') {
          base.push(clampColor({ r: color.r, g: color.g, b: color.b, a: color.a ?? 1 }))
        }
      }
    }
  }

  if (base.length === 0 || count <= 0) {
    return []
  }

  return resample(sortByLightness(base), count)
}

// Adjustments ------------------------------------------------------------------------------

type Adjustments = Required<Pick<PaletteSettings, 'hueShift' | 'saturation' | 'brightness' | 'contrast' | 'jitter'>>

function adjustmentsOf(settings: PaletteSettings): Adjustments {
  return {
    hueShift: settings.hueShift ?? 0,
    saturation: settings.saturation ?? 1,
    brightness: settings.brightness ?? 0,
    contrast: clamp(settings.contrast ?? 0, -0.5, 0.5),
    jitter: settings.jitter ?? 0,
  }
}

/**
 * Apply the hue shift, saturation, contrast and brightness settings (in HSV), and sort the result
 * from dark to light again. `hueNoise` gives an extra hue change for each color, before the settings.
 */
function adjustPalette(colors: Color[], adjust: Adjustments, hueNoise?: () => number): Color[] {
  const denom = Math.max(1, colors.length - 1)
  return sortByLightness(
    colors.map((color, i) => {
      const hsv = rgbToHsv(color)
      if (hueNoise) {
        hsv.h = wrap01(hsv.h + hueNoise())
      }
      hsv.h = wrap01(hsv.h + adjust.hueShift)
      hsv.s = clamp(hsv.s * adjust.saturation, 0, 1)
      if (adjust.contrast !== 0 && colors.length > 1) {
        hsv.v = clamp(hsv.v + adjust.contrast * (i / denom), 0, 1)
      } else {
        hsv.v = clamp(hsv.v, 0, 1)
      }
      hsv.v = clamp(hsv.v + adjust.brightness, 0, 1)
      return hsvToColor(hsv.h, hsv.s, hsv.v)
    }),
  )
}

// Classic: the palette of the original SpriteGenerator --------------------------------------

type Vec3 = { x: number; y: number; z: number }

function randomizeVec3(rng: SeededRng, base: Vec3, magnitude: number): Vec3 {
  return {
    x: clamp(base.x + rng.randfRange(-magnitude, magnitude), 0, 1),
    y: clamp(base.y + rng.randfRange(-magnitude, magnitude), 0, 1),
    z: clamp(base.z + rng.randfRange(-magnitude, magnitude), 0, 1),
  }
}

const randomVec3 = (rng: SeededRng, min: number, max: number): Vec3 => ({
  x: rng.randfRange(min, max),
  y: rng.randfRange(min, max),
  z: rng.randfRange(min, max),
})

/**
 * A cosine palette (a + b·cos(2π(c·t + d))) with random parameters and a brightness ramp of 0.8,
 * so that the colors go from dark to light. The random calls keep the order of the earlier versions.
 */
function classicPalette(count: number, seed: number, adjust: Adjustments): Color[] {
  const rng = new SeededRng(seed)
  const a0 = randomVec3(rng, 0, 0.5)
  const b0 = randomVec3(rng, 0.1, 0.6)
  const c0 = randomVec3(rng, 0.15, 0.8)
  const d0 = randomVec3(rng, 0, 1)
  const a = randomizeVec3(rng, a0, 0.08)
  const b = randomizeVec3(rng, b0, 0.05)
  const c = randomizeVec3(rng, c0, 0.1)
  const d = randomizeVec3(rng, d0, 0.1)
  const ramp = 0.8

  const denom = Math.max(1, count - 1)
  const colors = Array.from({ length: count }, (_, i) => {
    const t = i / denom
    const channel = (key: keyof Vec3) => a[key] + b[key] * Math.cos(TWO_PI * (c[key] * t + d[key])) + ramp * t
    return clampColor({ r: channel('x'), g: channel('y'), b: channel('z'), a: 1 })
  })
  return adjustPalette(sortByLightness(colors), adjust, () => rng.randfRange(-adjust.jitter, adjust.jitter))
}

// Ramps: OKLCH colors with a hue shift ------------------------------------------------------

type RampMode = Exclude<PaletteMode, 'classic'>
type Range = readonly [number, number]

interface RampStyle {
  /** Hue of the body, in degrees. */
  hue: Range
  chroma: Range
  /** Lightness of the darkest and of the lightest color. */
  dark: Range
  light: Range
  /** Hue change from the darkest to the lightest color, in degrees. */
  shift: Range
}

const RAMP_STYLES: Record<RampMode, RampStyle> = {
  random: { hue: [0, 360], chroma: [0.11, 0.22], dark: [0.3, 0.4], light: [0.88, 0.97], shift: [20, 90] },
  warm: { hue: [15, 95], chroma: [0.13, 0.22], dark: [0.32, 0.4], light: [0.9, 0.97], shift: [25, 60] },
  cool: { hue: [150, 300], chroma: [0.11, 0.2], dark: [0.3, 0.38], light: [0.88, 0.96], shift: [20, 60] },
  pastel: { hue: [0, 360], chroma: [0.07, 0.12], dark: [0.6, 0.68], light: [0.94, 0.98], shift: [15, 45] },
  monochrome: { hue: [0, 360], chroma: [0, 0.03], dark: [0.3, 0.36], light: [0.92, 0.98], shift: [0, 0] },
}

/** Color harmonies: the hue of the accents and of the eyes, in degrees from the hue of the body. */
const HARMONIES = [
  { accent: 30, eyes: 180 }, // analogous accents, complementary eyes
  { accent: 180, eyes: 180 }, // complementary
  { accent: 120, eyes: 240 }, // triad
  { accent: 150, eyes: 210 }, // split complementary
]

function rampPalettes(count: number, mode: RampMode, rng: SeededRng, jitter: number): Palettes {
  const style = RAMP_STYLES[mode]
  const pick = ([min, max]: Range) => rng.randfRange(min, max)
  const hue = pick(style.hue)
  const chroma = pick(style.chroma)
  const dark = pick(style.dark)
  const light = pick(style.light)
  const hueShift = pick(style.shift)
  const harmony = HARMONIES[rng.randi(HARMONIES.length)]
  // Warm and cool accents stay in the range of the mode. Monochrome uses one hue for all.
  const accentHue =
    mode === 'monochrome' ? hue : mode === 'warm' || mode === 'cool' ? pick(style.hue) : hue + harmony.accent
  const eyeHue = mode === 'monochrome' ? hue : hue + harmony.eyes

  const ramp = (rampHue: number, rampChroma: number, lightnessMin: number, lightnessMax: number) =>
    colorRamp(count, {
      hue: rampHue,
      chroma: rampChroma,
      hueShift,
      lightnessMin,
      lightnessMax,
      hueOffsets: Array.from({ length: count }, () => rng.randfRange(-jitter, jitter) * 360),
    })
  return {
    body: ramp(hue, chroma, dark, light),
    // Accents are a little lighter than the body. Eyes are lighter and more colorful, so that they stand out.
    accent: ramp(accentHue, chroma, dark + 0.1, light),
    eyes: ramp(eyeHue, Math.min(0.25, chroma * 1.2 + 0.03), dark + 0.2, Math.min(0.98, light + 0.04)),
  }
}

// Public functions --------------------------------------------------------------------------

/**
 * Make the palettes of a monster, each with `nColors` colors, sorted from dark to light.
 * A custom palette in `settings.customColors` is used as given (sorted and resampled) for all of them.
 * Otherwise the palettes are procedural and depend on `settings.seed` (default 0).
 */
export function generatePalettes(nColors: number, settings: PaletteSettings = {}): Palettes {
  const count = clampColorCount(nColors)
  const adjust = adjustmentsOf(settings)
  const custom = buildCustomPalette(settings.customColors, count)
  if (custom.length > 0) {
    const body = adjustPalette(custom, adjust)
    return { body, accent: body, eyes: body }
  }

  const mode = resolveMode(settings.mode)
  const seed = settings.seed ?? 0
  if (mode === 'classic') {
    // As in the original algorithm, all holes (eyes and markings) use a palette from a separate random stream.
    const eyes = classicPalette(count, deriveSeed(seed, STREAM.eyePalette), adjust)
    return { body: classicPalette(count, seed, adjust), accent: eyes, eyes }
  }

  const ramps = rampPalettes(count, mode, new SeededRng(seed), adjust.jitter)
  return {
    body: adjustPalette(ramps.body, adjust),
    accent: adjustPalette(ramps.accent, adjust),
    eyes: adjustPalette(ramps.eyes, adjust),
  }
}

/** The body palette alone: `nColors` colors, sorted from dark to light. */
export function generateColorScheme(nColors: number, settings: PaletteSettings = {}): Color[] {
  return generatePalettes(nColors, settings).body
}
