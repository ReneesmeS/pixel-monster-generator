import { cellAt, createGrid, setCell } from './grid.ts'
import type { SeededRng } from './rng.ts'
import type { Grid } from './types.ts'

/** Chance that a cell of the random fill is filled. */
const FILL_CHANCE = 0.52
const WALK_COUNT = 2
const WALK_STEPS = 100
const SMOOTHING_STEPS = 4
const BIRTH_LIMIT = 5
const DEATH_LIMIT = 4

/**
 * Random fill of the left half, mirrored to the right half. In the two columns next to the
 * center, cells near the vertical center are filled more often, so that the halves connect.
 */
function randomFill(grid: Grid, rng: SeededRng): void {
  const { width, height } = grid
  const half = Math.ceil(width * 0.5)
  const center = Math.floor(width * 0.5)
  for (let x = 0; x < half; x++) {
    for (let y = 0; y < height; y++) {
      let filled = rng.chance(FILL_CHANCE)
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

/** A random walk that fills the cells on its path, mirrored to the other side. */
function randomWalk(grid: Grid, rng: SeededRng): void {
  let x = rng.randi(grid.width)
  let y = rng.randi(grid.height)
  for (let step = 0; step < WALK_STEPS; step++) {
    setCell(grid, x, y, 1)
    setCell(grid, grid.width - x - 1, y, 1)
    x += rng.randi(3) - 1
    y += rng.randi(3) - 1
  }
}

/** Fill the cells of the right half again at random, with a chance of (100 - symmetry) %. */
function breakSymmetry(grid: Grid, symmetry: number, rng: SeededRng): void {
  for (let x = Math.ceil(grid.width * 0.5); x < grid.width; x++) {
    for (let y = 0; y < grid.height; y++) {
      if (rng.randfRange(0, 100) > symmetry) {
        setCell(grid, x, y, rng.chance(FILL_CHANCE) ? 1 : 0)
      }
    }
  }
}

function countNeighbors(grid: Grid, x: number, y: number): number {
  let count = 0
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      if ((dx !== 0 || dy !== 0) && cellAt(grid, x + dx, y + dy) === 1) {
        count++
      }
    }
  }
  return count
}

/** One step of cellular automata: cells with few neighbors become empty, cells with many become filled. */
function smooth(grid: Grid): Grid {
  const next = { width: grid.width, height: grid.height, data: grid.data.slice() }
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const i = y * grid.width + x
      const neighbors = countNeighbors(grid, x, y)
      if (grid.data[i] === 1 && neighbors < DEATH_LIMIT) {
        next.data[i] = 0
      } else if (grid.data[i] === 0 && neighbors > BIRTH_LIMIT) {
        next.data[i] = 1
      }
    }
  }
  return next
}

/** The body shape: random fill, random walks, optional asymmetry, then smoothing. */
export function generateShape(width: number, height: number, symmetry: number, rng: SeededRng): Grid {
  let grid = createGrid(width, height)
  randomFill(grid, rng)
  for (let walk = 0; walk < WALK_COUNT; walk++) {
    randomWalk(grid, rng)
  }
  breakSymmetry(grid, symmetry, rng)
  for (let step = 0; step < SMOOTHING_STEPS; step++) {
    grid = smooth(grid)
  }
  return grid
}
