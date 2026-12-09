import { DEFAULT_LOCKS, GENE_KEYS } from '../core/genome.ts'
import { isGeneParam, PARAMS } from './params.ts'
import { type AppState, defaultState, sanitizeState } from './state.ts'

/**
 * The state as URL hash text, for example `seed=12&width=48&mode=warm`. The seed is always in
 * the text. Other values are in the text only when they are different from the defaults: a locked
 * setting has its value, and a setting that is unlocked but locked by default has `auto`.
 */
export function encodeState(state: AppState): string {
  const defaults = defaultState(0)
  const query = new URLSearchParams()
  query.set('seed', String(state.seed))
  if (state.paletteSeed !== null) query.set('paletteSeed', String(state.paletteSeed))
  if (state.palette !== defaults.palette) query.set('palette', state.palette)
  if (state.palette === 'custom' && state.customColors.length > 0) {
    query.set('hex', state.customColors.map((color) => color.replace(/^#/, '')).join('-'))
  }
  for (const key of GENE_KEYS) {
    const value = state.locked[key]
    if (value === DEFAULT_LOCKS[key]) continue
    query.set(key, value === undefined ? 'auto' : String(value))
  }
  for (const param of PARAMS) {
    if (isGeneParam(param)) continue
    const value = (state as unknown as Record<string, unknown>)[param.key]
    if (value !== param.default) {
      query.set(param.key, typeof value === 'boolean' ? (value ? '1' : '0') : String(value))
    }
  }
  if (state.name !== '') query.set('name', state.name)
  if (state.exportScale !== 1) query.set('scale', String(state.exportScale))
  return query.toString()
}

/** The state from URL hash text. Missing or invalid values get the default value. */
export function decodeState(hash: string): AppState {
  const query = new URLSearchParams(hash.replace(/^#/, ''))
  const raw: Record<string, unknown> = Object.fromEntries(query)
  if (typeof raw.hex === 'string') {
    raw.customColors = raw.hex.split('-').map((color) => `#${color}`)
  }
  if (raw.scale !== undefined) {
    raw.exportScale = raw.scale
  }
  return sanitizeState(raw, defaultState(0))
}
