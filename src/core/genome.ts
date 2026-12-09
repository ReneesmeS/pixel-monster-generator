import { EYE_LAYOUTS, EYE_STYLES, type EyeLayout, type EyeStyle, MAX_EYE_SIZE, MAX_EYES } from './eyes.ts'
import { clamp } from './math.ts'
import { MAX_MOUTH_SIZE, MIN_MOUTH_SIZE, MOUTH_STYLES, type MouthStyle } from './mouths.ts'
import { PALETTE_MODES } from './palette.ts'
import { deriveSeed, SeededRng } from './rng.ts'
import { ENVELOPES, type Envelope } from './shape.ts'
import { bodySize } from './sprite.ts'
import { STREAM } from './streams.ts'
import type { PaletteMode, PaletteSettings, SpriteSettings } from './types.ts'

/**
 * The settings that change with each monster. An unlocked setting gets its own value for each
 * monster, from the seed. A locked setting keeps the value that the user set. Each setting has
 * its own random stream, so locking one setting does not change the others.
 */
export interface Genes {
  /** 100 is a mirrored body. */
  symmetry: number
  /** Chance that a cell of the random fill is filled. Higher values make heavier bodies. */
  density: number
  envelope: Envelope
  /** Number of mirrored random walks (limbs). */
  limbs: number
  /** Length of each limb, as a multiple of the average body size. */
  limbLength: number
  /** 0 makes wiggly limbs, near 1 makes straight limbs. */
  straightness: number
  /** Steps of smoothing. Fewer steps make rougher, spikier bodies. */
  smoothing: number
  /** 0 keeps only the largest part (one connected body). 1 keeps many floating parts. */
  parts: number
  colors: number
  mode: PaletteMode
  /** Random hue changes for each color of a procedural palette. */
  jitter: number
  /** The number of eyes (0 to 8). The classic eye style does not use it. */
  eyes: number
  /** The eye diameter in a 32-pixel frame (1 to 6). */
  eyeSize: number
  eyeStyle: EyeStyle
  eyeLayout: EyeLayout
  blink: 'on' | 'off'
  mouth: MouthStyle
  /** The mouth width in a 32-pixel frame (2 to 8). */
  mouthSize: number
}

export type GeneKey = keyof Genes

interface NumberGene {
  kind: 'number'
  min: number
  max: number
  whole?: boolean
  auto: (rng: SeededRng) => number
}

interface ChoiceGene {
  kind: 'choice'
  options: readonly string[]
  auto: (rng: SeededRng) => string
}

/** A value from a list, with weights. */
function weighted<T>(rng: SeededRng, items: Array<[T, number]>): T {
  const total = items.reduce((sum, [, weight]) => sum + weight, 0)
  let pick = rng.nextFloat() * total
  for (const [value, weight] of items) {
    pick -= weight
    if (pick < 0) return value
  }
  return items[items.length - 1][0]
}

/**
 * The range of each setting, and the distribution of its values when it is unlocked. `stream` is fixed for each setting:
 * a new setting gets a new number, so that the values of the existing settings do not change.
 */
export const GENES: Record<GeneKey, (NumberGene | ChoiceGene) & { stream: number }> = {
  symmetry: {
    kind: 'number',
    min: 0,
    max: 100,
    whole: true,
    stream: 1,
    auto: (rng) => (rng.chance(0.75) ? 100 : Math.round(rng.randfRange(55, 95))),
  },
  density: { kind: 'number', min: 0.3, max: 0.7, stream: 2, auto: (rng) => rng.randfRange(0.46, 0.6) },
  envelope: {
    kind: 'choice',
    options: ENVELOPES,
    stream: 3,
    auto: (rng) =>
      weighted(rng, [
        ['none', 30],
        ['round', 15],
        ['tall', 12],
        ['wide', 12],
        ['top', 10],
        ['bottom', 10],
        ['diamond', 11],
      ]),
  },
  limbs: {
    kind: 'number',
    min: 0,
    max: 8,
    whole: true,
    stream: 4,
    auto: (rng) =>
      weighted(rng, [
        [0, 5],
        [1, 15],
        [2, 35],
        [3, 20],
        [4, 15],
        [5, 6],
        [6, 4],
      ]),
  },
  limbLength: { kind: 'number', min: 0.5, max: 6, stream: 5, auto: (rng) => rng.randfRange(1.5, 4.5) },
  straightness: {
    kind: 'number',
    min: 0,
    max: 0.95,
    stream: 6,
    auto: (rng) => (rng.chance(0.5) ? 0 : rng.randfRange(0.5, 0.9)),
  },
  smoothing: {
    kind: 'number',
    min: 0,
    max: 6,
    whole: true,
    stream: 7,
    auto: (rng) =>
      weighted(rng, [
        [2, 15],
        [3, 25],
        [4, 40],
        [5, 20],
      ]),
  },
  parts: {
    kind: 'number',
    min: 0,
    max: 1,
    stream: 8,
    auto: (rng) => (rng.chance(0.4) ? 0 : rng.randfRange(0.5, 0.9)),
  },
  colors: { kind: 'number', min: 2, max: 16, whole: true, stream: 9, auto: (rng) => 5 + rng.randi(6) },
  mode: {
    kind: 'choice',
    options: PALETTE_MODES,
    stream: 10,
    auto: (rng) =>
      weighted(rng, [
        ['random', 45],
        ['classic', 25],
        ['warm', 9],
        ['cool', 9],
        ['pastel', 7],
        ['monochrome', 5],
      ]),
  },
  jitter: {
    kind: 'number',
    min: 0,
    max: 1,
    stream: 11,
    auto: (rng) => (rng.chance(0.6) ? 0 : rng.randfRange(0.05, 0.3)),
  },
  eyes: {
    kind: 'number',
    min: 0,
    max: MAX_EYES,
    whole: true,
    stream: 12,
    auto: (rng) =>
      weighted(rng, [
        [2, 50],
        [1, 15],
        [3, 10],
        [4, 10],
        [5, 4],
        [6, 3],
        [7, 2],
        [8, 1],
        [0, 5],
      ]),
  },
  eyeSize: {
    kind: 'number',
    min: 1,
    max: MAX_EYE_SIZE,
    whole: true,
    stream: 13,
    auto: (rng) =>
      weighted(rng, [
        [2, 25],
        [3, 40],
        [4, 25],
        [5, 10],
      ]),
  },
  eyeStyle: {
    kind: 'choice',
    options: EYE_STYLES,
    stream: 14,
    auto: (rng) =>
      weighted(rng, [
        ['round', 35],
        ['dot', 15],
        ['slit', 10],
        ['glow', 10],
        ['sleepy', 10],
        ['angry', 10],
        ['classic', 10],
      ]),
  },
  eyeLayout: {
    kind: 'choice',
    options: EYE_LAYOUTS,
    stream: 15,
    auto: (rng) =>
      weighted(rng, [
        ['symmetric', 70],
        ['row', 15],
        ['scattered', 15],
      ]),
  },
  blink: {
    kind: 'choice',
    options: ['on', 'off'],
    stream: 16,
    auto: (rng) => (rng.chance(0.6) ? 'on' : 'off'),
  },
  mouth: {
    kind: 'choice',
    options: MOUTH_STYLES,
    stream: 17,
    auto: (rng) =>
      weighted(rng, [
        ['smile', 25],
        ['line', 15],
        ['open', 15],
        ['fangs', 15],
        ['grin', 10],
        ['frown', 5],
        ['none', 15],
      ]),
  },
  mouthSize: {
    kind: 'number',
    min: MIN_MOUTH_SIZE,
    max: MAX_MOUTH_SIZE,
    whole: true,
    stream: 18,
    auto: (rng) =>
      weighted(rng, [
        [4, 40],
        [6, 30],
        [2, 15],
        [8, 15],
      ]),
  },
}

export const GENE_KEYS = Object.keys(GENES) as GeneKey[]

/** The values of the original algorithm (the Classic preset). At 32 × 32 pixels, the limbs have 100 steps. */
export const CLASSIC_GENES: Genes = {
  symmetry: 100,
  density: 0.52,
  envelope: 'none',
  limbs: 2,
  limbLength: 100 / 28,
  straightness: 0,
  smoothing: 4,
  parts: 0.75 / 0.95,
  colors: 8,
  mode: 'classic',
  jitter: 0,
  // The classic eye style uses holes as eyes; the other eye settings do not apply to it.
  eyes: 2,
  eyeSize: 3,
  eyeStyle: 'classic',
  eyeLayout: 'symmetric',
  blink: 'off',
  // The original algorithm has no mouths.
  mouth: 'none',
  mouthSize: 4,
}

/** The locked settings of the Default preset: symmetric monsters that blink. All other settings change with each monster. */
export const DEFAULT_LOCKS: Partial<Genes> = { symmetry: 100, blink: 'on' }

/** A gene value in its valid range. Invalid values give undefined. */
export function sanitizeGene<K extends GeneKey>(key: K, raw: unknown): Genes[K] | undefined {
  const gene = GENES[key]
  if (gene.kind === 'choice') {
    return gene.options.includes(String(raw)) ? (String(raw) as Genes[K]) : undefined
  }
  const value = typeof raw === 'number' ? raw : Number.parseFloat(String(raw))
  if (Number.isNaN(value)) {
    return undefined
  }
  const clamped = clamp(value, gene.min, gene.max)
  return (gene.whole ? Math.round(clamped) : clamped) as Genes[K]
}

/** The genes of one monster: the locked values, and values from the seed for the unlocked settings. */
export function resolveGenes(seed: number, locked: Partial<Genes> = {}): Genes {
  const genes: Partial<Record<GeneKey, unknown>> = {}
  for (const key of GENE_KEYS) {
    const value = locked[key] === undefined ? undefined : sanitizeGene(key, locked[key])
    genes[key] = value ?? GENES[key].auto(new SeededRng(deriveSeed(seed, STREAM.settings + GENES[key].stream)))
  }
  return genes as Genes
}

/** `parts` (0 to 1) as the smallest kept part, as a part of the largest one (1 to 0.05). */
export function minPartSizeFor(parts: number): number {
  // Rounded, so that the Classic value gives exactly 0.25.
  return Math.round((1 - clamp(parts, 0, 1) * 0.95) * 10000) / 10000
}

/** Generator settings for genes. `base` gives the seed, the size, the outline and the palette. */
export function genesToSettings(
  genes: Genes,
  base: { seed: number; width: number; height: number; outline: boolean; palette: PaletteSettings },
): SpriteSettings {
  const body = bodySize(base.width, base.height)
  return {
    seed: base.seed,
    width: base.width,
    height: base.height,
    outline: base.outline,
    colorCount: genes.colors,
    shape: {
      symmetry: genes.symmetry,
      density: genes.density,
      envelope: genes.envelope,
      limbs: genes.limbs,
      limbSteps: Math.round(genes.limbLength * ((body.width + body.height) / 2)),
      straightness: genes.straightness,
      smoothing: genes.smoothing,
    },
    minPartSize: minPartSizeFor(genes.parts),
    eyes: {
      count: genes.eyes,
      size: genes.eyeSize,
      style: genes.eyeStyle,
      layout: genes.eyeLayout,
      blink: genes.blink === 'on',
    },
    mouth: { style: genes.mouth, size: genes.mouthSize },
    palette: { ...base.palette, mode: genes.mode, jitter: genes.jitter },
  }
}
