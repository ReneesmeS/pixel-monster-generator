import type { CellGroup } from './fill.ts'
import type { SpriteCell, SpriteLayer } from './types.ts'

/** Body groups smaller than this part of the largest group are dropped (original algorithm). */
export const DEFAULT_MIN_PART_SIZE = 0.25

/** The pupil is the part of an eye within sqrt(size) * PUPIL_RATIO of its center (original algorithm). */
const PUPIL_RATIO = 0.3

/** The number of body (or hole) cells of a group. Outline cells do not count, so the Outline setting does not change the layers. */
function fillCount(group: CellGroup): number {
  return group.cells.reduce((count, cell) => count + (cell.role === 'fill' ? 1 : 0), 0)
}

/**
 * Mark the fill cells near the center of an eye as its pupil. When no cell is that near
 * (for example, an eye of two cells), the cell nearest to the center becomes the pupil.
 */
function withPupil(cells: SpriteCell[]): SpriteCell[] {
  const fill = cells.filter((cell) => cell.role === 'fill')
  const cx = fill.reduce((sum, cell) => sum + cell.x, 0) / fill.length
  const cy = fill.reduce((sum, cell) => sum + cell.y, 0) / fill.length
  const radius = Math.sqrt(fill.length) * PUPIL_RATIO
  const distance = (cell: SpriteCell) => Math.hypot(cell.x - cx, cell.y - cy)
  const nearest = fill.reduce((best, cell) => (distance(cell) < distance(best) ? cell : best), fill[0])
  const isPupil = (cell: SpriteCell) => distance(cell) < radius || (distance(nearest) >= radius && cell === nearest)
  return cells.map((cell) => (cell.role === 'fill' && isPupil(cell) ? { ...cell, role: 'pupil' } : cell))
}

function positionKey(x: number, y: number): number {
  return (x + 2) * 65536 + (y + 2)
}

function positionsOf(cells: SpriteCell[]): Set<number> {
  return new Set(cells.map((cell) => positionKey(cell.x, cell.y)))
}

/** True when a cell of `a` is next to (4 neighbors) a position in `positions`. Outline cells count. */
function touches(a: SpriteCell[], positions: Set<number>): boolean {
  return a.some(
    ({ x, y }) =>
      positions.has(positionKey(x + 1, y)) ||
      positions.has(positionKey(x - 1, y)) ||
      positions.has(positionKey(x, y + 1)) ||
      positions.has(positionKey(x, y - 1)),
  )
}

/**
 * Turn the groups into drawing layers, with the rules of the original algorithm:
 * - Body groups smaller than `minPartSize` (25 % in the original) of the largest group are dropped.
 * - A hole becomes a layer only when it touches a kept body layer. That layer is its parent.
 * - With `holeEyes`, some holes become eyes. The center of an eye is its pupil.
 */
export function buildLayers(
  bodies: CellGroup[],
  holes: CellGroup[],
  minPartSize = DEFAULT_MIN_PART_SIZE,
  holeEyes = true,
): SpriteLayer[] {
  const bodySizes = bodies.map(fillCount)
  const largest = Math.max(0, ...bodySizes)
  const layers: SpriteLayer[] = []
  // Start times of the kept body layers. A hole can change them for the holes after it.
  const bodyStartTimes: number[] = []

  for (let i = bodies.length - 1; i >= 0; i--) {
    const startTime = bodySizes[i] + bodies.length
    if (bodySizes[i] >= largest * minPartSize) {
      layers.push({ kind: 'body', isEye: false, parent: -1, startTime, cells: bodies[i].cells })
      bodyStartTimes.push(startTime)
    }
  }

  const bodyCount = layers.length
  const bodyPositions = layers.map((layer) => positionsOf(layer.cells))
  for (const hole of holes) {
    if (!hole.valid) {
      continue
    }
    let parent = -1
    let startTime = 0
    for (let k = 0; k < bodyCount; k++) {
      if (!touches(hole.cells, bodyPositions[k])) {
        continue
      }
      if (parent < 0) {
        parent = k
        startTime = bodyStartTimes[k]
      } else {
        bodyStartTimes[k] = startTime
      }
    }
    if (parent >= 0) {
      const isEye = holeEyes && (fillCount(hole) + holes.length) % 5 >= 3
      layers.push({ kind: 'hole', isEye, parent, startTime, cells: isEye ? withPupil(hole.cells) : hole.cells })
    }
  }

  return layers
}
