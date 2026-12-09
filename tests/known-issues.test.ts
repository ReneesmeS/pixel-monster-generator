import { describe, expect, it } from 'vitest'
import { cellColor, rasterizeSprite } from '../src/render/rasterize.ts'
import { cellsOutside, holeLayers, holesDrift } from '../tools/metrics.ts'
import { appSprite, seedList } from '../tools/presets.ts'

// Each test states the intended behavior for an open item in docs/review/findings.md.
// The tests fail today, and `issue` (`it.fails`) expects that. When a fix makes a test pass,
// Vitest reports an error. Then move the test to a normal test file, so that it guards the fix.
// To see why each test fails, run: KNOWN_ISSUES=1 npm test
const issue = process.env.KNOWN_ISSUES ? it : it.fails

describe('known issues (expected to fail until fixed)', () => {
  issue('G5: only the pupil of an eye is dark', () => {
    // Fill cells of eyes that are outside the pupil radius (as in the original algorithm).
    const outsidePupil = (sprite: ReturnType<typeof appSprite>) =>
      sprite.layers
        .filter((layer) => layer.isEye)
        .flatMap((eye) => {
          const cx = eye.cells.reduce((sum, cell) => sum + cell.x, 0) / eye.cells.length
          const cy = eye.cells.reduce((sum, cell) => sum + cell.y, 0) / eye.cells.length
          const radius = Math.sqrt(eye.cells.length) * 0.3
          return eye.cells
            .filter((cell) => cell.role === 'fill' && Math.hypot(cell.x - cx, cell.y - cy) >= radius)
            .map((cell) => ({ eye, cell }))
        })
    const seed = seedList(300).find((candidate) => outsidePupil(appSprite(candidate)).length > 0)
    expect(seed).toBeDefined()
    const sprite = appSprite(seed as number)
    const raster = rasterizeSprite(sprite, { animate: false, clampLayers: false })
    for (const { eye, cell } of outsidePupil(sprite)) {
      const red = raster.data[(cell.y * raster.width + cell.x) * 4]
      expect(red).toBe(Math.round(cellColor(sprite, eye, cell).r * 255))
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
      expect(holesDrift(appSprite(seed), 16, 0.2)).toBe(false)
    }
  })

  issue('G10: the sprite has the requested size', () => {
    const sprite = appSprite(1, { width: 4, height: 4 })
    expect(sprite.width).toBe(4)
  })
})
