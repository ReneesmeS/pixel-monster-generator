import { DEFAULT_FRAME_SIZE, MAX_FRAME_SIZE, MIN_FRAME_SIZE } from '../core/sprite.ts'
import { DEFAULT_MOTION } from '../render/rasterize.ts'

/** The settings that the controls panel shows, in this order. Each setting is defined once, here. */

export type ParamGroup = 'shape' | 'colors' | 'animation'

export type NumberKey =
  | 'width'
  | 'height'
  | 'symmetry'
  | 'colors'
  | 'hueShift'
  | 'saturation'
  | 'brightness'
  | 'contrast'
  | 'jitter'
  | 'frames'
  | 'motion'
  | 'fps'
  | 'startFrame'
export type ToggleKey = 'outline' | 'animate'
export type ChoiceKey = 'mode' | 'direction'

interface ParamBase {
  label: string
  group: ParamGroup
  hint?: string
  /** Only for procedural palettes. The panel disables it for a fixed palette. */
  proceduralOnly?: boolean
}

export interface NumberParam extends ParamBase {
  kind: 'number'
  key: NumberKey
  min: number
  max: number
  step: number
  default: number
  /** A slider instead of a number field. */
  slider?: boolean
}

export interface ToggleParam extends ParamBase {
  kind: 'toggle'
  key: ToggleKey
  default: boolean
}

export interface ChoiceParam extends ParamBase {
  kind: 'choice'
  key: ChoiceKey
  options: Array<{ value: string; label: string }>
  default: string
}

export type Param = NumberParam | ToggleParam | ChoiceParam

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
  {
    kind: 'number',
    key: 'symmetry',
    label: 'Symmetry',
    group: 'shape',
    min: 0,
    max: 100,
    step: 1,
    default: 100,
    slider: true,
  },
  { kind: 'toggle', key: 'outline', label: 'Outline', group: 'shape', default: true },

  { kind: 'number', key: 'colors', label: 'Colors', group: 'colors', min: 2, max: 16, step: 1, default: 8 },
  {
    kind: 'choice',
    key: 'mode',
    label: 'Mode',
    group: 'colors',
    proceduralOnly: true,
    default: 'random',
    options: [
      { value: 'random', label: 'Random' },
      { value: 'warm', label: 'Warm' },
      { value: 'cool', label: 'Cool' },
      { value: 'pastel', label: 'Pastel' },
      { value: 'monochrome', label: 'Monochrome' },
    ],
  },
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
    kind: 'number',
    key: 'jitter',
    label: 'Jitter',
    group: 'colors',
    min: 0,
    max: 1,
    step: 0.05,
    default: 0,
    slider: true,
    proceduralOnly: true,
    hint: 'Random hue changes for each color.',
  },

  { kind: 'toggle', key: 'animate', label: 'Animate', group: 'animation', default: true },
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
