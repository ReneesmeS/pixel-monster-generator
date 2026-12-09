import { CLASSIC_GENES, GENES, type GeneKey } from '../core/genome.ts'
import { DEFAULT_FRAME_SIZE, MAX_FRAME_SIZE, MIN_FRAME_SIZE } from '../core/sprite.ts'
import { DEFAULT_MOTION } from '../render/rasterize.ts'

/** The settings that the controls panel shows, in this order. Each setting is defined once, here. */

export type ParamGroup = 'shape' | 'body' | 'face' | 'colors' | 'animation'

/** Number settings that are not Auto settings. */
export type NumberKey =
  | 'width'
  | 'height'
  | 'hueShift'
  | 'saturation'
  | 'brightness'
  | 'contrast'
  | 'frames'
  | 'motion'
  | 'fps'
  | 'startFrame'
export type ToggleKey = 'outline' | 'animate'
export type ChoiceKey = 'direction'

interface ParamBase {
  label: string
  group: ParamGroup
  hint?: string
  /** Only for procedural palettes. The panel disables it for a fixed palette. */
  proceduralOnly?: boolean
  /** Only for placed eyes. The panel disables it for the classic eye style (eyes from holes). */
  placedEyesOnly?: boolean
  /** Only for a mouth. The panel disables it when the mouth is none. */
  mouthOnly?: boolean
}

export interface NumberParam extends ParamBase {
  kind: 'number'
  key: NumberKey | GeneKey
  min: number
  max: number
  step: number
  default: number
  /** A slider instead of a number field. */
  slider?: boolean
  /** An Auto setting: each monster gets its own value until the user pins one. */
  gene?: boolean
}

export interface ToggleParam extends ParamBase {
  kind: 'toggle'
  key: ToggleKey
  default: boolean
}

export interface ChoiceParam extends ParamBase {
  kind: 'choice'
  key: ChoiceKey | GeneKey
  options: Array<{ value: string; label: string }>
  default: string
  gene?: boolean
}

export type Param = NumberParam | ToggleParam | ChoiceParam

/** True when the system setting asks for less motion. Outside a browser, false. */
function prefersReducedMotion(): boolean {
  const scope = globalThis as { matchMedia?: (query: string) => { matches: boolean } }
  return typeof scope.matchMedia === 'function' && scope.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** A number setting for an Auto setting: the range comes from the generator. */
function geneNumber(
  key: GeneKey,
  label: string,
  group: ParamGroup,
  step: number,
  extra: Partial<NumberParam> = {},
): NumberParam {
  const gene = GENES[key]
  if (gene.kind !== 'number') throw new Error(`${key} is not a number setting`)
  return {
    kind: 'number',
    key,
    label,
    group,
    min: gene.min,
    max: gene.max,
    step,
    default: Number(CLASSIC_GENES[key]),
    slider: true,
    gene: true,
    ...extra,
  }
}

export const PARAMS: Param[] = [
  {
    kind: 'number',
    key: 'width',
    label: 'Width',
    group: 'shape',
    min: MIN_FRAME_SIZE,
    max: MAX_FRAME_SIZE,
    step: 1,
    default: DEFAULT_FRAME_SIZE,
  },
  {
    kind: 'number',
    key: 'height',
    label: 'Height',
    group: 'shape',
    min: MIN_FRAME_SIZE,
    max: MAX_FRAME_SIZE,
    step: 1,
    default: DEFAULT_FRAME_SIZE,
  },
  { kind: 'toggle', key: 'outline', label: 'Outline', group: 'shape', default: true },

  {
    kind: 'choice',
    key: 'envelope',
    label: 'Body shape',
    group: 'body',
    gene: true,
    default: 'none',
    options: [
      { value: 'none', label: 'Free (classic)' },
      { value: 'round', label: 'Round' },
      { value: 'tall', label: 'Tall' },
      { value: 'wide', label: 'Wide' },
      { value: 'top', label: 'Top-heavy' },
      { value: 'bottom', label: 'Bottom-heavy' },
      { value: 'diamond', label: 'Diamond' },
    ],
  },
  geneNumber('symmetry', 'Symmetry', 'body', 1),
  geneNumber('density', 'Density', 'body', 0.01, { hint: 'Higher values make heavier bodies.' }),
  geneNumber('limbs', 'Limbs', 'body', 1),
  geneNumber('limbLength', 'Limb length', 'body', 0.1),
  geneNumber('straightness', 'Straight limbs', 'body', 0.05),
  geneNumber('smoothing', 'Smoothing', 'body', 1, { hint: 'Fewer steps make rougher, spikier bodies.' }),
  geneNumber('parts', 'Floating parts', 'body', 0.05, { hint: '0 keeps one connected body.' }),

  geneNumber('eyes', 'Eyes', 'face', 1, {
    placedEyesOnly: true,
    hint: 'When the eyes do not fit, the monster gets smaller or fewer eyes.',
  }),
  geneNumber('eyeSize', 'Eye size', 'face', 1, { placedEyesOnly: true, hint: 'Pixels in a 32-pixel sprite.' }),
  {
    kind: 'choice',
    key: 'eyeStyle',
    label: 'Eye style',
    group: 'face',
    gene: true,
    default: 'classic',
    hint: 'Classic uses holes in the body as eyes, as the original algorithm does.',
    options: [
      { value: 'round', label: 'Round' },
      { value: 'dot', label: 'Dot' },
      { value: 'slit', label: 'Slit' },
      { value: 'glow', label: 'Glow' },
      { value: 'sleepy', label: 'Sleepy' },
      { value: 'angry', label: 'Angry' },
      { value: 'classic', label: 'Classic (holes)' },
    ],
  },
  {
    kind: 'choice',
    key: 'eyeLayout',
    label: 'Arrangement',
    group: 'face',
    gene: true,
    placedEyesOnly: true,
    default: 'symmetric',
    options: [
      { value: 'symmetric', label: 'Symmetric' },
      { value: 'row', label: 'Row' },
      { value: 'scattered', label: 'Scattered' },
    ],
  },
  {
    kind: 'choice',
    key: 'blink',
    label: 'Blink',
    group: 'face',
    gene: true,
    placedEyesOnly: true,
    default: 'off',
    options: [
      { value: 'on', label: 'On' },
      { value: 'off', label: 'Off' },
    ],
  },
  {
    kind: 'choice',
    key: 'mouth',
    label: 'Mouth',
    group: 'face',
    gene: true,
    default: 'none',
    options: [
      { value: 'none', label: 'None' },
      { value: 'line', label: 'Line' },
      { value: 'smile', label: 'Smile' },
      { value: 'frown', label: 'Frown' },
      { value: 'open', label: 'Open' },
      { value: 'fangs', label: 'Fangs' },
      { value: 'grin', label: 'Grin' },
    ],
  },
  geneNumber('mouthSize', 'Mouth size', 'face', 1, {
    mouthOnly: true,
    hint: 'Width in pixels in a 32-pixel sprite. When the mouth does not fit, it is smaller or next to the center.',
  }),

  geneNumber('colors', 'Colors', 'colors', 1, { slider: false }),
  {
    kind: 'choice',
    key: 'mode',
    label: 'Mode',
    group: 'colors',
    gene: true,
    proceduralOnly: true,
    default: 'classic',
    options: [
      { value: 'random', label: 'Random' },
      { value: 'classic', label: 'Classic' },
      { value: 'warm', label: 'Warm' },
      { value: 'cool', label: 'Cool' },
      { value: 'pastel', label: 'Pastel' },
      { value: 'monochrome', label: 'Monochrome' },
    ],
  },
  geneNumber('jitter', 'Jitter', 'colors', 0.05, { proceduralOnly: true, hint: 'Random hue changes for each color.' }),
  {
    kind: 'number',
    key: 'hueShift',
    label: 'Hue shift',
    group: 'colors',
    min: -0.5,
    max: 0.5,
    step: 0.01,
    default: 0,
    slider: true,
  },
  {
    kind: 'number',
    key: 'saturation',
    label: 'Saturation',
    group: 'colors',
    min: 0,
    max: 2,
    step: 0.05,
    default: 1,
    slider: true,
  },
  {
    kind: 'number',
    key: 'brightness',
    label: 'Brightness',
    group: 'colors',
    min: -0.5,
    max: 0.5,
    step: 0.05,
    default: 0,
    slider: true,
  },
  {
    kind: 'number',
    key: 'contrast',
    label: 'Contrast',
    group: 'colors',
    min: -0.5,
    max: 0.5,
    step: 0.05,
    default: 0,
    slider: true,
  },

  {
    kind: 'toggle',
    key: 'animate',
    label: 'Animate',
    group: 'animation',
    // When the system asks for less motion, the preview starts still.
    default: !prefersReducedMotion(),
  },
  { kind: 'number', key: 'frames', label: 'Frames', group: 'animation', min: 2, max: 64, step: 1, default: 16 },
  {
    kind: 'number',
    key: 'motion',
    label: 'Move amount',
    group: 'animation',
    min: 0,
    max: 1,
    step: 0.05,
    default: DEFAULT_MOTION,
    slider: true,
    hint: '0 is still. 1 uses all the free room above and below the body.',
  },
  { kind: 'number', key: 'fps', label: 'Playback FPS', group: 'animation', min: 1, max: 60, step: 1, default: 16 },
  {
    kind: 'choice',
    key: 'direction',
    label: 'Direction',
    group: 'animation',
    default: 'forward',
    options: [
      { value: 'forward', label: 'Forward' },
      { value: 'reverse', label: 'Reverse' },
    ],
  },
  { kind: 'number', key: 'startFrame', label: 'Start frame', group: 'animation', min: 0, max: 63, step: 1, default: 0 },
]

/** True for an Auto setting (a gene). */
export function isGeneParam(param: Param): param is (NumberParam | ChoiceParam) & { key: GeneKey } {
  return param.kind !== 'toggle' && param.gene === true
}

/**
 * A valid value for a number setting: clamped to the range (also for Infinity), and whole when
 * the step is whole. Text that is not a number gives the default.
 */
export function sanitizeNumber(param: NumberParam, raw: unknown): number {
  const value = typeof raw === 'number' ? raw : Number.parseFloat(String(raw))
  if (Number.isNaN(value)) {
    return param.default
  }
  const clamped = Math.min(param.max, Math.max(param.min, value))
  return Number.isInteger(param.step) ? Math.round(clamped) : clamped
}

export function sanitizeToggle(param: ToggleParam, raw: unknown): boolean {
  if (typeof raw === 'boolean') {
    return raw
  }
  if (raw === '1' || raw === 'true') {
    return true
  }
  if (raw === '0' || raw === 'false') {
    return false
  }
  return param.default
}

export function sanitizeChoice(param: ChoiceParam, raw: unknown): string {
  return param.options.some((option) => option.value === raw) ? String(raw) : param.default
}
