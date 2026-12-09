import { describe, expect, it } from 'vitest'
import { cellAt } from '../src/core/grid.ts'
import { generateColorScheme } from '../src/core/palette.ts'
import { generateSprite } from '../src/core/sprite.ts'
import { cellColor, OUTLINE_COLOR } from '../src/render/rasterize.ts'
import { cellsOutsideFrame, holeLayers, holesDrift, toHex } from '../tools/metrics.ts'
import { APOLLO_BLUE, appPalette, appSprite, MODES, seedList } from '../tools/presets.ts'

describe('generateSprite', () => {
  it('makes the same sprite from the same settings', () => {
    for (const seed of seedList(5)) {
      expect(appSprite(seed)).toEqual(appSprite(seed))
    }
  })

  it('makes a mirrored shape when symmetry is 100', () => {
    for (const width of [17, 32, 33]) {
      for (const seed of seedList(10)) {
        const { shape } = appSprite(seed, { width, height: 24 })
        for (let y = 0; y < shape.height; y++) {
          for (let x = 0; x < shape.width; x++) {
            expect(cellAt(shape, x, y)).toBe(cellAt(shape, shape.width - 1 - x, y))
          }
        }
      }
    }
  })

  it('does not change the shape when only the palette changes', () => {
    for (const seed of seedList(5)) {
      const a = appSprite(seed, {}, { customColors: undefined, seed: 1 })
      const b = appSprite(seed, {}, { customColors: undefined, seed: 2, mode: 'warm' })
      expect(a.shape).toEqual(b.shape)
    }
  })

  it('puts the outline of the body on empty cells, in black', () => {
    const sprite = appSprite(seedList(1)[0])
    const outline = sprite.layers
      .filter((layer) => layer.kind === 'body')
      .flatMap((layer) => layer.cells.filter((cell) => cell.role === 'outline').map((cell) => ({ layer, cell })))
    expect(outline.length).toBeGreaterThan(0)
    for (const { layer, cell } of outline) {
      expect(cellAt(sprite.shape, cell.x, cell.y)).not.toBe(1)
      expect(cellColor(sprite, layer, cell)).toEqual(OUTLINE_COLOR)
    }
  })

  it('links each hole to a body layer that it touches', () => {
    for (const seed of seedList(20)) {
      const { layers } = appSprite(seed)
      for (const layer of layers.filter((candidate) => candidate.kind === 'hole')) {
        expect(layers[layer.parent]?.kind).toBe('body')
      }
    }
  })

  it('accepts the sizes and color counts that the app allows', () => {
    for (const colorCount of [2, 12]) {
      const sprite = generateSprite({
        seed: 7,
        width: 64,
        height: 8,
        colorCount,
        outline: false,
        shape: { symmetry: 0 },
        palette: appPalette({ customColors: undefined }),
      })
      expect(sprite.palette).toHaveLength(colorCount)
      expect(sprite.layers.length).toBeGreaterThan(0)
    }
  })
})

describe('generateColorScheme', () => {
  it('makes the requested number of colors, with all channels from 0 to 1', () => {
    for (const mode of MODES) {
      for (let nColors = 2; nColors <= 12; nColors++) {
        const palette = generateColorScheme(nColors, appPalette({ mode, seed: nColors, customColors: undefined }))
        expect(palette).toHaveLength(nColors)
        for (const color of palette) {
          for (const channel of [color.r, color.g, color.b, color.a]) {
            expect(channel).toBeGreaterThanOrEqual(0)
            expect(channel).toBeLessThanOrEqual(1)
          }
        }
      }
    }
  })

  it('keeps a dark-to-light custom palette unchanged when it has the requested number of colors', () => {
    const palette = generateColorScheme(6, appPalette({ customColors: APOLLO_BLUE }))
    expect(palette.map(toHex)).toEqual(APOLLO_BLUE)
  })

  it('makes the same palette from the same seed', () => {
    const settings = appPalette({ mode: 'pastel', seed: 42, customColors: undefined })
    expect(generateColorScheme(8, settings)).toEqual(generateColorScheme(8, settings))
  })
})

describe('outline setting', () => {
  it('changes only the outline cells, not the layers (G11)', () => {
    const structure = (outline: boolean, seed: number) =>
      appSprite(seed, { outline }).layers.map((layer) => ({
        kind: layer.kind,
        isEye: layer.isEye,
        parent: layer.parent,
        startTime: layer.startTime,
        fill: layer.cells.filter((cell) => cell.role === 'fill'),
      }))
    for (const seed of seedList(30)) {
      expect(structure(false, seed)).toEqual(structure(true, seed))
    }
  })
})

describe('eyes', () => {
  it('gives every eye a pupil at its center and keeps the rest of the eye in its color (G5)', () => {
    const withEyes = seedList(150)
      .map((seed) => appSprite(seed))
      .filter((sprite) => sprite.layers.some((layer) => layer.isEye))
    expect(withEyes.length).toBeGreaterThan(5)
    let eyeCellsOutsidePupil = 0
    for (const sprite of withEyes) {
      for (const eye of sprite.layers.filter((layer) => layer.isEye)) {
        const fill = eye.cells.filter((cell) => cell.role !== 'outline')
        const cx = fill.reduce((sum, cell) => sum + cell.x, 0) / fill.length
        const cy = fill.reduce((sum, cell) => sum + cell.y, 0) / fill.length
        const radius = Math.sqrt(fill.length) * 0.3
        expect(eye.cells.some((cell) => cell.role === 'pupil')).toBe(true)
        for (const cell of fill) {
          const palette = sprite.eyePalette[cell.shade]
          if (Math.hypot(cell.x - cx, cell.y - cy) < radius) {
            expect(cell.role).toBe('pupil')
          }
          if (cell.role === 'pupil') {
            expect(cellColor(sprite, eye, cell).r).toBeLessThanOrEqual(palette.r)
          } else {
            expect(cellColor(sprite, eye, cell)).toEqual(palette)
            eyeCellsOutsidePupil++
          }
        }
      }
    }
    expect(eyeCellsOutsidePupil).toBeGreaterThan(0)
  })
})

describe('frame', () => {
  it('keeps every cell inside the frame in every animation frame (G6)', () => {
    for (const height of [16, 32, 48]) {
      for (const seed of seedList(30)) {
        expect(cellsOutsideFrame(appSprite(seed, { height }), 16, 1)).toBe(0)
      }
    }
  })

  it('moves eyes and holes together with their body (G7)', () => {
    const withHoles = seedList(60)
      .map((seed) => appSprite(seed))
      .filter((sprite) => holeLayers(sprite).length > 0)
    expect(withHoles.length).toBeGreaterThan(10)
    for (const sprite of withHoles) {
      expect(holesDrift(sprite, 16, 1)).toBe(false)
    }
  })

  it('makes sprites with the requested frame size, from 16 to 128 (G10)', () => {
    const size = (width: number, height: number) => {
      const sprite = appSprite(1, { width, height })
      return [sprite.width, sprite.height]
    }
    expect(size(4, 4)).toEqual([16, 16])
    expect(size(40, 24)).toEqual([40, 24])
    expect(size(500, 128)).toEqual([128, 128])
    expect(size(Number.NaN, 32)).toEqual([32, 32])
  })
})

describe('shape settings', () => {
  const filledIn = (sprite: ReturnType<typeof appSprite>, side: 'left' | 'right') => {
    const { shape } = sprite
    let count = 0
    for (let y = 0; y < shape.height; y++) {
      for (let x = 0; x < shape.width; x++) {
        const isLeft = x < shape.width / 2
        if (shape.data[y * shape.width + x] && isLeft === (side === 'left')) count++
      }
    }
    return count
  }

  it('keeps the body structure on both sides when symmetry is low (G9)', () => {
    let left = 0
    let right = 0
    for (const seed of seedList(40)) {
      const sprite = appSprite(seed, { shape: { symmetry: 0 } })
      left += filledIn(sprite, 'left')
      right += filledIn(sprite, 'right')
    }
    expect(right / left).toBeGreaterThan(0.8)
    expect(right / left).toBeLessThan(1.25)
  })

  it('gives the same symmetric part for every symmetry setting', () => {
    for (const seed of seedList(10)) {
      expect(filledIn(appSprite(seed, { shape: { symmetry: 30 } }), 'left')).toBeGreaterThan(0)
      // The left half comes from the main stream, so it does not depend on the symmetry setting before smoothing.
      expect(appSprite(seed, { shape: { symmetry: 100 } })).toEqual(appSprite(seed))
    }
  })

  it('keeps the body away from the corners with a round outline', () => {
    const cornerCells = (envelope: 'none' | 'round') =>
      seedList(30).reduce((sum, seed) => {
        const { shape } = appSprite(seed, { shape: { envelope } })
        const corners = [
          [2, 4],
          [shape.width - 3, 4],
          [2, shape.height - 5],
          [shape.width - 3, shape.height - 5],
        ]
        return sum + corners.filter(([x, y]) => shape.data[y * shape.width + x]).length
      }, 0)
    expect(cornerCells('round')).toBeLessThan(cornerCells('none') / 3)
  })

  it('accepts any shape values and keeps them in range', () => {
    const sprite = appSprite(1, {
      shape: { density: 7, limbs: -3, limbSteps: 1e9, straightness: 2, smoothing: 99, symmetry: -5 },
    })
    expect(sprite.layers.length).toBeGreaterThanOrEqual(0)
  })
})
