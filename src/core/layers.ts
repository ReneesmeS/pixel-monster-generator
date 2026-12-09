import type { CellGroup } from './fill.ts'
import type { SpriteCell, SpriteLayer } from './types.ts'

/** Body groups smaller than this part of the largest group are dropped. */
const MIN_GROUP_RATIO = 0.25

/** The number of body (or hole) cells of a group. Outline cells do not count, so the Outline setting does not change the layers. */
function fillCount(group: CellGroup): number {
  return group.cells.reduce((count, cell) => count + (cell.role === 'fill' ? 1 : 0), 0)
}

function positionKey(x: number, y: number): number {
  return (x + 2) * 65536 + (y + 2)
}

/** True when a cell of `a` is next to (4 neighbors) a cell of `b`. Outline cells count. */
function touches(a: SpriteCell[], b: SpriteCell[]): boolean {
  const positions = new Set(b.map((cell) => positionKey(cell.x, cell.y)))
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
 * - Body groups smaller than 25 % of the largest group are dropped.
 * - A hole becomes a layer only when it touches a kept body layer. That layer is its parent.
 * - Some holes become eyes.
 */
export function buildLayers(bodies: CellGroup[], holes: CellGroup[]): SpriteLayer[] {
  const bodySizes = bodies.map(fillCount)
  const largest = Math.max(0, ...bodySizes)
  const layers: SpriteLayer[] = []
  // Start times of the kept body layers. A hole can change them for the holes after it.
  const bodyStartTimes: number[] = []

  for (let i = bodies.length - 1; i >= 0; i--) {
    const startTime = bodySizes[i] + bodies.length
    if (bodySizes[i] >= largest * MIN_GROUP_RATIO) {
      layers.push({ kind: 'body', isEye: false, parent: -1, startTime, cells: bodies[i].cells })
      bodyStartTimes.push(startTime)
    }
  }

  const bodyCount = layers.length
  for (const hole of holes) {
    if (!hole.valid) {
      continue
    }
    let parent = -1
    let startTime = 0
    for (let k = 0; k < bodyCount; k++) {
      if (!touches(hole.cells, layers[k].cells)) {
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
      const isEye = (fillCount(hole) + holes.length) % 5 >= 3
      layers.push({ kind: 'hole', isEye, parent, startTime, cells: hole.cells })
    }
  }

  return layers
}
