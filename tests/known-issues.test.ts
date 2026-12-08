import { describe, expect, it } from 'vitest'
import { generateColorScheme } from '../src/core/colorSchemeGenerator.ts'
import { generateSprite } from '../src/core/spriteGenerator.ts'
import { rasterizeFrame } from '../src/rasterize.ts'
import {
  cellsOutside,
  holeLayers,
  holesDrift,
  isNonDecreasing,
  luminance,
  topMinusBottomLuminance,
} from '../tools/metrics.ts'
import { APOLLO_BLUE, appPalette, appSprite, BERRY_NEBULA, MODES, seedList } from '../tools/presets.ts'

// Each test states the intended behavior for an open item in docs/review/findings.md.
// The tests fail today, and `issue` (`it.fails`) expects that. When a fix makes a test pass,
// Vitest reports an error. Then move the test to a normal test file, so that it guards the fix.
// To see why each test fails, run: KNOWN_ISSUES=1 npm test
const issue = process.env.KNOWN_ISSUES ? it : it.fails

describe('known issues (expected to fail until fixed)', () => {
  issue('G1: the default palette puts the light on the top edges', () => {
    const lit = seedList(40).filter((seed) => topMinusBottomLuminance(appSprite(seed)) > 0)
    expect(lit.length).toBeGreaterThanOrEqual(38)
  })

  issue('G2: every procedural mode makes a palette that goes from dark to light', () => {
    for (const mode of MODES) {
      for (const seed of seedList(20)) {
        const palette = generateColorScheme(8, appPalette({ mode, seed, custom_palette: undefined }))
        expect(isNonDecreasing(palette.map(luminance))).toBe(true)
      }
    }
  })

  issue('G3: the eye palette is different from the body palette', () => {
    for (const seed of seedList(10)) {
      const sprite = appSprite(seed, {}, { custom_palette: undefined, seed })
      expect(sprite.eyePalette).not.toEqual(sprite.palette)
    }
  })

  issue('G4: a custom palette keeps its dark-to-light order when Colors is not its length', () => {
    const darkToLight = [...BERRY_NEBULA].reverse()
    for (const seed of seedList(10)) {
      const fewer = generateColorScheme(6, appPalette({ seed, custom_palette: darkToLight }))
      const more = generateColorScheme(8, appPalette({ seed, custom_palette: APOLLO_BLUE }))
      expect(isNonDecreasing(fewer.map(luminance))).toBe(true)
      expect(isNonDecreasing(more.map(luminance))).toBe(true)
    }
  })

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

  issue('U3: the number of colors has a maximum', () => {
    const sprite = generateSprite({
      seed: 1,
      size: { x: 16, y: 16 },
      nColors: 1000,
      outline: true,
      symmetry: 100,
      palette: appPalette({ custom_palette: undefined }),
    })
    expect(sprite.palette.length).toBeLessThanOrEqual(32)
  })
})
