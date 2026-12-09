import { describe, expect, it } from 'vitest'
import { MonsterHistory } from '../src/app/history.ts'
import { BUILTIN_PALETTES, invalidSaveName, paletteColors, parsePaletteText } from '../src/app/palettes.ts'
import { type NumberParam, PARAMS, sanitizeNumber } from '../src/app/params.ts'
import {
  defaultState,
  effectivePaletteSeed,
  exportBaseName,
  monsterSettings,
  sanitizeState,
  startFrameIndex,
} from '../src/app/state.ts'
import { readStorage, writeStorage } from '../src/app/storage.ts'
import { decodeState, encodeState } from '../src/app/url.ts'

const numberParam = (key: string) => PARAMS.find((param) => param.key === key) as NumberParam

describe('settings', () => {
  it('clamps numbers to their range, rounds whole-number settings and replaces invalid input (U3)', () => {
    expect(sanitizeNumber(numberParam('colors'), '1e999')).toBe(16)
    expect(sanitizeNumber(numberParam('colors'), '-4')).toBe(2)
    expect(sanitizeNumber(numberParam('colors'), '5.6')).toBe(6)
    expect(sanitizeNumber(numberParam('colors'), 'abc')).toBe(8)
    expect(sanitizeNumber(numberParam('width'), 4)).toBe(16)
    expect(sanitizeNumber(numberParam('motion'), 0.35)).toBe(0.35)
  })

  it('has a valid default for every setting', () => {
    const state = defaultState(1)
    expect(sanitizeState(state as unknown as Record<string, unknown>, state)).toEqual(state)
  })
})

describe('state', () => {
  it('derives the palette seed from the monster seed until the palette seed is fixed (U6)', () => {
    const state = defaultState(123)
    expect(effectivePaletteSeed(state)).toBe(effectivePaletteSeed(defaultState(123)))
    expect(effectivePaletteSeed(state)).not.toBe(effectivePaletteSeed(defaultState(124)))
    expect(effectivePaletteSeed({ ...state, paletteSeed: 7 })).toBe(7)
  })

  it('keeps the start frame inside the animation', () => {
    expect(startFrameIndex({ ...defaultState(1), frames: 8, startFrame: 20 })).toBe(7)
  })

  it('makes safe export names', () => {
    expect(exportBaseName({ ...defaultState(5), name: ' Big  Bad/Wolf! ' })).toBe('big-badwolf')
    expect(exportBaseName({ ...defaultState(5), name: '' })).toBe('monster-5')
  })

  it('uses the fixed palette colors, or a procedural palette', () => {
    expect(monsterSettings(defaultState(1), undefined).settings.palette.customColors).toBeUndefined()
    expect(monsterSettings(defaultState(1), ['#000', '#fff']).settings.palette.customColors).toEqual(['#000', '#fff'])
  })

  it('gives Colors the size of a fixed palette while Colors is unlocked', () => {
    const six = ['#000', '#111', '#222', '#333', '#444', '#555']
    expect(monsterSettings(defaultState(1), six).genes.colors).toBe(6)
    expect(monsterSettings({ ...defaultState(1), locked: { colors: 4 } }, six).genes.colors).toBe(4)
  })

  it('keeps the locked settings and takes the others from the seed', () => {
    const { genes } = monsterSettings({ ...defaultState(7), locked: { limbs: 6, envelope: 'tall' } }, undefined)
    expect(genes.limbs).toBe(6)
    expect(genes.envelope).toBe('tall')
    const unlocked = monsterSettings({ ...defaultState(7), locked: {} }, undefined).genes
    expect(unlocked.density).toBe(genes.density)
  })

  it('locks Symmetry at 100 and Blink on by default, and nothing else', () => {
    expect(defaultState(1).locked).toEqual({ symmetry: 100, blink: 'on' })
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { genes } = monsterSettings(defaultState(seed), undefined)
      expect([genes.symmetry, genes.blink]).toEqual([100, 'on'])
    }
  })
})

describe('URL', () => {
  it('reproduces the same state from its URL text (U6)', () => {
    const state = {
      ...defaultState(42),
      width: 48,
      outline: false,
      locked: {
        mode: 'warm' as const,
        limbs: 3,
        envelope: 'round' as const,
        density: 0.5,
        eyeStyle: 'angry' as const,
        blink: 'on' as const,
        mouth: 'grin' as const,
        mouthSize: 6,
      },
      paletteSeed: 9,
      palette: 'custom',
      customColors: ['#112233', '#abc'],
      hueShift: 0.25,
      name: 'Gloop',
      exportScale: 4,
    }
    expect(decodeState(encodeState(state))).toEqual(state)
  })

  it('locks the settings that have a value in the URL, and unlocks the settings with auto', () => {
    expect(decodeState('seed=1&limbs=3').locked).toEqual({ symmetry: 100, blink: 'on', limbs: 3 })
    expect(decodeState('seed=1&symmetry=auto&blink=auto').locked).toEqual({})
    expect(decodeState('seed=1&symmetry=40&blink=off').locked).toEqual({ symmetry: 40, blink: 'off' })
  })

  it('writes auto for a setting that is unlocked but locked by default', () => {
    const state = { ...defaultState(5), locked: {} }
    expect(encodeState(state)).toBe('seed=5&symmetry=auto&blink=auto')
    expect(decodeState(encodeState(state))).toEqual(state)
  })

  it('writes only the values that are different from the defaults', () => {
    expect(encodeState(defaultState(42))).toBe('seed=42')
  })

  it('replaces invalid values with defaults', () => {
    const state = decodeState('seed=abc&width=9999&colors=-1&mode=neon&outline=maybe&scale=3')
    expect(state.width).toBe(128)
    expect(state.locked.colors).toBe(2)
    expect(state.locked.mode).toBeUndefined()
    expect(state.outline).toBe(true)
    expect(state.exportScale).toBe(1)
  })
})

describe('history', () => {
  it('goes back and forward without losing monsters (U2)', () => {
    const history = new MonsterHistory()
    history.push('a')
    history.push('b')
    history.push('c')
    expect(history.back()).toBe('b')
    history.replace('b2') // a change of settings for the current monster
    expect(history.back()).toBe('a')
    expect(history.forward()).toBe('b2')
    expect(history.forward()).toBe('c')
    expect(history.canGoForward).toBe(false)
  })

  it('removes the forward entries when a new monster comes after a step back', () => {
    const history = new MonsterHistory()
    history.push('a')
    history.push('b')
    history.back()
    history.push('x')
    expect(history.canGoForward).toBe(false)
    expect(history.back()).toBe('a')
  })

  it('keeps a limited number of entries', () => {
    const history = new MonsterHistory(3)
    for (const entry of ['a', 'b', 'c', 'd']) history.push(entry)
    expect(history.back()).toBe('c')
    expect(history.back()).toBe('b')
    expect(history.canGoBack).toBe(false)
  })
})

describe('palettes', () => {
  it('splits palette text into valid colors and invalid entries (U9)', () => {
    expect(parsePaletteText('#FFF, 00ff00\n#12345 nope')).toEqual({
      colors: ['#fff', '#00ff00'],
      invalid: ['#12345', 'nope'],
    })
  })

  it('finds the colors of built-in, saved and custom palettes', () => {
    const saved = [{ name: 'Mine', colors: ['#010203'] }]
    expect(paletteColors('procedural', saved, [])).toBeUndefined()
    expect(paletteColors('Mine', saved, [])).toEqual(['#010203'])
    expect(paletteColors(BUILTIN_PALETTES[1].name, saved, [])).toEqual(BUILTIN_PALETTES[1].colors)
    expect(paletteColors('custom', saved, ['#abc', 'oops'])).toEqual(['#abc'])
    expect(paletteColors('custom', saved, [])).toBeUndefined()
    expect(paletteColors('Unknown', saved, [])).toBeUndefined()
  })

  it('does not accept the name of a built-in palette or a reserved name', () => {
    expect(invalidSaveName('berry nebula')).not.toBeNull()
    expect(invalidSaveName('Custom')).not.toBeNull()
    expect(invalidSaveName('  ')).not.toBeNull()
    expect(invalidSaveName('My palette')).toBeNull()
  })
})

describe('storage', () => {
  it('keeps values in memory when localStorage is not available (U7)', () => {
    writeStorage('test-key', 'value')
    expect(readStorage('test-key')).toBe('value')
  })
})
