import type { RenderLayer } from './core/types.ts'

/** RGBA pixels in the same layout as `ImageData`: row-major, 4 bytes per pixel. */
export interface Raster {
  width: number
  height: number
  data: Uint8ClampedArray
}

export interface FrameOptions {
  /** Animation phase in radians. */
  phase?: number
  /** When false, the layers do not bob. */
  animate?: boolean
  /** Scale for the bob amplitude (the "Move Amount" setting). */
  amplitudeMultiplier?: number
  /** Empty cells added on each side of the sprite grid. */
  margin?: number
  /** Clamp each layer separately so that it stays inside the frame (current app behavior). */
  clampLayers?: boolean
}

// Same value as in src/render.ts. In floating point, 1 - 0.85 is 0.15000000000000002, not 0.15.
const EYE_SHADE = Math.max(0, 1 - 0.85)

/**
 * Vertical offset of each layer for one frame, in whole cells.
 * With the default options, this matches drawSpriteFixedGrid in src/render.ts.
 */
export function frameOffsets(layers: RenderLayer[], gridHeight: number, options: FrameOptions = {}): number[] {
  const phase = options.phase ?? 0
  const animate = options.animate ?? true
  const amplitudeMultiplier = options.amplitudeMultiplier ?? 0.5
  const margin = options.margin ?? 0
  const clampLayers = options.clampLayers ?? true
  const frameHeight = Math.max(1, Math.floor(gridHeight)) + margin * 2

  return layers.map((layer) => {
    const amplitude = ((layer.startTime % 5) + 2) * 5
    let offset = animate ? Math.sin(phase + layer.startTime) * amplitude * amplitudeMultiplier : 0

    if (clampLayers && layer.cells.length > 0) {
      let minY = Number.POSITIVE_INFINITY
      let maxY = Number.NEGATIVE_INFINITY
      for (const cell of layer.cells) {
        minY = Math.min(minY, cell.position.y + margin)
        maxY = Math.max(maxY, cell.position.y + margin)
      }
      const minOffset = -minY
      const maxOffset = frameHeight - 1 - maxY
      if (offset < minOffset) {
        offset = minOffset
      } else if (offset > maxOffset) {
        offset = maxOffset
      }
    }

    const rounded = Math.round(offset)
    return rounded === 0 ? 0 : rounded
  })
}

/**
 * Draw one frame at one pixel per cell, without a browser.
 * With the default options, the pixels are the same as drawSpriteFixedGrid with pixelSize 1.
 * Colors with an alpha below 1 use straight-alpha blending and can differ by 1 from a browser canvas.
 */
export function rasterizeFrame(
  layers: RenderLayer[],
  gridWidth: number,
  gridHeight: number,
  options: FrameOptions = {},
): Raster {
  const margin = options.margin ?? 0
  const width = Math.max(1, Math.floor(gridWidth)) + margin * 2
  const height = Math.max(1, Math.floor(gridHeight)) + margin * 2
  const data = new Uint8ClampedArray(width * height * 4)
  const offsets = frameOffsets(layers, gridHeight, options)

  layers.forEach((layer, index) => {
    for (const cell of layer.cells) {
      const x = Math.round(cell.position.x) + margin
      const y = Math.round(cell.position.y + offsets[index]) + margin
      if (x < 0 || y < 0 || x >= width || y >= height) {
        continue
      }

      const i = (y * width + x) * 4
      const { r, g, b, a } = cell.color

      if (layer.isEye) {
        // The canvas renderer paints an opaque, darkened color over the eye cell.
        data[i] = Math.round(r * 255 * EYE_SHADE)
        data[i + 1] = Math.round(g * 255 * EYE_SHADE)
        data[i + 2] = Math.round(b * 255 * EYE_SHADE)
        data[i + 3] = 255
        continue
      }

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
