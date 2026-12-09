import type { Color } from '../core/types.ts'

/** A color as #rrggbb text (the alpha is not included). */
export function toHexColor(color: Color): string {
  const byte = (value: number) =>
    Math.round(Math.min(1, Math.max(0, value)) * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${byte(color.r)}${byte(color.g)}${byte(color.b)}`
}
