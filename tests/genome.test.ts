import { describe, expect, it } from 'vitest'
import {
  CLASSIC_GENES,
  GENE_KEYS,
  GENES,
  genesToSettings,
  minPartSizeFor,
  resolveGenes,
  sanitizeGene,
} from '../src/core/genome.ts'
import { generateMonster, measureQuality } from '../src/core/quality.ts'
import { bodySize, generateSprite } from '../src/core/sprite.ts'
import { appPalette, appSprite, seedList } from '../tools/presets.ts'

const base = (seed: number) => ({ seed, width: 32, height: 32, outline: true, palette: appPalette() })

describe('Auto settings', () => {
  it('gives each monster the same values again, inside the ranges', () => {
    for (const seed of seedList(200)) {
      const genes = resolveGenes(seed)
      expect(resolveGenes(seed)).toEqual(genes)
      for (const key of GENE_KEYS) {
        expect(sanitizeGene(key, genes[key])).toEqual(genes[key])
      }
    }
  })

  it('changes nothing else when one setting is pinned', () => {
    for (const seed of seedList(50)) {
      const auto = resolveGenes(seed)
      const pinned = resolveGenes(seed, { limbs: 7, envelope: 'diamond' })
      expect(pinned.limbs).toBe(7)
      expect(pinned.envelope).toBe('diamond')
      for (const key of GENE_KEYS.filter((name) => name !== 'limbs' && name !== 'envelope')) {
        expect(pinned[key]).toEqual(auto[key])
      }
    }
  })

  it('makes varied values across seeds', () => {
    const genes = seedList(300).map((seed) => resolveGenes(seed))
    const distinct = (key: keyof typeof GENES) => new Set(genes.map((gene) => gene[key])).size
    expect(distinct('envelope')).toBe(GENES.envelope.kind === 'choice' ? GENES.envelope.options.length : 0)
    expect(distinct('limbs')).toBeGreaterThanOrEqual(5)
    expect(distinct('mode')).toBe(GENES.mode.kind === 'choice' ? GENES.mode.options.length : 0)
    const symmetric = genes.filter((gene) => gene.symmetry === 100).length
    expect(symmetric).toBeGreaterThan(150)
    expect(symmetric).toBeLessThan(280)
  })

  it('keeps pinned values in their ranges', () => {
    expect(sanitizeGene('limbs', 99)).toBe(8)
    expect(sanitizeGene('density', -1)).toBe(0.3)
    expect(sanitizeGene('envelope', 'star')).toBeUndefined()
    expect(sanitizeGene('symmetry', 'abc')).toBeUndefined()
  })
})

describe('Classic preset', () => {
  it('makes the same sprites as the original algorithm', () => {
    expect(minPartSizeFor(CLASSIC_GENES.parts)).toBe(0.25)
    for (const seed of seedList(20)) {
      expect(generateSprite(genesToSettings(CLASSIC_GENES, base(seed)))).toEqual(appSprite(seed))
    }
  })
})

describe('quality filter', () => {
  it('gives the same monster for the same seed', () => {
    const settings = genesToSettings(resolveGenes(5), base(5))
    expect(generateMonster(settings)).toEqual(generateMonster(settings))
  })

  it('measures the same body cells as the layers of the sprite', () => {
    const body = bodySize(32, 32)
    const area = body.width * body.height
    for (const seed of seedList(60)) {
      const settings = genesToSettings(resolveGenes(seed), base(seed))
      const sprite = generateSprite(settings)
      const sizes = sprite.layers
        .filter((layer) => layer.kind === 'body')
        .map((layer) => layer.cells.filter((cell) => cell.role === 'fill').length)
      const quality = measureQuality(sprite.shape, settings.minPartSize)
      expect(quality.fill).toBeCloseTo(sizes.reduce((sum, size) => sum + size, 0) / area, 12)
      expect(quality.largestPart).toBeCloseTo(Math.max(...sizes) / area, 12)
    }
  })

  it('makes almost every Auto monster fit the quality limits', () => {
    const results = seedList(100).map((seed) => generateMonster(genesToSettings(resolveGenes(seed), base(seed))))
    const good = results.filter(({ quality }) => quality.penalty === 0).length
    expect(good).toBeGreaterThanOrEqual(95)
  })

  it('does not change the palette when it tries again', () => {
    for (const seed of seedList(30)) {
      const settings = genesToSettings(resolveGenes(seed), {
        ...base(seed),
        palette: appPalette({ customColors: undefined, seed }),
      })
      const { sprite } = generateMonster(settings)
      expect(sprite.palette).toEqual(generateSprite(settings).palette)
    }
  })
})
