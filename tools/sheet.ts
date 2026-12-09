// Contact sheet: one PNG with many monsters, plus quality metrics for the same monsters.
// Use it to compare the output before and after a change.
//
//   npm run sheet -- [--count 100] [--size 32] [--first 0] [--palette default|procedural|<mode>]
//                    [--pose export|rest] [--scale 4] [--out out/sheet.png]
//
// --pose export  draws the frame that "Export PNG" saves today (frame 0 of the animation).
// --pose rest    draws the sprite without motion, with a margin of 1 cell.

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import type { PaletteSettings } from '../src/core/types.ts'
import { frameOffsets, rasterizeFrame } from '../src/rasterize.ts'
import { cellsOutside, holeLayers, holesDrift, lightness, topMinusBottomLightness } from './metrics.ts'
import { createRaster, drawScaled, encodePng } from './png.ts'
import { appSprite, MODES, seedAt } from './presets.ts'

const MOVE_AMOUNT = 0.2 // app default
const FRAME_COUNT = 16 // app default

const { values } = parseArgs({
  options: {
    count: { type: 'string', default: '100' },
    size: { type: 'string', default: '32' },
    first: { type: 'string', default: '0' },
    palette: { type: 'string', default: 'default' },
    pose: { type: 'string', default: 'export' },
    scale: { type: 'string', default: '4' },
    out: { type: 'string', default: 'out/sheet.png' },
  },
})

const count = Math.max(1, Number.parseInt(values.count, 10))
const size = Math.max(8, Number.parseInt(values.size, 10))
const first = Math.max(0, Number.parseInt(values.first, 10))
const scale = Math.max(1, Number.parseInt(values.scale, 10))
const pose = values.pose === 'rest' ? 'rest' : 'export'

function paletteFor(name: string): PaletteSettings {
  if (name === 'default') {
    return {}
  }
  const mode = name === 'procedural' ? 'random' : name
  if (!(MODES as readonly string[]).includes(mode)) {
    throw new Error(`Unknown palette "${name}". Use default, procedural or one of: ${MODES.join(', ')}.`)
  }
  return { mode, custom_palette: undefined }
}

const columns = Math.min(10, count)
const rows = Math.ceil(count / columns)
const margin = pose === 'rest' ? 1 : 0
const frame = size + margin * 2
const gap = 4
const tile = frame * scale
const sheet = createRaster(columns * (tile + gap) + gap, rows * (tile + gap) + gap, [255, 255, 255, 255])

const totals = {
  litFromAbove: 0,
  outsideFrame: 0,
  displaced: 0,
  withHoles: 0,
  holesDrift: 0,
  sameEyePalette: 0,
  drawnArea: 0,
  layers: 0,
  paletteLightness: 0,
  paletteNearBlack: 0,
  paletteEntries: 0,
}

for (let i = 0; i < count; i++) {
  const seed = seedAt(first + i)
  const palette = paletteFor(values.palette)
  palette.seed = seed // a different palette for each monster when the palette is procedural
  const sprite = appSprite(seed, { size: { x: size, y: size } }, palette)

  const image =
    pose === 'rest'
      ? rasterizeFrame(sprite.layers, size, size, { animate: false, clampLayers: false, margin })
      : rasterizeFrame(sprite.layers, size, size, { phase: 0, amplitudeMultiplier: MOVE_AMOUNT })

  const left = gap + (i % columns) * (tile + gap)
  const top = gap + Math.floor(i / columns) * (tile + gap)
  const background = createRaster(frame, frame, [216, 216, 220, 255])
  drawScaled(sheet, background, left, top, scale)
  drawScaled(sheet, image, left, top, scale)

  totals.litFromAbove += topMinusBottomLightness(sprite) > 0 ? 1 : 0
  totals.outsideFrame += cellsOutside(sprite.layers, size, size) > 0 ? 1 : 0
  const exportOffsets = frameOffsets(sprite.layers, size, { amplitudeMultiplier: MOVE_AMOUNT })
  totals.displaced += exportOffsets.some((offset) => offset !== 0) ? 1 : 0
  if (holeLayers(sprite).length > 0) {
    totals.withHoles++
    totals.holesDrift += holesDrift(sprite, size, FRAME_COUNT, MOVE_AMOUNT) ? 1 : 0
  }
  totals.sameEyePalette += JSON.stringify(sprite.eyePalette) === JSON.stringify(sprite.palette) ? 1 : 0
  let drawn = 0
  for (let p = 3; p < image.data.length; p += 4) {
    drawn += image.data[p] > 0 ? 1 : 0
  }
  totals.drawnArea += drawn / (frame * frame)
  totals.layers += sprite.layers.length
  for (const color of sprite.palette) {
    const value = lightness(color)
    totals.paletteLightness += value
    totals.paletteNearBlack += value < 0.15 ? 1 : 0
    totals.paletteEntries++
  }
}

mkdirSync(dirname(values.out), { recursive: true })
writeFileSync(values.out, encodePng(sheet))

const percent = (part: number, whole: number) => `${((100 * part) / Math.max(1, whole)).toFixed(1)}%`
const report: Array<[string, string]> = [
  ['Lit from above (top edges lighter than bottom edges)', percent(totals.litFromAbove, count)],
  ['Outline cells outside the frame', percent(totals.outsideFrame, count)],
  ['Displaced layers in frame 0 (the exported frame)', percent(totals.displaced, count)],
  [
    `Eyes or holes that leave their body (of ${totals.withHoles} with holes)`,
    percent(totals.holesDrift, totals.withHoles),
  ],
  ['Eye palette identical to body palette', percent(totals.sameEyePalette, count)],
  ['Mean drawn area of the frame', percent(totals.drawnArea, count)],
  ['Mean layers per monster', (totals.layers / count).toFixed(1)],
  ['Mean palette lightness', (totals.paletteLightness / totals.paletteEntries).toFixed(2)],
  ['Near-black palette entries (lightness below 0.15)', percent(totals.paletteNearBlack, totals.paletteEntries)],
]

console.log(`Contact sheet: ${values.out}`)
console.log(`${count} monsters, ${size} x ${size}, palette ${values.palette}, pose ${pose}, seeds from index ${first}`)
for (const [label, value] of report) {
  console.log(`  ${label.padEnd(64)} ${value.padStart(7)}`)
}
