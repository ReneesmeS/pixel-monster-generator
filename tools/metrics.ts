import type { Color, RenderLayer, SpriteResult } from '../src/core/types.ts'
import { frameOffsets, type Raster } from '../src/rasterize.ts'

/** FNV-1a hash of the raster pixels, as 8 hex digits. Use it to detect changes in the output. */
export function rasterHash(raster: Raster): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < raster.data.length; i++) {
    hash ^= raster.data[i]
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/** Luminance from the sRGB values without linearization. This is sufficient to compare colors. */
export function luminance(color: Color): number {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b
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
 * Mean luminance of the body cells with open space above them, minus the mean luminance of
 * the body cells with open space below them. A positive value means that light comes from above.
 */
export function topMinusBottomLuminance(sprite: SpriteResult): number {
  const map = sprite.map
  const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < map.length && y < map[x].length && map[x][y]
  let top = 0
  let topCount = 0
  let bottom = 0
  let bottomCount = 0

  for (const group of sprite.groups) {
    for (const cell of group.arr) {
      const { x, y } = cell.position
      if (!filled(x, y)) {
        continue // outline cell
      }
      if (!filled(x, y - 1)) {
        top += luminance(cell.color)
        topCount++
      }
      if (!filled(x, y + 1)) {
        bottom += luminance(cell.color)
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
export function cellsOutside(layers: RenderLayer[], width: number, height: number): number {
  let count = 0
  for (const layer of layers) {
    for (const { position } of layer.cells) {
      if (position.x < 0 || position.y < 0 || position.x >= width || position.y >= height) {
        count++
      }
    }
  }
  return count
}

/** The layers made from holes in the body. Some of them are drawn as eyes. */
export function holeLayers(sprite: SpriteResult): RenderLayer[] {
  const holeCells = new Set(sprite.negativeGroups.map((group) => group.arr))
  return sprite.layers.filter((layer) => holeCells.has(layer.cells))
}

/**
 * True when, in one or more frames, a hole or eye layer has a different offset than all of the
 * body layers that it belongs to (same start time). Then the eye moves out of its socket.
 */
export function holesDrift(
  sprite: SpriteResult,
  height: number,
  frameCount: number,
  amplitudeMultiplier: number,
): boolean {
  const holes = new Set(holeLayers(sprite))
  const pairs: Array<{ hole: number; parents: number[] }> = []
  sprite.layers.forEach((layer, index) => {
    if (!holes.has(layer)) {
      return
    }
    const parents = sprite.layers
      .map((other, otherIndex) => ({ other, otherIndex }))
      .filter(({ other }) => !holes.has(other) && other.startTime === layer.startTime)
      .map(({ otherIndex }) => otherIndex)
    if (parents.length > 0) {
      pairs.push({ hole: index, parents })
    }
  })

  for (let frame = 0; frame < frameCount; frame++) {
    const phase = (frame / frameCount) * Math.PI * 2
    const offsets = frameOffsets(sprite.layers, height, { phase, amplitudeMultiplier })
    for (const { hole, parents } of pairs) {
      if (!parents.some((parent) => offsets[parent] === offsets[hole])) {
        return true
      }
    }
  }
  return false
}
