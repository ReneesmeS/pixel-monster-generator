import { parseHexColor } from '../core/palette.ts'
import { readStorage, writeStorage } from './storage.ts'

export interface NamedPalette {
  name: string
  colors: string[]
}

export const BUILTIN_PALETTES: NamedPalette[] = [
  {
    name: 'Berry Nebula',
    colors: ['#6ceded', '#6cb9c9', '#6d85a5', '#6e5181', '#6f1d5c', '#4f1446', '#2e0a30', '#0d001a'],
  },
  { name: 'Apollo blue', colors: ['#172038', '#253a5e', '#3c5e8b', '#4f8fba', '#73bed3', '#a4dddb'] },
  { name: 'Apollo green', colors: ['#19332d', '#25562e', '#468232', '#75a743', '#a8ca58', '#d0da91'] },
  { name: 'Apollo violet', colors: ['#1e1d39', '#402751', '#7a367b', '#a23e8c', '#c65197', '#df84a5'] },
  { name: 'Clouds', colors: ['#fcb08c', '#ef9d7f', '#d6938a', '#b48d92', '#a597a1', '#8fa0bf', '#9aabc9', '#a5b7d4'] },
  { name: 'SLSO', colors: ['#0d2b45', '#203c56', '#544e68', '#8d697a', '#d08159', '#ffaa5e', '#ffd4a3', '#ffecd6'] },
]

/** Palette values with a special meaning. A saved palette cannot have one of these names. */
const RESERVED_NAMES = ['procedural', 'custom']

const SAVED_KEY = 'pixel-monster-maker.saved-palettes.v1'

/** Split palette text (separated by commas, spaces or new lines) into valid colors and invalid entries. */
export function parsePaletteText(text: string): { colors: string[]; invalid: string[] } {
  const colors: string[] = []
  const invalid: string[] = []
  for (const entry of text.split(/[\s,;]+/).filter(Boolean)) {
    if (parseHexColor(entry)) {
      colors.push(`#${entry.replace(/^#/, '').toLowerCase()}`)
    } else {
      invalid.push(entry)
    }
  }
  return { colors, invalid }
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

export function isBuiltinName(name: string): boolean {
  return BUILTIN_PALETTES.some((palette) => sameName(palette.name, name))
}

/** Why a name cannot be used for a saved palette, or null when it can. */
export function invalidSaveName(name: string): string | null {
  if (name.trim() === '') return 'Enter a name for the palette.'
  if (isBuiltinName(name)) return 'A built-in palette has this name. Use a different name.'
  if (RESERVED_NAMES.some((reserved) => sameName(reserved, name))) return 'This name is reserved. Use a different name.'
  return null
}

export function loadSavedPalettes(): NamedPalette[] {
  try {
    const parsed: unknown = JSON.parse(readStorage(SAVED_KEY) ?? '[]')
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed
      .filter((item): item is NamedPalette => typeof item?.name === 'string' && Array.isArray(item?.colors))
      .map((item) => ({ name: item.name.trim(), colors: parsePaletteText(item.colors.join(' ')).colors }))
      .filter((item) => item.colors.length > 0 && invalidSaveName(item.name) === null)
      .sort((a, b) => a.name.localeCompare(b.name))
  } catch {
    return []
  }
}

export function storeSavedPalettes(palettes: NamedPalette[]): void {
  writeStorage(SAVED_KEY, JSON.stringify(palettes))
}

/** The colors of a palette value, or undefined for a procedural palette (also when nothing matches). */
export function paletteColors(palette: string, saved: NamedPalette[], customColors: string[]): string[] | undefined {
  if (palette === 'procedural') {
    return undefined
  }
  if (palette === 'custom') {
    const { colors } = parsePaletteText(customColors.join(' '))
    return colors.length > 0 ? colors : undefined
  }
  return [...BUILTIN_PALETTES, ...saved].find((candidate) => candidate.name === palette)?.colors
}
