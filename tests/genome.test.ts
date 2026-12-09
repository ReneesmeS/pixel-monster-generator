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

  it('changes nothing else when one setting is locked', () => {
    for (const seed of seedList(50)) {
      const auto = resolveGenes(seed)
      const locked = resolveGenes(seed, { limbs: 7, envelope: 'diamond' })
      expect(locked.limbs).toBe(7)
      expect(locked.envelope).toBe('diamond')
      for (const key of GENE_KEYS.filter((name) => name !== 'limbs' && name !== 'envelope')) {
        expect(locked[key]).toEqual(auto[key])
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

  it('keeps locked values in their ranges', () => {
    expect(sanitizeGene('limbs', 99)).toBe(8)
    expect(sanitizeGene('density', -1)).toBe(0.3)
    expect(sanitizeGene('envelope', 'star')).toBeUndefined()
    expect(sanitizeGene('symmetry', 'abc')).toBeUndefined()
  })
})

describe('eye settings', () => {
  it('gives most monsters placed eyes, with varied counts, styles and arrangements', () => {
    const genes = seedList(400).map((seed) => resolveGenes(seed))
    const share = (test: (gene: (typeof genes)[number]) => boolean) => genes.filter(test).length / genes.length
    expect(share((gene) => gene.eyeStyle !== 'classic' && gene.eyes > 0)).toBeGreaterThan(0.8)
    expect(new Set(genes.map((gene) => gene.eyeStyle)).size).toBe(7)
    expect(new Set(genes.map((gene) => gene.eyeLayout)).size).toBe(3)
    expect(new Set(genes.map((gene) => gene.eyes)).size).toBeGreaterThanOrEqual(8)
    expect(share((gene) => gene.blink === 'on')).toBeGreaterThan(0.5)
  })

  it('uses the eyes from holes and no mouth in the Classic preset', () => {
    expect(genesToSettings(CLASSIC_GENES, base(1)).eyes?.style).toBe('classic')
    expect(genesToSettings(CLASSIC_GENES, base(1)).mouth?.style).toBe('none')
  })

  it('gives most monsters a mouth, with varied styles and sizes', () => {
    const genes = seedList(400).map((seed) => resolveGenes(seed))
    const withMouth = genes.filter((gene) => gene.mouth !== 'none').length / genes.length
    expect(withMouth).toBeGreaterThan(0.78)
    expect(withMouth).toBeLessThan(0.92)
    expect(new Set(genes.map((gene) => gene.mouth)).size).toBe(7)
    expect(new Set(genes.map((gene) => gene.mouthSize))).toEqual(new Set([2, 4, 6, 8]))
  })

  it('changes nothing else when an eye setting is locked', () => {
    for (const seed of seedList(50)) {
      const auto = resolveGenes(seed)
      const locked = resolveGenes(seed, { eyes: 7, eyeStyle: 'glow', mouth: 'fangs' })
      for (const key of GENE_KEYS.filter((name) => name !== 'eyes' && name !== 'eyeStyle' && name !== 'mouth')) {
        expect(locked[key]).toEqual(auto[key])
      }
    }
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
