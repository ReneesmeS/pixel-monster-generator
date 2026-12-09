import { cellAt, invertGrid } from './grid.ts'
import { clamp, floorDivIndexWrap } from './math.ts'
import { FractalNoise } from './noise.ts'
import type { SeededRng } from './rng.ts'
import type { Color, Grid, SpriteCell } from './types.ts'

/** Connected cells (4 neighbors) of the body or of the empty space, with their outline cells. */
export interface CellGroup {
  cells: SpriteCell[]
  /** For empty space: false when the group touches the edge of the grid (it is not a hole). */
  valid: boolean
}

interface FillContext {
  grid: Grid
  isHole: boolean
  palette: Color[]
  colorCount: number
  outline: boolean
  noiseA: FractalNoise
  noiseB: FractalNoise
}

function colorAt(colors: Color[], index: number): Color {
  return colors[floorDivIndexWrap(index, colors.length)]
}

function outlineCell(x: number, y: number): SpriteCell {
  return { x, y, role: 'outline', shade: 0 }
}

/**
 * The palette index (shade) of one cell. Cells at an open edge get lighter (top) or darker
 * (bottom) shades, and the outline cells are added next to those edges.
 */
function shadeCell(
  ctx: FillContext,
  x: number,
  y: number,
  neighbors: { right: number | null; left: number | null; down: number | null; up: number | null },
  cells: SpriteCell[],
): number {
  const { isHole, noiseA, noiseB, colorCount } = ctx
  const colX = Math.ceil(Math.abs(x - (ctx.grid.width - 1) * 0.5))
  let n = Math.abs(noiseA.getNoise2D(colX, y)) ** 1.5 * 3.0
  let n2 = Math.abs(noiseB.getNoise2D(colX, y)) ** 1.5 * 3.0

  if (!neighbors.down) {
    if (isHole) n2 -= 0.1
    else n -= 0.45
    n *= 0.8
    if (ctx.outline) cells.push(outlineCell(x, y + 1))
  }
  if (!neighbors.right) {
    if (isHole) n2 += 0.1
    else n += 0.2
    n *= 1.1
    if (ctx.outline) cells.push(outlineCell(x + 1, y))
  }
  if (!neighbors.up) {
    if (isHole) n2 += 0.15
    else n += 0.45
    n *= 1.2
    if (ctx.outline) cells.push(outlineCell(x, y - 1))
  }
  if (!neighbors.left) {
    if (isHole) n2 += 0.1
    else n += 0.2
    n *= 1.1
    if (ctx.outline) cells.push(outlineCell(x - 1, y))
  }

  // Highlight where the noise colors of the neighbors are very different (body palette for all cells).
  const indexAt = (nx: number, ny: number) => Math.floor(noiseA.getNoise2D(nx, ny) * (colorCount - 1))
  const c0 = colorAt(ctx.palette, indexAt(colX, y))
  let diff = 0
  for (const index of [indexAt(colX, y - 1), indexAt(colX, y + 1), indexAt(colX - 1, y), indexAt(colX + 1, y)]) {
    const other = colorAt(ctx.palette, index)
    // Add one term at a time: the same order as the original sum, so the result is identical.
    diff += Math.abs(c0.r - other.r)
    diff += Math.abs(c0.g - other.g)
    diff += Math.abs(c0.b - other.b)
  }
  if (diff > 2.0) {
    n += 0.3
    n *= 1.5
    n2 += 0.3
    n2 *= 1.5
  }

  return isHole ? Math.floor(clamp(n2, 0, 1) * (colorCount - 1)) : Math.floor(clamp(n, 0, 1) * (colorCount - 1))
}

/** Flood fill of all filled cells of `ctx.grid` into groups. */
function floodFill(ctx: FillContext): CellGroup[] {
  const { grid } = ctx
  const { width, height } = grid
  const checked = new Uint8Array(width * height)
  const groups: CellGroup[] = []
  const stack: number[] = []

  for (let startX = 0; startX < width; startX++) {
    for (let startY = 0; startY < height; startY++) {
      const start = startY * width + startX
      if (checked[start]) {
        continue
      }
      checked[start] = 1
      if (!grid.data[start]) {
        continue
      }

      const group: CellGroup = { cells: [], valid: true }
      stack.push(start)
      for (let index = stack.pop(); index !== undefined; index = stack.pop()) {
        const x = index % width
        const y = (index - x) / width
        const neighbors = {
          right: cellAt(grid, x + 1, y),
          left: cellAt(grid, x - 1, y),
          down: cellAt(grid, x, y + 1),
          up: cellAt(grid, x, y - 1),
        }
        if (ctx.isHole && Object.values(neighbors).includes(null)) {
          group.valid = false
        }

        const shade = shadeCell(ctx, x, y, neighbors, group.cells)
        group.cells.push({ x, y, role: 'fill', shade })

        const next: Array<[number | null, number]> = [
          [neighbors.right, index + 1],
          [neighbors.left, index - 1],
          [neighbors.down, index + width],
          [neighbors.up, index - width],
        ]
        for (const [filled, neighbor] of next) {
          if (filled && !checked[neighbor]) {
            stack.push(neighbor)
            checked[neighbor] = 1
          }
        }
      }
      groups.push(group)
    }
  }
  return groups
}

/**
 * Split the shape into body groups and empty-space groups, and give each cell a shade.
 * The noise seeds come from `rng`.
 */
export function fillShape(
  shape: Grid,
  palette: Color[],
  colorCount: number,
  outline: boolean,
  rng: SeededRng,
): { bodies: CellGroup[]; holes: CellGroup[] } {
  const noiseA = new FractalNoise()
  noiseA.fractalOctaves = 5
  noiseA.frequency = 1.0 / 30.0
  noiseA.fractalGain = 0.4
  noiseA.fractalLacunarity = 3.0

  const noiseB = new FractalNoise()
  noiseB.fractalOctaves = 3
  noiseB.frequency = 1.0 / 40.0
  noiseB.fractalGain = 0.4
  noiseB.fractalLacunarity = 3.0

  noiseA.seed = rng.randi()
  noiseB.seed = rng.randi()

  const shared = { palette, colorCount, outline, noiseA, noiseB }
  return {
    bodies: floodFill({ ...shared, grid: shape, isHole: false }),
    holes: floodFill({ ...shared, grid: invertGrid(shape), isHole: true }),
  }
}
