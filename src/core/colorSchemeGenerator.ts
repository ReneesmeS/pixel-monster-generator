import { clamp, clampColor, hsvToColor, lerpHue, rgbToHsv, sortByLightness, TWO_PI, wrap01 } from './math.ts'
import { SeededRng } from './rng.ts'
import type { Color, PaletteMode, PaletteSettings } from './types.ts'

const MODES: PaletteMode[] = ['random', 'warm', 'cool', 'pastel', 'monochrome']

/** The generator accepts from 2 to MAX_COLORS colors. */
export const MAX_COLORS = 32

/** A valid number of palette colors (2 to MAX_COLORS) for any input. */
export function clampColorCount(value: number): number {
  return Number.isFinite(value) ? clamp(Math.floor(value), 2, MAX_COLORS) : 2
}

type Vec3 = { x: number; y: number; z: number }

type Params = {
  a: Vec3
  b: Vec3
  c: Vec3
  d: Vec3
  /** Brightness that is added from the first color (0) to the last color (ramp). */
  ramp: number
}

function resolveMode(mode: PaletteSettings['mode']): PaletteMode {
  if (typeof mode === 'string') {
    const normalized = mode.toLowerCase()
    if (MODES.includes(normalized as PaletteMode)) {
      return normalized as PaletteMode
    }
  }
  return 'random'
}

function randomizeVec3(rng: SeededRng, base: Vec3, magnitude: number): Vec3 {
  return {
    x: clamp(base.x + rng.randfRange(-magnitude, magnitude), 0, 1),
    y: clamp(base.y + rng.randfRange(-magnitude, magnitude), 0, 1),
    z: clamp(base.z + rng.randfRange(-magnitude, magnitude), 0, 1),
  }
}

function buildParams(rng: SeededRng, a: Vec3, b: Vec3, c: Vec3, d: Vec3, ramp = 0): Params {
  return {
    a: randomizeVec3(rng, a, 0.08),
    b: randomizeVec3(rng, b, 0.05),
    c: randomizeVec3(rng, c, 0.1),
    d: randomizeVec3(rng, d, 0.1),
    ramp,
  }
}

function getPaletteParams(mode: PaletteMode, rng: SeededRng): Params {
  const strength = 0.3
  if (mode === 'warm') {
    return buildParams(
      rng,
      { x: 0.25, y: 0.18, z: 0.15 },
      { x: strength + 0.15, y: strength, z: strength * 0.85 },
      { x: 0.3, y: 0.3, z: 0.25 },
      { x: 0.1, y: 0.3, z: 0.35 },
    )
  }

  if (mode === 'cool') {
    return buildParams(
      rng,
      { x: 0.1, y: 0.2, z: 0.35 },
      { x: strength * 0.9, y: strength + 0.1, z: strength + 0.15 },
      { x: 0.6, y: 0.5, z: 0.4 },
      { x: 0.45, y: 0.25, z: 0.15 },
    )
  }

  if (mode === 'pastel') {
    return buildParams(
      rng,
      { x: 0.55, y: 0.55, z: 0.55 },
      { x: 0.25, y: 0.25, z: 0.25 },
      { x: 0.25, y: 0.3, z: 0.35 },
      { x: 0.2, y: 0.35, z: 0.45 },
    )
  }

  if (mode === 'monochrome') {
    const base = rng.randfRange(0.25, 0.75)
    return buildParams(
      rng,
      { x: base, y: base, z: base },
      { x: 0.05, y: 0.05, z: 0.05 },
      { x: 0.1, y: 0.1, z: 0.1 },
      { x: 0.05, y: 0.05, z: 0.05 },
    )
  }

  // Random mode follows the original SpriteGenerator: any phase (d) and a ramp of 0.8,
  // so that the palette goes from dark to light.
  return buildParams(
    rng,
    { x: rng.randfRange(0.0, 0.5), y: rng.randfRange(0.0, 0.5), z: rng.randfRange(0.0, 0.5) },
    { x: rng.randfRange(0.1, 0.6), y: rng.randfRange(0.1, 0.6), z: rng.randfRange(0.1, 0.6) },
    { x: rng.randfRange(0.15, 0.8), y: rng.randfRange(0.15, 0.8), z: rng.randfRange(0.15, 0.8) },
    { x: rng.randfRange(0.0, 1.0), y: rng.randfRange(0.0, 1.0), z: rng.randfRange(0.0, 1.0) },
    0.8,
  )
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

function buildCustomPalette(source: PaletteSettings['custom_palette'], count: number): Color[] {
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

function generateProceduralPalette(nColors: number, mode: PaletteMode, rng: SeededRng): Color[] {
  const params = getPaletteParams(mode, rng)
  const denom = Math.max(1, nColors - 1)
  const colors: Color[] = []

  for (let i = 0; i < nColors; i++) {
    const t = i / denom
    const x = params.a.x + params.b.x * Math.cos(TWO_PI * (params.c.x * t + params.d.x)) + params.ramp * t
    const y = params.a.y + params.b.y * Math.cos(TWO_PI * (params.c.y * t + params.d.y)) + params.ramp * t
    const z = params.a.z + params.b.z * Math.cos(TWO_PI * (params.c.z * t + params.d.z)) + params.ramp * t
    colors.push(clampColor({ r: x, g: y, b: z, a: 1 }))
  }

  return colors
}

function applyModeAdjustments(
  hsv: { h: number; s: number; v: number },
  mode: PaletteMode,
  rng: SeededRng,
  jitter: number,
): { h: number; s: number; v: number } {
  const out = { ...hsv }
  const weight = 0.55

  if (mode === 'warm') {
    out.h = lerpHue(out.h, rng.randfRange(0.02, 0.12), weight)
    out.s = clamp(out.s * 1.2, 0, 1)
    out.v = clamp(out.v * 1.05, 0, 1)
  } else if (mode === 'cool') {
    out.h = lerpHue(out.h, rng.randfRange(0.55, 0.7), weight)
    out.s = clamp(out.s * 1.1, 0, 1)
  } else if (mode === 'pastel') {
    out.s = clamp(out.s * 0.6, 0, 1)
    out.v = clamp(out.v * 1.1, 0, 1)
    out.h = lerpHue(out.h, rng.nextFloat(), 0.3)
  } else if (mode === 'monochrome') {
    out.s = clamp(0.08 + rng.nextFloat() * jitter, 0, 0.25)
    return out
  }

  const hueNoise = rng.randfRange(-jitter, jitter)
  out.h = wrap01(out.h + hueNoise)
  return out
}

function applyPaletteAdjustments(
  basePalette: Color[],
  mode: PaletteMode,
  settings: Required<Pick<PaletteSettings, 'hue_shift' | 'saturation' | 'brightness' | 'contrast' | 'jitter'>>,
  rng: SeededRng,
  applyMode: boolean,
): Color[] {
  if (basePalette.length === 0) {
    return []
  }

  const result: Color[] = []
  const denom = Math.max(1, basePalette.length - 1)

  for (let i = 0; i < basePalette.length; i++) {
    let hsv = rgbToHsv(basePalette[i])

    if (applyMode) {
      hsv = applyModeAdjustments(hsv, mode, rng, settings.jitter)
    }

    hsv.h = wrap01(hsv.h + settings.hue_shift)
    hsv.s = clamp(hsv.s * settings.saturation, 0, 1)

    if (settings.contrast !== 0 && basePalette.length > 1) {
      const ratio = i / denom
      hsv.v = clamp(hsv.v + settings.contrast * ratio, 0, 1)
    } else {
      hsv.v = clamp(hsv.v, 0, 1)
    }

    hsv.v = clamp(hsv.v + settings.brightness, 0, 1)
    result.push(hsvToColor(hsv.h, hsv.s, hsv.v))
  }

  return result
}

/**
 * Make a palette with `nColors` colors, sorted from dark to light.
 * A custom palette in `settings.custom_palette` is used as given (sorted and resampled).
 * Otherwise the palette is procedural and depends on `settings.seed` (default 0).
 */
export function generateColorScheme(nColors: number, settings: PaletteSettings = {}): Color[] {
  const count = clampColorCount(nColors)
  const mode = resolveMode(settings.mode)
  const rng = new SeededRng(settings.seed ?? 0)

  const adjustments = {
    hue_shift: settings.hue_shift ?? 0,
    saturation: settings.saturation ?? 1,
    brightness: settings.brightness ?? 0,
    contrast: clamp(settings.contrast ?? 0, -0.5, 0.5),
    jitter: settings.jitter ?? 0,
  }

  const customPalette = buildCustomPalette(settings.custom_palette, count)
  const isProcedural = customPalette.length === 0
  const basePalette = isProcedural ? sortByLightness(generateProceduralPalette(count, mode, rng)) : customPalette

  // The adjustments can change the order of the lightness, so sort again.
  return sortByLightness(applyPaletteAdjustments(basePalette, mode, adjustments, rng, isProcedural))
}
