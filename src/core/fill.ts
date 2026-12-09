import { cellAt, invertGrid } from './grid.ts'
import { clamp, wrapIndex } from './math.ts'
import { FractalNoise } from './noise.ts'
import type { SeededRng } from './rng.ts'
import type { Color, Grid, SpriteCell } from './types.ts'

/** Connected cells (4 neighbors) of the body or of the empty space, with their outline cells. */
export interface CellGroup {
  cells: SpriteCell[]
  /** For empty space: false when the group touches the edge of the grid (it is not a hole). */
  valid: boolean
}

type Noise = (x: number, y: number) => number

interface FillContext {
  grid: Grid
  isHole: boolean
  palette: Color[]
  colorCount: number
  outline: boolean
  noiseA: Noise
  noiseB: Noise
}

/**
 * Noise values at whole coordinates, each computed only once. The shading reads the same points
 * many times. The noise is a pure function of the coordinates, so the values do not change.
 */
function noiseTable(noise: FractalNoise, maxX: number, maxY: number): Noise {
  const stride = maxX + 3
  const values = new Float64Array(stride * (maxY + 3))
  const known = new Uint8Array(values.length)
  return (x, y) => {
    if (x < -1 || y < -1 || x > maxX + 1 || y > maxY + 1) {
      return noise.getNoise2D(x, y)
    }
    const index = (y + 1) * stride + (x + 1)
    if (!known[index]) {
      values[index] = noise.getNoise2D(x, y)
      known[index] = 1
    }
    return values[index]
  }
}

/** Add the channel differences of two colors to `diff`, one term at a time (the order of the original sum). */
function addColorDiff(diff: number, a: Color, b: Color): number {
  let sum = diff
  sum += Math.abs(a.r - b.r)
  sum += Math.abs(a.g - b.g)
  sum += Math.abs(a.b - b.b)
  return sum
}

function colorAt(colors: Color[], index: number): Color {
  return colors[wrapIndex(index, colors.length)]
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
  right: number | null,
  left: number | null,
  down: number | null,
  up: number | null,
  cells: SpriteCell[],
): number {
  const { isHole, noiseA, noiseB, colorCount, palette } = ctx
  const colX = Math.ceil(Math.abs(x - (ctx.grid.width - 1) * 0.5))
  const center = noiseA(colX, y)
  let n = Math.abs(center) ** 1.5 * 3.0
  // Only holes use the second noise.
  let n2 = isHole ? Math.abs(noiseB(colX, y)) ** 1.5 * 3.0 : 0

  if (!down) {
    if (isHole) n2 -= 0.1
    else n -= 0.45
    n *= 0.8
    if (ctx.outline) cells.push(outlineCell(x, y + 1))
  }
  if (!right) {
    if (isHole) n2 += 0.1
    else n += 0.2
    n *= 1.1
    if (ctx.outline) cells.push(outlineCell(x + 1, y))
  }
  if (!up) {
    if (isHole) n2 += 0.15
    else n += 0.45
    n *= 1.2
    if (ctx.outline) cells.push(outlineCell(x, y - 1))
  }
  if (!left) {
    if (isHole) n2 += 0.1
    else n += 0.2
    n *= 1.1
    if (ctx.outline) cells.push(outlineCell(x - 1, y))
  }

  // Highlight where the noise colors of the neighbors are very different (body palette for all cells).
  const scale = colorCount - 1
  const c0 = colorAt(palette, Math.floor(center * scale))
  let diff = addColorDiff(0, c0, colorAt(palette, Math.floor(noiseA(colX, y - 1) * scale)))
  diff = addColorDiff(diff, c0, colorAt(palette, Math.floor(noiseA(colX, y + 1) * scale)))
  diff = addColorDiff(diff, c0, colorAt(palette, Math.floor(noiseA(colX - 1, y) * scale)))
  diff = addColorDiff(diff, c0, colorAt(palette, Math.floor(noiseA(colX + 1, y) * scale)))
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
  const visit = (filled: number | null, neighbor: number) => {
    if (filled && !checked[neighbor]) {
      stack.push(neighbor)
      checked[neighbor] = 1
    }
  }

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
        const right = cellAt(grid, x + 1, y)
        const left = cellAt(grid, x - 1, y)
        const down = cellAt(grid, x, y + 1)
        const up = cellAt(grid, x, y - 1)
        if (ctx.isHole && (right === null || left === null || down === null || up === null)) {
          group.valid = false
        }

        const shade = shadeCell(ctx, x, y, right, left, down, up, group.cells)
        group.cells.push({ x, y, role: 'fill', shade })

        // The same order as before (right, left, down, up), so the cells keep their order.
        visit(right, index + 1)
        visit(left, index - 1)
        visit(down, index + width)
        visit(up, index - width)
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

  // Both passes read the noise at the same points, so they share the tables.
  const maxX = Math.ceil((shape.width - 1) / 2)
  const maxY = shape.height - 1
  const shared = {
    palette,
    colorCount,
    outline,
    noiseA: noiseTable(noiseA, maxX, maxY),
    noiseB: noiseTable(noiseB, maxX, maxY),
  }
  return {
    bodies: floodFill({ ...shared, grid: shape, isHole: false }),
    holes: floodFill({ ...shared, grid: invertGrid(shape), isHole: true }),
  }
}
