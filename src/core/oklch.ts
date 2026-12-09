import { clamp } from './math.ts'
import type { Color } from './types.ts'

function linearToSrgb(channel: number): number {
  return channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055
}

/** OKLCH to linear sRGB (the channels can be outside 0 to 1). */
function oklchToLinear(lightness: number, chroma: number, hueDegrees: number): [number, number, number] {
  const hue = (hueDegrees * Math.PI) / 180
  const a = chroma * Math.cos(hue)
  const b = chroma * Math.sin(hue)
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

const inGamut = (channels: number[]) => channels.every((channel) => channel >= -1e-6 && channel <= 1 + 1e-6)

/**
 * A color from OKLCH: lightness (0 to 1), chroma (about 0 to 0.37) and hue (degrees).
 * When the color is outside sRGB, the chroma becomes smaller until it fits.
 */
export function oklchToColor(lightness: number, chroma: number, hueDegrees: number): Color {
  const l = clamp(lightness, 0, 1)
  let low = 0
  let high = Math.max(0, chroma)
  let channels = oklchToLinear(l, high, hueDegrees)
  if (!inGamut(channels)) {
    for (let step = 0; step < 16; step++) {
      const middle = (low + high) / 2
      if (inGamut(oklchToLinear(l, middle, hueDegrees))) {
        low = middle
      } else {
        high = middle
      }
    }
    channels = oklchToLinear(l, low, hueDegrees)
  }
  const [r, g, b] = channels.map((channel) => clamp(linearToSrgb(clamp(channel, 0, 1)), 0, 1))
  return { r, g, b, a: 1 }
}

export interface RampSettings {
  /** Hue of the middle color, in degrees. */
  hue: number
  /** Chroma of the middle colors. The darkest and the lightest colors have less. */
  chroma: number
  /** Hue change across the ramp, in degrees: the shadows move toward blue, the highlights toward yellow. */
  hueShift: number
  lightnessMin: number
  lightnessMax: number
  /** An extra hue change for each color, in degrees (for random hue changes). */
  hueOffsets?: number[]
}

/** A color ramp from dark to light, with a hue shift as in pixel art. */
export function colorRamp(count: number, settings: RampSettings): Color[] {
  const hue = ((settings.hue % 360) + 360) % 360
  // Highlights move toward yellow (90°), shadows toward blue (270°).
  const direction = hue > 90 && hue < 270 ? -1 : 1
  return Array.from({ length: count }, (_, i) => {
    const t = count === 1 ? 0.5 : i / (count - 1)
    const lightness = settings.lightnessMin + (settings.lightnessMax - settings.lightnessMin) * t
    const chroma = settings.chroma * (0.65 + 0.35 * Math.sin(Math.PI * t))
    const offset = settings.hueOffsets?.[i] ?? 0
    return oklchToColor(lightness, chroma, hue + direction * settings.hueShift * (t - 0.5) + offset)
  })
}
