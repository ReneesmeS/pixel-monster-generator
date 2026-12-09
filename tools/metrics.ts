import { cellAt } from '../src/core/grid.ts'
import { lightness } from '../src/core/math.ts'
import type { Color, Sprite, SpriteLayer } from '../src/core/types.ts'
import { cellColor, frameOffsets, type Raster } from '../src/render/rasterize.ts'

export { lightness }

/** FNV-1a hash of the raster pixels, as 8 hex digits. Use it to detect changes in the output. */
export function rasterHash(raster: Raster): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < raster.data.length; i++) {
    hash ^= raster.data[i]
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

export function isNonDecreasing(values: number[]): boolean {
  return values.every((value, index) => index === 0 || value >= values[index - 1])
}

export function toHex(color: Color): string {
  const byte = (value: number) =>
    Math.round(value * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${byte(color.r)}${byte(color.g)}${byte(color.b)}`
}

/**
 * Mean lightness of the body cells with open space above them, minus the mean lightness of
 * the body cells with open space below them. A positive value means that light comes from above.
 */
export function topMinusBottomLightness(sprite: Sprite): number {
  const filled = (x: number, y: number) => cellAt(sprite.shape, x, y) === 1
  let top = 0
  let topCount = 0
  let bottom = 0
  let bottomCount = 0

  for (const layer of sprite.layers) {
    if (layer.kind !== 'body') {
      continue
    }
    for (const cell of layer.cells) {
      if (cell.role !== 'fill') {
        continue
      }
      const value = lightness(cellColor(sprite, layer, cell))
      if (!filled(cell.x, cell.y - 1)) {
        top += value
        topCount++
      }
      if (!filled(cell.x, cell.y + 1)) {
        bottom += value
        bottomCount++
      }
    }
  }

  if (topCount === 0 || bottomCount === 0) {
    return 0
  }
  return top / topCount - bottom / bottomCount
}

/** Number of drawn cells (outline included) outside a grid of width × height cells. */
export function cellsOutside(layers: SpriteLayer[], width: number, height: number): number {
  let count = 0
  for (const layer of layers) {
    for (const { x, y } of layer.cells) {
      if (x < 0 || y < 0 || x >= width || y >= height) {
        count++
      }
    }
  }
  return count
}

/** The layers made from holes in the body. Some of them are drawn as eyes. */
export function holeLayers(sprite: Sprite): SpriteLayer[] {
  return sprite.layers.filter((layer) => layer.kind === 'hole')
}

/**
 * True when, in one or more frames, a hole or eye layer has a different offset than its parent
 * body layer. Then the eye moves out of its socket.
 */
export function holesDrift(sprite: Sprite, frameCount: number, amplitudeMultiplier: number): boolean {
  for (let frame = 0; frame < frameCount; frame++) {
    const phase = (frame / frameCount) * Math.PI * 2
    const offsets = frameOffsets(sprite.layers, sprite.height, { phase, amplitudeMultiplier })
    const drift = sprite.layers.some(
      (layer, index) => layer.kind === 'hole' && offsets[index] !== offsets[layer.parent],
    )
    if (drift) {
      return true
    }
  }
  return false
}
