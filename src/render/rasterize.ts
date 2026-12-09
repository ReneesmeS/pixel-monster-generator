import { isBlinking } from '../core/eyes.ts'
import { clamp } from '../core/math.ts'
import type { Color, Sprite, SpriteCell, SpriteLayer } from '../core/types.ts'

/** RGBA pixels in the same layout as `ImageData`: row-major, 4 bytes per pixel. */
export interface Raster {
  width: number
  height: number
  data: Uint8ClampedArray<ArrayBuffer>
}

export interface FrameOptions {
  /** The number of frames in the animation loop. With it, a blink takes whole frames. */
  frames?: number
  /** Animation phase in radians. Without a phase, the sprite is drawn in its rest pose. */
  phase?: number
  /** Size of the bob animation, as a part of `sprite.maxBob`, from 0 to 1. */
  motion?: number
}

export const DEFAULT_MOTION = 1

export const OUTLINE_COLOR: Color = { r: 0, g: 0, b: 0, a: 1 }

/** A pupil has this part of the brightness of its eye color. */
const PUPIL_SHADE = 0.15

/** The color of one cell. */
export function cellColor(sprite: Sprite, layer: SpriteLayer, cell: SpriteCell): Color {
  if (cell.role === 'outline') {
    return OUTLINE_COLOR
  }
  if (cell.role === 'lid') {
    // A lid covers part of an eye with the body color under it.
    return sprite.palette[cell.shade]
  }
  const palette = layer.kind === 'body' ? sprite.palette : layer.isEye ? sprite.eyePalette : sprite.accentPalette
  const color = palette[cell.shade]
  if (cell.role === 'pupil') {
    return { r: color.r * PUPIL_SHADE, g: color.g * PUPIL_SHADE, b: color.b * PUPIL_SHADE, a: 1 }
  }
  return color
}

/**
 * Vertical offset of each layer in one frame, in whole pixels. Each body layer bobs with its own
 * phase. A hole (or an eye) moves with its parent body layer.
 */
export function frameOffsets(sprite: Sprite, options: FrameOptions = {}): number[] {
  const { phase } = options
  if (phase === undefined) {
    return sprite.layers.map(() => 0)
  }
  const amplitude = clamp(options.motion ?? DEFAULT_MOTION, 0, 1) * sprite.maxBob
  const own = sprite.layers.map((layer) => {
    const offset = Math.round(amplitude * Math.sin(phase + layer.startTime))
    return offset === 0 ? 0 : offset
  })
  return sprite.layers.map((layer, index) => (layer.kind === 'body' ? own[index] : own[layer.parent]))
}

/**
 * Draw one frame of a sprite at one pixel per cell. The raster has the size of the sprite frame.
 * Colors with an alpha below 1 use straight-alpha blending.
 */
export function rasterizeSprite(sprite: Sprite, options: FrameOptions = {}): Raster {
  const { width, height } = sprite
  const data = new Uint8ClampedArray(width * height * 4)
  const offsets = frameOffsets(sprite, options)

  sprite.layers.forEach((layer, index) => {
    // A blinking eye shows its closed cells in the frames of the blink.
    const closed = layer.closedCells && isBlinking(layer.blink, options.phase, options.frames)
    for (const cell of closed ? (layer.closedCells ?? []) : layer.cells) {
      const x = cell.x
      const y = cell.y + offsets[index]
      if (x < 0 || y < 0 || x >= width || y >= height) {
        continue
      }

      const i = (y * width + x) * 4
      const { r, g, b, a } = cellColor(sprite, layer, cell)
      const alpha = Number(a.toFixed(3))
      const sr = Math.round(r * 255)
      const sg = Math.round(g * 255)
      const sb = Math.round(b * 255)

      if (alpha >= 1) {
        data[i] = sr
        data[i + 1] = sg
        data[i + 2] = sb
        data[i + 3] = 255
        continue
      }

      const dstAlpha = data[i + 3] / 255
      const outAlpha = alpha + dstAlpha * (1 - alpha)
      if (outAlpha <= 0) {
        continue
      }
      data[i] = (sr * alpha + data[i] * dstAlpha * (1 - alpha)) / outAlpha
      data[i + 1] = (sg * alpha + data[i + 1] * dstAlpha * (1 - alpha)) / outAlpha
      data[i + 2] = (sb * alpha + data[i + 2] * dstAlpha * (1 - alpha)) / outAlpha
      data[i + 3] = outAlpha * 255
    }
  })

  return { width, height, data }
}
