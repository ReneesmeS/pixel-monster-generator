/** A square box on the frame grid: top-left corner and size, in pixels. */
export interface Box {
  x: number
  y: number
  size: number
}

/** True when two boxes overlap or touch (a gap of `gap` pixels or less between them). */
export function boxesTouch(a: Box, b: Box, gap = 1): boolean {
  return a.x - gap < b.x + b.size && b.x - gap < a.x + a.size && a.y - gap < b.y + b.size && b.y - gap < a.y + a.size
}

/**
 * The cells where a feature (for example, an eye) can go, with fast box tests. A summed-area
 * table gives the number of area cells in any rectangle in constant time.
 */
export class Area {
  readonly width: number
  readonly height: number
  /** The bounding box of the area cells (inclusive). */
  readonly minX: number
  readonly maxX: number
  readonly minY: number
  readonly maxY: number
  private readonly sums: Int32Array

  /** `mask[y * width + x]` is 1 for a cell of the area. */
  constructor(mask: Uint8Array, width: number, height: number) {
    this.width = width
    this.height = height
    const stride = width + 1
    this.sums = new Int32Array(stride * (height + 1))
    let minX = width
    let maxX = -1
    let minY = height
    let maxY = -1
    for (let y = 0; y < height; y++) {
      let row = 0
      for (let x = 0; x < width; x++) {
        const cell = mask[y * width + x] ? 1 : 0
        row += cell
        this.sums[(y + 1) * stride + x + 1] = this.sums[y * stride + x + 1] + row
        if (cell) {
          minX = Math.min(minX, x)
          maxX = Math.max(maxX, x)
          minY = Math.min(minY, y)
          maxY = Math.max(maxY, y)
        }
      }
    }
    this.minX = minX
    this.maxX = maxX
    this.minY = minY
    this.maxY = maxY
  }

  /** True when the area has no cells. */
  get empty(): boolean {
    return this.maxX < 0
  }

  /** The number of area cells in the rectangle. Cells outside the grid count as 0. */
  count(x: number, y: number, w: number, h: number): number {
    const x0 = Math.max(0, x)
    const y0 = Math.max(0, y)
    const x1 = Math.min(this.width, x + w)
    const y1 = Math.min(this.height, y + h)
    if (x1 <= x0 || y1 <= y0) return 0
    const stride = this.width + 1
    const { sums } = this
    return sums[y1 * stride + x1] - sums[y0 * stride + x1] - sums[y1 * stride + x0] + sums[y0 * stride + x0]
  }

  /** True when every cell of the box, with `margin` more pixels on each side, is in the area. */
  fits(box: Box, margin = 0): boolean {
    return this.fitsRect(box.x, box.y, box.size, box.size, margin)
  }

  /** True when every cell of the w × h rectangle, with `margin` more pixels on each side, is in the area. */
  fitsRect(x: number, y: number, w: number, h: number, margin = 0): boolean {
    const width = w + 2 * margin
    const height = h + 2 * margin
    return this.count(x - margin, y - margin, width, height) === width * height
  }
}
