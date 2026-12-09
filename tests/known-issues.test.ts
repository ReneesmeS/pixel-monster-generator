import { describe, expect, it } from 'vitest'
import { rasterizeFrame } from '../src/rasterize.ts'
import { cellsOutside, holeLayers, holesDrift } from '../tools/metrics.ts'
import { appSprite, seedList } from '../tools/presets.ts'

// Each test states the intended behavior for an open item in docs/review/findings.md.
// The tests fail today, and `issue` (`it.fails`) expects that. When a fix makes a test pass,
// Vitest reports an error. Then move the test to a normal test file, so that it guards the fix.
// To see why each test fails, run: KNOWN_ISSUES=1 npm test
const issue = process.env.KNOWN_ISSUES ? it : it.fails

describe('known issues (expected to fail until fixed)', () => {
  issue('G5: only the pupil of an eye is dark', () => {
    const seed = seedList(200).find((candidate) => appSprite(candidate).layers.some((layer) => layer.isEye))
    expect(seed).toBeDefined()
    const sprite = appSprite(seed as number)
    const raster = rasterizeFrame(sprite.layers, 32, 32, { animate: false, clampLayers: false })
    for (const eye of sprite.layers.filter((layer) => layer.isEye)) {
      const cx = eye.cells.reduce((sum, cell) => sum + cell.position.x, 0) / eye.cells.length
      const cy = eye.cells.reduce((sum, cell) => sum + cell.position.y, 0) / eye.cells.length
      const pupilRadius = Math.sqrt(eye.cells.length) * 0.3
      for (const cell of eye.cells) {
        const { x, y } = cell.position
        if (Math.hypot(x - cx, y - cy) < pupilRadius || x < 0 || y < 0 || x >= 32 || y >= 32) {
          continue
        }
        const red = raster.data[(y * 32 + x) * 4]
        expect(red).toBe(Math.round(cell.color.r * 255))
      }
    }
  })

  issue('G6: the sprite and its outline fit inside the frame', () => {
    for (const seed of seedList(40)) {
      expect(cellsOutside(appSprite(seed).layers, 32, 32)).toBe(0)
    }
  })

  issue('G7: eyes and holes move together with their body layer', () => {
    const withHoles = seedList(60).filter((seed) => holeLayers(appSprite(seed)).length > 0)
    expect(withHoles.length).toBeGreaterThan(10)
    for (const seed of withHoles) {
      expect(holesDrift(appSprite(seed), 32, 16, 0.2)).toBe(false)
    }
  })

  issue('G10: the sprite has the requested size', () => {
    const sprite = appSprite(1, { size: { x: 4, y: 4 } })
    expect(sprite.map.length).toBe(4)
  })
})
