import './style.css'
import licenseText from '../LICENSE?raw'
import noticesText from '../THIRD_PARTY_NOTICES.md?raw'
import {
  byId,
  controlFor,
  lockToggleFor,
  readControl,
  renderParamControls,
  showLock,
  showValue,
} from './app/controls.ts'
import { MonsterHistory } from './app/history.ts'
import {
  BUILTIN_PALETTES,
  invalidSaveName,
  loadSavedPalettes,
  type NamedPalette,
  paletteColors,
  parsePaletteText,
  storeSavedPalettes,
} from './app/palettes.ts'
import { isGeneParam, PARAMS, type Param, sanitizeChoice, sanitizeNumber, sanitizeToggle } from './app/params.ts'
import {
  type AppState,
  defaultState,
  EXPORT_SCALES,
  effectivePaletteSeed,
  exportBaseName,
  monsterSettings,
  randomSeed,
  sanitizeSeed,
  startFrameIndex,
} from './app/state.ts'
import { writeStorage } from './app/storage.ts'
import { decodeState, encodeState } from './app/url.ts'
import { CLASSIC_GENES, DEFAULT_LOCKS, GENE_KEYS, type Genes, sanitizeGene } from './core/genome.ts'
import { generateMonster } from './core/quality.ts'
import { deriveSeed } from './core/rng.ts'
import { STREAM } from './core/streams.ts'
import type { Color, Sprite } from './core/types.ts'
import { downloadBlob, downloadRaster, rasterToCanvas } from './render/canvas.ts'
import { toHexColor } from './render/color.ts'
import { encodeGif, gifDelays } from './render/gif.ts'
import { type Raster, rasterizeSprite } from './render/rasterize.ts'
import { composeSheet, playbackOrder, scaleRaster } from './render/sheet.ts'

const THEME_KEY = 'pixel-monster-maker.theme.v1'

// Elements ---------------------------------------------------------------------------------

const canvas = byId<HTMLCanvasElement>('spriteCanvas')
const stageCanvas = byId<HTMLDivElement>('stageCanvas')
const statusText = byId<HTMLParagraphElement>('status')
const prevButton = byId<HTMLButtonElement>('prev')
const nextButton = byId<HTMLButtonElement>('next')
const newColorsButton = byId<HTMLButtonElement>('newColors')
const nameInput = byId<HTMLInputElement>('name')
const exportScaleSelect = byId<HTMLSelectElement>('exportScale')
const seedInput = byId<HTMLInputElement>('seed')
const paletteSelect = byId<HTMLSelectElement>('palette')
const paletteSeedInput = byId<HTMLInputElement>('paletteSeed')
const swatches = byId<HTMLDivElement>('swatches')
const customEditor = byId<HTMLDivElement>('customEditor')
const customColorsInput = byId<HTMLTextAreaElement>('customColors')
const customInvalid = byId<HTMLParagraphElement>('customInvalid')
const saveNameInput = byId<HTMLInputElement>('saveName')
const editPaletteButton = byId<HTMLButtonElement>('editPalette')
const deletePaletteButton = byId<HTMLButtonElement>('deletePalette')
const themeToggle = byId<HTMLButtonElement>('themeToggle')
const licensesDialog = byId<HTMLDialogElement>('licenses')
const presetSelect = byId<HTMLSelectElement>('preset')
const galleryView = byId<HTMLDivElement>('galleryView')
const gallery = byId<HTMLDivElement>('gallery')
const viewSingleButton = byId<HTMLButtonElement>('viewSingle')
const viewGalleryButton = byId<HTMLButtonElement>('viewGallery')

// State ------------------------------------------------------------------------------------

let saved: NamedPalette[] = loadSavedPalettes()
let state: AppState = location.hash.length > 1 ? decodeState(location.hash) : defaultState()
const monsters = new MonsterHistory()

let sprite: Sprite
/** The values of the settings that change with each monster, for the current monster: locked, or from the seed. */
let genes: Genes
let frames: Raster[] = []
let frameCanvases: HTMLCanvasElement[] = []
let rest: Raster
let restCanvas: HTMLCanvasElement

/** How long a status message stays, in milliseconds. */
const STATUS_TIME = 6000
let statusTimer = 0

/** Show a short message below the export buttons. It goes away after a few seconds. */
function setStatus(message: string): void {
  statusText.textContent = message
  clearTimeout(statusTimer)
  statusTimer = window.setTimeout(() => {
    statusText.textContent = ''
  }, STATUS_TIME)
}

function isFixedPalette(palette: string): boolean {
  return palette !== 'procedural' && palette !== 'custom'
}

function currentPaletteColors(): string[] | undefined {
  return paletteColors(state.palette, saved, state.customColors)
}

/** The state for the URL. A saved palette exists only in this browser, so the URL gets its colors. */
function shareable(current: AppState): AppState {
  if (isFixedPalette(current.palette) && saved.some((palette) => palette.name === current.palette)) {
    return { ...current, palette: 'custom', customColors: currentPaletteColors() ?? [] }
  }
  return current
}

// Generation and frames --------------------------------------------------------------------

function generate(): void {
  // A palette name that this browser does not know (for example, from a shared link) falls back to procedural.
  if (isFixedPalette(state.palette) && !currentPaletteColors()) {
    state.palette = 'procedural'
  }
  const monster = monsterSettings(state, currentPaletteColors())
  genes = monster.genes
  sprite = generateMonster(monster.settings).sprite
  canvas.setAttribute('aria-label', `Generated monster, seed ${state.seed}`)
  renderSwatches([
    { name: 'Body', colors: sprite.palette },
    { name: 'Accents', colors: sprite.accentPalette },
    { name: 'Eyes', colors: sprite.eyePalette },
  ])
}

function buildFrames(): void {
  frames = Array.from({ length: state.frames }, (_, frame) =>
    rasterizeSprite(sprite, {
      phase: (frame / state.frames) * Math.PI * 2,
      motion: state.motion,
      frames: state.frames,
    }),
  )
  frameCanvases = frames.map(rasterToCanvas)
  rest = rasterizeSprite(sprite)
  restCanvas = rasterToCanvas(rest)
}

type Level = 'generate' | 'frames' | 'playback' | 'none'

/** Apply a change of the state. `record` adds a new monster to the history or replaces the current one. */
function update(level: Level, record: 'push' | 'replace' | 'none' = 'replace'): void {
  if (level === 'generate') generate()
  if (level === 'generate' || level === 'frames') buildFrames()
  syncControls()
  const encoded = encodeState(state)
  if (record === 'push') monsters.push(encoded)
  if (record === 'replace') monsters.replace(encoded)
  history.replaceState(null, '', `#${encodeState(shareable(state))}`)
  prevButton.disabled = !monsters.canGoBack
  if (view === 'gallery' && level === 'generate') renderGallery()
  if (level !== 'none') restartPlayback()
}

// Preview ----------------------------------------------------------------------------------

let order: number[] = []
let position = 0
let elapsed = 0
let lastTime = 0
let animationRequest = 0

function draw(source: HTMLCanvasElement): void {
  if (canvas.width !== source.width || canvas.height !== source.height) {
    canvas.width = source.width
    canvas.height = source.height
    fitPreview()
  }
  const context = canvas.getContext('2d')
  context?.clearRect(0, 0, canvas.width, canvas.height)
  context?.drawImage(source, 0, 0)
}

/** Scale the preview by whole device pixels, so that all sprite pixels have the same size. */
function fitPreview(): void {
  const box = stageCanvas.getBoundingClientRect()
  const ratio = window.devicePixelRatio || 1
  const fit = Math.min((box.width - 16) / canvas.width, (box.height - 16) / canvas.height)
  const scale = fit >= 1 ? Math.max(1, Math.floor(fit * ratio)) / ratio : Math.max(fit, 0.1)
  canvas.style.width = `${canvas.width * scale}px`
  canvas.style.height = `${canvas.height * scale}px`
}

function tick(now: number): void {
  elapsed += now - lastTime
  lastTime = now
  const frameTime = 1000 / state.fps
  if (elapsed >= frameTime) {
    const steps = Math.floor(elapsed / frameTime)
    elapsed -= steps * frameTime
    position = (position + steps) % order.length
    draw(frameCanvases[order[position]])
  }
  animationRequest = requestAnimationFrame(tick)
}

function restartPlayback(): void {
  cancelAnimationFrame(animationRequest)
  order = playbackOrder(frames.length, startFrameIndex(state), state.direction)
  position = 0
  elapsed = 0
  if (!state.animate) {
    draw(restCanvas)
    return
  }
  draw(frameCanvases[order[0]])
  lastTime = performance.now()
  animationRequest = requestAnimationFrame(tick)
}

// Controls ---------------------------------------------------------------------------------

/** Show the palettes of the monster. Palettes with the same colors share one row (for example, "Accents and eyes"). */
function renderSwatches(palettes: Array<{ name: string; colors: Color[] }>): void {
  const rows = new Map<string, { names: string[]; hex: string[] }>()
  for (const { name, colors } of palettes) {
    const hex = colors.map(toHexColor)
    const row = rows.get(hex.join())
    if (row) {
      row.names.push(name.toLowerCase())
    } else {
      rows.set(hex.join(), { names: [name], hex })
    }
  }
  const children: HTMLElement[] = []
  for (const { names, hex } of rows.values()) {
    if (children.length > 0) {
      const gap = document.createElement('span')
      gap.className = 'swatch-gap'
      children.push(gap)
    }
    const label = names.join(' and ')
    for (const color of hex) {
      const element = document.createElement('span')
      element.className = 'swatch'
      element.style.background = color
      element.title = `${label} ${color}`
      children.push(element)
    }
  }
  swatches.replaceChildren(...children)
}

function renderPaletteOptions(): void {
  const group = (label: string, palettes: NamedPalette[]) => {
    const element = document.createElement('optgroup')
    element.label = label
    for (const palette of palettes) {
      element.append(new Option(`${palette.name} (${palette.colors.length})`, palette.name))
    }
    return element
  }
  paletteSelect.replaceChildren(new Option('Procedural', 'procedural'), group('Built-in', BUILTIN_PALETTES))
  if (saved.length > 0) {
    paletteSelect.append(group('Saved', saved))
  }
  paletteSelect.append(new Option('Custom', 'custom'))
}

function syncControls(): void {
  const focused = document.activeElement
  for (const param of PARAMS) {
    if (isGeneParam(param)) {
      if (controlFor(param) !== focused) showValue(param, genes[param.key])
      showLock(param, state.locked[param.key] !== undefined)
    } else if (controlFor(param) !== focused) {
      showValue(param, (state as unknown as Record<string, number | boolean | string>)[param.key])
    }
  }
  presetSelect.value = currentPreset()
  controlFor(PARAMS.find((param) => param.key === 'startFrame') as Param).setAttribute('max', String(state.frames - 1))
  if (seedInput !== focused) seedInput.value = String(state.seed)
  if (paletteSeedInput !== focused) paletteSeedInput.value = state.paletteSeed === null ? '' : String(state.paletteSeed)
  paletteSeedInput.placeholder = `From the seed (${effectivePaletteSeed(state)})`
  if (nameInput !== focused) nameInput.value = state.name
  nameInput.placeholder = exportBaseName({ ...state, name: '' })
  exportScaleSelect.value = String(state.exportScale)
  paletteSelect.value = state.palette

  const procedural = state.palette === 'procedural'
  for (const param of PARAMS) {
    if (param.proceduralOnly) {
      controlFor(param).disabled = !procedural
      lockToggleFor(param).disabled = !procedural
    }
    if (param.placedEyesOnly || param.mouthOnly) {
      // The classic eye style uses holes as eyes: count, size, arrangement and blink do not apply.
      // Without a mouth, the mouth size does not apply.
      const applies = param.placedEyesOnly ? genes.eyeStyle !== 'classic' : genes.mouth !== 'none'
      controlFor(param).disabled = !applies
      lockToggleFor(param).disabled = !applies
    }
  }
  paletteSeedInput.disabled = !procedural
  newColorsButton.disabled = !procedural
  newColorsButton.title = procedural
    ? 'New colors for this monster (C)'
    : 'This palette has fixed colors. Choose the Procedural palette to get new colors.'
  customEditor.hidden = state.palette !== 'custom'
  if (customColorsInput !== focused) customColorsInput.value = state.customColors.join(' ')
  editPaletteButton.hidden = !isFixedPalette(state.palette)
  deletePaletteButton.hidden = !saved.some((palette) => palette.name === state.palette)
}

/** What a change of a setting must update: the sprite, the frames, or only the playback. */
function levelFor(param: Param): Level {
  if (param.key === 'frames' || param.key === 'motion') return 'frames'
  if (param.group === 'animation') return 'playback'
  return 'generate'
}

function sanitize(param: Param, raw: unknown): number | boolean | string {
  if (param.kind === 'number') return sanitizeNumber(param, raw)
  if (param.kind === 'toggle') return sanitizeToggle(param, raw)
  return sanitizeChoice(param, raw)
}

function bindParamControls(): void {
  for (const param of PARAMS) {
    const control = controlFor(param)
    const commit = (showSanitized: boolean) => {
      if (isGeneParam(param)) {
        // A change of the value locks the setting, so that the value stays.
        const value = sanitizeGene(param.key, readControl(param))
        if (value === undefined) return
        state.locked = { ...state.locked, [param.key]: value }
        if (showSanitized) showValue(param, value)
        update('generate')
        return
      }
      const value = sanitize(param, readControl(param))
      Object.assign(state, { [param.key]: value })
      if (param.key === 'frames') state.startFrame = Math.min(state.startFrame, state.frames - 1)
      if (showSanitized) showValue(param, value)
      update(levelFor(param))
    }
    if (isGeneParam(param)) {
      lockToggleFor(param).addEventListener('change', () => {
        // Lock the value of the current monster, or unlock the setting.
        const { [param.key]: _removed, ...rest } = state.locked
        state.locked = lockToggleFor(param).checked ? { ...state.locked, [param.key]: genes[param.key] } : rest
        update('generate')
      })
    }
    if (param.kind === 'number' && param.slider) {
      control.addEventListener('input', () => commit(true))
    }
    // A typed value is checked when the field loses focus or on Enter, not while typing.
    control.addEventListener('change', () => commit(true))
  }
}

// Gallery ----------------------------------------------------------------------------------

const GALLERY_SIZE = 16
let view: 'single' | 'gallery' = 'single'
/** The gallery shows monsters with seeds from this base. The same base gives the same gallery. */
let galleryBase = 0

/** Each gallery render gets a new number. An older render stops when a newer one starts. */
let galleryRender = 0

/**
 * Show monsters for the current settings. Each has its own seed; the locked settings are the same.
 * The buttons work at once. The monsters are drawn over several frames, so the page stays responsive.
 */
function renderGallery(): void {
  const render = ++galleryRender
  const palette = currentPaletteColors()
  const settingsState = { ...state }
  const pending = Array.from({ length: GALLERY_SIZE }, (_, index) => {
    const seed = deriveSeed(galleryBase, STREAM.gallery + index)
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'thumb'
    button.setAttribute('aria-label', `Monster with seed ${seed}`)
    button.addEventListener('click', () => pickFromGallery(seed))
    return { seed, button }
  })
  gallery.replaceChildren(...pending.map(({ button }) => button))

  const drawSome = () => {
    if (render !== galleryRender || view !== 'gallery') return
    const start = performance.now()
    // Draw at least one monster, then more until about 12 ms have passed.
    do {
      const next = pending.shift()
      if (!next) break
      const { settings } = monsterSettings({ ...settingsState, seed: next.seed }, palette)
      next.button.append(rasterToCanvas(rasterizeSprite(generateMonster(settings).sprite)))
    } while (performance.now() - start < 12)
    if (pending.length > 0) requestAnimationFrame(drawSome)
  }
  drawSome()
}

function setView(next: 'single' | 'gallery'): void {
  view = next
  stageCanvas.hidden = view !== 'single'
  galleryView.hidden = view !== 'gallery'
  viewSingleButton.setAttribute('aria-pressed', String(view === 'single'))
  viewGalleryButton.setAttribute('aria-pressed', String(view === 'gallery'))
  if (view === 'gallery') {
    renderGallery()
  } else {
    fitPreview()
  }
}

function pickFromGallery(seed: number): void {
  state = { ...state, seed }
  setView('single')
  update('generate', 'push')
}

/** Lock all settings at the values of the current monster, and show variations of it in the gallery. */
function moreLikeThis(): void {
  state.locked = { ...genes }
  galleryBase = state.seed
  update('generate')
  setView('gallery')
  setStatus('Locked the settings of this monster. Pick a variation, or unlock settings for more variety.')
}

// Presets ----------------------------------------------------------------------------------

function sameLocks(a: Partial<Genes>, b: Partial<Genes>): boolean {
  return GENE_KEYS.every((key) => a[key] === b[key])
}

/** The preset that matches the locked settings: Default, Classic, or Custom. */
function currentPreset(): string {
  if (sameLocks(state.locked, DEFAULT_LOCKS)) return 'default'
  if (sameLocks(state.locked, CLASSIC_GENES)) return 'classic'
  return 'custom'
}

function choosePreset(preset: string): void {
  if (preset === 'default') state.locked = { ...DEFAULT_LOCKS }
  if (preset === 'classic') state.locked = { ...CLASSIC_GENES }
  update('generate')
}

/** Lock all settings at the values of the current monster: new monsters keep this style. */
function lockAll(): void {
  state.locked = { ...genes }
  update('generate')
  setStatus('Locked all settings. New monsters keep this style.')
}

/** Unlock all settings: each new monster gets its own values for all of them. */
function unlockAll(): void {
  state.locked = {}
  update('generate')
  setStatus('Unlocked all settings. Each monster gets its own values.')
}

// Actions ----------------------------------------------------------------------------------

function showMonster(entry: string): void {
  state = decodeState(entry)
  update('generate', 'none')
}

function previous(): void {
  const entry = monsters.back()
  if (entry) showMonster(entry)
}

function next(): void {
  const entry = monsters.forward()
  if (entry) {
    showMonster(entry)
  } else {
    state = { ...state, seed: randomSeed() }
    update('generate', 'push')
  }
}

function newColors(): void {
  if (state.palette !== 'procedural') {
    setStatus('This palette has fixed colors. Choose the Procedural palette to get new colors.')
    return
  }
  state = { ...state, paletteSeed: randomSeed() }
  update('generate', 'push')
}

function exportPng(): void {
  downloadRaster(scaleRaster(rest, state.exportScale), `${exportBaseName(state)}.png`)
  setStatus(`Exported ${exportBaseName(state)}.png`)
}

/** The animation frames at the export scale, in playback order (direction and start frame). */
function exportFrames(): Raster[] {
  const ordered = playbackOrder(frames.length, startFrameIndex(state), state.direction)
  return ordered.map((index) => scaleRaster(frames[index], state.exportScale))
}

function exportGif(): void {
  const animation = exportFrames()
  const bytes = encodeGif(animation, gifDelays(animation.length, state.fps))
  const file = `${exportBaseName(state)}-${animation.length}f.gif`
  downloadBlob(new Blob([bytes], { type: 'image/gif' }), file)
  setStatus(`Exported ${file}`)
}

function exportSheet(): void {
  const sheet = composeSheet(exportFrames())
  const file = `${exportBaseName(state)}-${frames.length}f-sheet.png`
  downloadRaster(sheet, file)
  setStatus(`Exported ${file}`)
}

function choosePalette(palette: string): void {
  if (palette === 'custom' && state.customColors.length === 0) {
    // Start the custom palette from the colors of the current monster.
    state.customColors = sprite.palette.map(toHexColor)
  }
  state.palette = palette
  update('generate')
}

function savePalette(): void {
  const name = saveNameInput.value.trim()
  const problem = invalidSaveName(name)
  const { colors } = parsePaletteText(customColorsInput.value)
  if (problem) {
    setStatus(problem)
    return
  }
  if (colors.length === 0) {
    setStatus('Enter one or more valid colors before you save.')
    return
  }
  saved = [...saved.filter((palette) => palette.name !== name), { name, colors }].sort((a, b) =>
    a.name.localeCompare(b.name),
  )
  storeSavedPalettes(saved)
  renderPaletteOptions()
  state.palette = name
  update('generate')
  setStatus(`Saved the palette "${name}".`)
}

function deletePalette(): void {
  const name = state.palette
  const colors = currentPaletteColors() ?? []
  saved = saved.filter((palette) => palette.name !== name)
  storeSavedPalettes(saved)
  renderPaletteOptions()
  // The monster keeps its colors as a custom palette.
  state = { ...state, palette: 'custom', customColors: colors }
  update('generate')
  setStatus(`Deleted the saved palette "${name}".`)
}

function currentTheme(): 'light' | 'dark' {
  const chosen = document.documentElement.dataset.theme
  if (chosen === 'light' || chosen === 'dark') return chosen
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function showThemeButton(): void {
  themeToggle.textContent = currentTheme() === 'dark' ? 'Light theme' : 'Dark theme'
}

// Events -----------------------------------------------------------------------------------

prevButton.addEventListener('click', previous)
nextButton.addEventListener('click', next)
newColorsButton.addEventListener('click', newColors)
byId('exportPng').addEventListener('click', exportPng)
byId('exportSheet').addEventListener('click', exportSheet)
byId('exportGif').addEventListener('click', exportGif)
byId('savePalette').addEventListener('click', savePalette)
deletePaletteButton.addEventListener('click', deletePalette)
editPaletteButton.addEventListener('click', () => {
  state.customColors = currentPaletteColors() ?? []
  choosePalette('custom')
})

seedInput.addEventListener('change', () => {
  const seed = sanitizeSeed(seedInput.value)
  if (seed === null || seed === state.seed) {
    seedInput.value = String(state.seed)
    return
  }
  state = { ...state, seed }
  update('generate', 'push')
})

paletteSeedInput.addEventListener('change', () => {
  state.paletteSeed = paletteSeedInput.value.trim() === '' ? null : sanitizeSeed(paletteSeedInput.value)
  update('generate')
})

paletteSelect.addEventListener('change', () => choosePalette(paletteSelect.value))
presetSelect.addEventListener('change', () => choosePreset(presetSelect.value))
viewSingleButton.addEventListener('click', () => setView('single'))
viewGalleryButton.addEventListener('click', () => {
  if (view !== 'gallery') galleryBase = state.seed
  setView('gallery')
})
byId('newGallery').addEventListener('click', () => {
  galleryBase = randomSeed()
  renderGallery()
})
byId('moreLikeThis').addEventListener('click', moreLikeThis)
byId('lockAll').addEventListener('click', lockAll)
byId('unlockAll').addEventListener('click', unlockAll)

customColorsInput.addEventListener('input', () => {
  const { colors, invalid } = parsePaletteText(customColorsInput.value)
  customInvalid.textContent = invalid.length > 0 ? `Not a color: ${invalid.join(', ')}` : ''
  state.customColors = colors
  update('generate')
})

nameInput.addEventListener('input', () => {
  state.name = nameInput.value
  update('none')
})

exportScaleSelect.addEventListener('change', () => {
  state.exportScale = Number(exportScaleSelect.value)
  update('none')
})

themeToggle.addEventListener('click', () => {
  const theme = currentTheme() === 'dark' ? 'light' : 'dark'
  document.documentElement.dataset.theme = theme
  writeStorage(THEME_KEY, theme)
  showThemeButton()
})

byId('showLicenses').addEventListener('click', () => {
  byId('licensesText').textContent = `${licenseText}\n\n${noticesText}`
  licensesDialog.showModal()
})

window.addEventListener('hashchange', () => {
  if (location.hash.length > 1) {
    state = decodeState(location.hash)
    update('generate', 'push')
  }
})

document.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement
  if (event.altKey || event.ctrlKey || event.metaKey || target.closest('input, select, textarea, dialog')) {
    return
  }
  if (event.key === 'ArrowLeft') previous()
  else if (event.key === 'ArrowRight') next()
  else if (event.key === 'c' || event.key === 'C') newColors()
  else if (event.key === 'g' || event.key === 'G') {
    if (view !== 'gallery') galleryBase = state.seed
    setView(view === 'gallery' ? 'single' : 'gallery')
  }
})

new ResizeObserver(fitPreview).observe(stageCanvas)

// Start ------------------------------------------------------------------------------------

renderParamControls({
  shape: byId('params-shape'),
  body: byId('params-body'),
  face: byId('params-face'),
  colors: byId('params-colors'),
  animation: byId('params-animation'),
})
bindParamControls()
exportScaleSelect.replaceChildren(...EXPORT_SCALES.map((scale) => new Option(`${scale}×`, String(scale))))
renderPaletteOptions()
showThemeButton()
update('generate', 'push')
