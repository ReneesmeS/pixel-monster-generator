import type { Grid } from './types.ts'

export function createGrid(width: number, height: number): Grid {
  return { width, height, data: new Uint8Array(width * height) }
}

/** 1 for a filled cell, 0 for an empty cell, null outside the grid. */
export function cellAt(grid: Grid, x: number, y: number): number | null {
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) {
    return null
  }
  return grid.data[y * grid.width + x]
}

/** Set a cell. Positions outside the grid are ignored. */
export function setCell(grid: Grid, x: number, y: number, value: number): void {
  if (x >= 0 && y >= 0 && x < grid.width && y < grid.height) {
    grid.data[y * grid.width + x] = value
  }
}

/** A grid where the filled cells are empty and the empty cells are filled. */
export function invertGrid(grid: Grid): Grid {
  return { width: grid.width, height: grid.height, data: grid.data.map((value) => (value ? 0 : 1)) }
}
