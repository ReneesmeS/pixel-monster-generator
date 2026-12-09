import { deriveSeed } from '../core/rng.ts'
import type { PaletteMode, SpriteSettings } from '../core/types.ts'
import { type NumberKey, PARAMS, sanitizeChoice, sanitizeNumber, sanitizeToggle, type ToggleKey } from './params.ts'

/** Random stream of the palette seed, when the palette seed comes from the monster seed. */
const PALETTE_STREAM = 100

export const EXPORT_SCALES = [1, 2, 4, 8]

/** Everything that defines the current monster and the app settings. The URL hash keeps it. */
export type AppState = Record<NumberKey, number> &
  Record<ToggleKey, boolean> & {
    mode: PaletteMode
    direction: 'forward' | 'reverse'
    /** The monster seed: it sets the shape, and also the colors when `paletteSeed` is null. */
    seed: number
    /** A fixed palette seed, or null to use one from the monster seed. */
    paletteSeed: number | null
    /** `procedural`, `custom`, or the name of a built-in or saved palette. */
    palette: string
    /** The colors of the custom palette, as hex text. */
    customColors: string[]
    /** The base of the export file names. */
    name: string
    exportScale: number
  }

export function randomSeed(): number {
  return Math.floor(Math.random() * 0x100000000)
}

export function sanitizeSeed(raw: unknown): number | null {
  const value = typeof raw === 'number' ? raw : Number.parseInt(String(raw), 10)
  return Number.isFinite(value) ? Math.abs(Math.floor(value)) % 0x100000000 : null
}

export function defaultState(seed = randomSeed()): AppState {
  const state: Record<string, unknown> = {
    seed,
    paletteSeed: null,
    palette: 'procedural',
    customColors: [],
    name: '',
    exportScale: 1,
  }
  for (const param of PARAMS) {
    state[param.key] = param.default
  }
  return state as AppState
}

/** A valid state from untrusted values (for example, from the URL). Missing values come from `base`. */
export function sanitizeState(raw: Record<string, unknown>, base: AppState): AppState {
  const state = { ...base } as Record<string, unknown>
  for (const param of PARAMS) {
    if (raw[param.key] === undefined) {
      continue
    }
    if (param.kind === 'number') state[param.key] = sanitizeNumber(param, raw[param.key])
    if (param.kind === 'toggle') state[param.key] = sanitizeToggle(param, raw[param.key])
    if (param.kind === 'choice') state[param.key] = sanitizeChoice(param, raw[param.key])
  }
  if (raw.seed !== undefined) state.seed = sanitizeSeed(raw.seed) ?? base.seed
  if (raw.paletteSeed !== undefined) state.paletteSeed = raw.paletteSeed === null ? null : sanitizeSeed(raw.paletteSeed)
  if (typeof raw.palette === 'string' && raw.palette.trim() !== '') state.palette = raw.palette.trim()
  if (Array.isArray(raw.customColors)) state.customColors = raw.customColors.map(String).filter(Boolean).slice(0, 64)
  if (typeof raw.name === 'string') state.name = raw.name.slice(0, 64)
  if (raw.exportScale !== undefined) {
    const scale = Number(raw.exportScale)
    state.exportScale = EXPORT_SCALES.includes(scale) ? scale : 1
  }
  return state as AppState
}

/** The palette seed that the generator uses: the fixed one, or one from the monster seed. */
export function effectivePaletteSeed(state: AppState): number {
  return state.paletteSeed ?? deriveSeed(state.seed, PALETTE_STREAM)
}

/** The start frame as a valid frame index. */
export function startFrameIndex(state: AppState): number {
  return Math.min(state.startFrame, state.frames - 1)
}

/** Generator settings for a state. `paletteColors` are the colors of a fixed palette, or undefined for a procedural one. */
export function spriteSettings(state: AppState, paletteColors: string[] | undefined): SpriteSettings {
  return {
    seed: state.seed,
    width: state.width,
    height: state.height,
    colorCount: state.colors,
    outline: state.outline,
    symmetry: state.symmetry,
    palette: {
      mode: state.mode,
      seed: effectivePaletteSeed(state),
      hueShift: state.hueShift,
      saturation: state.saturation,
      brightness: state.brightness,
      contrast: state.contrast,
      jitter: state.jitter,
      customColors: paletteColors && paletteColors.length > 0 ? paletteColors : undefined,
    },
  }
}

/** The base name of exported files: the monster name, or `monster-<seed>`. */
export function exportBaseName(state: AppState): string {
  const name = state.name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\-_\s]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return name.length > 0 ? name : `monster-${state.seed}`
}
