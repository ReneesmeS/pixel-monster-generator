import { cellAt, createGrid, setCell } from './grid.ts'
import { clamp } from './math.ts'
import { FractalNoise } from './noise.ts'
import type { SeededRng } from './rng.ts'
import type { Grid } from './types.ts'

/** The overall outline that the body tends to have. `none` fills the whole grid (the original algorithm). */
export type Envelope = 'none' | 'round' | 'tall' | 'wide' | 'top' | 'bottom' | 'diamond'

export const ENVELOPES: Envelope[] = ['none', 'round', 'tall', 'wide', 'top', 'bottom', 'diamond']

export interface ShapeSettings {
  /** 100 makes a mirrored body. Lower values take more of the right half from an independent body. */
  symmetry: number
  /** Chance that a cell of the random fill is filled (0 to 1). */
  density: number
  envelope: Envelope
  /** Number of mirrored random walks. They add limbs and connect parts. */
  limbs: number
  /** Steps of each random walk. */
  limbSteps: number
  /** Chance that a walk keeps its direction. 0 is a random walk, near 1 is a straight line. */
  straightness: number
  /** Steps of cellular-automata smoothing. */
  smoothing: number
}

/** The values of the original algorithm. */
export const CLASSIC_SHAPE: ShapeSettings = {
  symmetry: 100,
  density: 0.52,
  envelope: 'none',
  limbs: 2,
  limbSteps: 100,
  straightness: 0,
  smoothing: 4,
}

const BIRTH_LIMIT = 5
const DEATH_LIMIT = 4

/** How strongly the envelope keeps cells at a position (0 to 1). `u` and `v` go from -1 to 1. */
function envelopeAt(envelope: Envelope, u: number, v: number): number {
  const edge = (distance: number) => clamp((1.12 - distance) / 0.4, 0, 1)
  switch (envelope) {
    case 'none':
      return 1
    case 'round':
      return edge(Math.hypot(u, v))
    case 'tall':
      return edge(Math.hypot(u / 0.65, v))
    case 'wide':
      return edge(Math.hypot(u, v / 0.6))
    case 'top':
      return edge(Math.max(Math.abs(u) / (1 - 0.3 * (v + 1)), Math.abs(v)))
    case 'bottom':
      return edge(Math.max(Math.abs(u) / (0.4 + 0.3 * (v + 1)), Math.abs(v)))
    case 'diamond':
      return edge(Math.abs(u) + Math.abs(v))
  }
}

/** Fill chance of each cell: the density, shaped by the envelope. */
function fillChances(width: number, height: number, settings: ShapeSettings): Float64Array {
  const chances = new Float64Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = ((x + 0.5) / width) * 2 - 1
      const v = ((y + 0.5) / height) * 2 - 1
      chances[y * width + x] = settings.density * envelopeAt(settings.envelope, u, v)
    }
  }
  return chances
}

/**
 * Random fill of the left half, mirrored to the right half. In the two columns next to the
 * center, cells near the vertical center are filled more often, so that the halves connect.
 */
function mirroredFill(grid: Grid, chances: Float64Array, rng: SeededRng): void {
  const { width, height } = grid
  const half = Math.ceil(width * 0.5)
  const center = Math.floor(width * 0.5)
  for (let x = 0; x < half; x++) {
    for (let y = 0; y < height; y++) {
      let filled = rng.chance(chances[y * width + x])
      const toCenter = (Math.abs(y - height * 0.5) * 2.0) / height
      if (x === center - 1 || x === center - 2) {
        if (rng.randfRange(0.0, 0.4) > toCenter) {
          filled = true
        }
      }
      setCell(grid, x, y, filled ? 1 : 0)
      setCell(grid, width - x - 1, y, filled ? 1 : 0)
    }
  }
}

/** A random walk that fills the cells on its path. With `mirrored`, it also fills the mirrored cells. */
function randomWalk(grid: Grid, settings: ShapeSettings, rng: SeededRng, mirrored: boolean): void {
  let x = rng.randi(grid.width)
  let y = rng.randi(grid.height)
  let dx = 0
  let dy = 0
  for (let step = 0; step < settings.limbSteps; step++) {
    setCell(grid, x, y, 1)
    if (mirrored) {
      setCell(grid, grid.width - x - 1, y, 1)
    }
    if (settings.straightness > 0 && (dx !== 0 || dy !== 0) && rng.chance(settings.straightness)) {
      // Keep the direction: the walk makes a straight limb.
    } else {
      dx = rng.randi(3) - 1
      dy = rng.randi(3) - 1
    }
    x += dx
    y += dy
  }
}

/**
 * A second body from its own random stream, made in the same way as the main body. Its right half
 * has the same density as the main body, but different cells. Low symmetry takes cells from it.
 */
function independentBody(
  width: number,
  height: number,
  chances: Float64Array,
  settings: ShapeSettings,
  rng: SeededRng,
): Grid {
  const grid = createGrid(width, height)
  mirroredFill(grid, chances, rng)
  for (let walk = 0; walk < settings.limbs; walk++) {
    randomWalk(grid, settings, rng, true)
  }
  return grid
}

/**
 * Lower symmetry: in regions of the right half (from smooth noise), the cells come from an
 * independent body. Thus one arm can be different, and the body keeps its structure.
 */
function breakSymmetry(grid: Grid, chances: Float64Array, settings: ShapeSettings, rng: SeededRng): void {
  const independent = independentBody(grid.width, grid.height, chances, settings, rng)
  const mask = new FractalNoise()
  mask.seed = rng.randi()
  mask.fractalOctaves = 2
  mask.frequency = 1 / 6
  const threshold = 1 - settings.symmetry / 100
  for (let x = Math.ceil(grid.width * 0.5); x < grid.width; x++) {
    for (let y = 0; y < grid.height; y++) {
      if ((mask.getNoise2D(x, y) + 1) / 2 < threshold) {
        setCell(grid, x, y, cellAt(independent, x, y) ?? 0)
      }
    }
  }
}

/**
 * One step of cellular automata: cells with few neighbors become empty, cells with many become filled.
 * The neighbors are the 8 cells around a cell, inside the grid. Cells are 0 or 1, so a sum counts them.
 */
function smooth(grid: Grid): Grid {
  const { width, height, data } = grid
  const next = { width, height, data: data.slice() }
  for (let y = 0; y < height; y++) {
    const hasUp = y > 0
    const hasDown = y < height - 1
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const hasLeft = x > 0
      const hasRight = x < width - 1
      let neighbors = 0
      if (hasUp) {
        const j = i - width
        neighbors += (hasLeft ? data[j - 1] : 0) + data[j] + (hasRight ? data[j + 1] : 0)
      }
      neighbors += (hasLeft ? data[i - 1] : 0) + (hasRight ? data[i + 1] : 0)
      if (hasDown) {
        const j = i + width
        neighbors += (hasLeft ? data[j - 1] : 0) + data[j] + (hasRight ? data[j + 1] : 0)
      }
      if (data[i] === 1 && neighbors < DEATH_LIMIT) {
        next.data[i] = 0
      } else if (data[i] === 0 && neighbors > BIRTH_LIMIT) {
        next.data[i] = 1
      }
    }
  }
  return next
}

/**
 * The body shape: a mirrored random fill (shaped by the envelope), mirrored random walks, optional
 * asymmetry, then smoothing. `asymmetryRng` is a separate stream, so the symmetric part does not
 * change with the symmetry setting.
 */
export function generateShape(
  width: number,
  height: number,
  settings: ShapeSettings,
  rng: SeededRng,
  asymmetryRng: SeededRng,
): Grid {
  const chances = fillChances(width, height, settings)
  let grid = createGrid(width, height)
  mirroredFill(grid, chances, rng)
  for (let walk = 0; walk < settings.limbs; walk++) {
    randomWalk(grid, settings, rng, true)
  }
  if (settings.symmetry < 100) {
    breakSymmetry(grid, chances, settings, asymmetryRng)
  }
  for (let step = 0; step < settings.smoothing; step++) {
    grid = smooth(grid)
  }
  return grid
}
