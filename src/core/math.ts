import type { Color } from './types.ts'

export const TWO_PI = Math.PI * 2

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

/** OKLab coordinates of a color: the lightness `l` (0 to 1) and the color axes `a` (green to red) and `b` (blue to yellow). */
export function oklab(color: Color): { l: number; a: number; b: number } {
  const r = srgbToLinear(color.r)
  const g = srgbToLinear(color.g)
  const b = srgbToLinear(color.b)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  }
}

/** Perceptual lightness (OKLab L) from 0 (black) to 1 (white). */
export function lightness(color: Color): number {
  return oklab(color).l
}

/** A copy of the colors, sorted from dark to light. The shading needs this order. */
export function sortByLightness(colors: Color[]): Color[] {
  return colors
    .map((color) => ({ color, key: lightness(color) }))
    .sort((a, b) => a.key - b.key)
    .map(({ color }) => color)
}

export function wrap01(value: number): number {
  const wrapped = value % 1
  return wrapped < 0 ? wrapped + 1 : wrapped
}

export function clampColor(color: Color): Color {
  return {
    r: clamp(color.r, 0, 1),
    g: clamp(color.g, 0, 1),
    b: clamp(color.b, 0, 1),
    a: clamp(color.a, 0, 1),
  }
}

export function rgbToHsv(color: Color): { h: number; s: number; v: number } {
  const maxC = Math.max(color.r, color.g, color.b)
  const minC = Math.min(color.r, color.g, color.b)
  const delta = maxC - minC
  let hue = 0

  if (delta !== 0) {
    if (maxC === color.r) {
      hue = ((color.g - color.b) / delta) % 6
      if (hue < 0) hue += 6
    } else if (maxC === color.g) {
      hue = (color.b - color.r) / delta + 2
    } else {
      hue = (color.r - color.g) / delta + 4
    }
    hue /= 6
  }

  const saturation = maxC === 0 ? 0 : delta / maxC
  return { h: hue, s: saturation, v: maxC }
}

export function hsvToColor(h: number, s: number, v: number): Color {
  const hue = wrap01(h)
  const sat = clamp(s, 0, 1)
  const val = clamp(v, 0, 1)

  const i = Math.floor(hue * 6)
  const f = hue * 6 - i
  const p = val * (1 - sat)
  const q = val * (1 - f * sat)
  const t = val * (1 - (1 - f) * sat)

  switch (i % 6) {
    case 0:
      return { r: val, g: t, b: p, a: 1 }
    case 1:
      return { r: q, g: val, b: p, a: 1 }
    case 2:
      return { r: p, g: val, b: t, a: 1 }
    case 3:
      return { r: p, g: q, b: val, a: 1 }
    case 4:
      return { r: t, g: p, b: val, a: 1 }
    default:
      return { r: val, g: p, b: q, a: 1 }
  }
}

/** The index wrapped into 0 to length - 1. Negative indices count from the end. */
export function wrapIndex(index: number, length: number): number {
  if (length <= 0) return 0
  const wrapped = index % length
  return wrapped < 0 ? wrapped + length : wrapped
}
