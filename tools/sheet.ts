// Contact sheet: one PNG with many monsters, and quality and variety metrics for them.
// Use it to compare the output before and after a change.
//
//   npm run sheet -- [--count 100] [--size 32] [--first 0] [--preset auto|default|classic]
//                    [--palette auto|berry|<mode>] [--scale 4] [--out out/sheet.png]
//
// --preset auto     no locked settings: every setting gets its own value from each seed
// --preset default  the Default preset of the app: Symmetry locked at 100
// --preset classic  the values of the original algorithm
// The sheet shows each monster in its rest pose, as "Export PNG" saves it.

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { CLASSIC_GENES, DEFAULT_LOCKS, type Genes, genesToSettings, resolveGenes } from '../src/core/genome.ts'
import { oklab } from '../src/core/math.ts'
import { generateMonster } from '../src/core/quality.ts'
import { deriveSeed } from '../src/core/rng.ts'
import { bodySize } from '../src/core/sprite.ts'
import { STREAM } from '../src/core/streams.ts'
import type { PaletteMode } from '../src/core/types.ts'
import { DEFAULT_MOTION, rasterizeSprite } from '../src/render/rasterize.ts'
import { cellsOutsideFrame, holeLayers, holesDrift, topMinusBottomLightness } from './metrics.ts'
import { createRaster, drawScaled, encodePng } from './png.ts'
import { BERRY_NEBULA, MODES, seedAt } from './presets.ts'

const FRAME_COUNT = 16 // app default

const { values } = parseArgs({
  options: {
    count: { type: 'string', default: '100' },
    size: { type: 'string', default: '32' },
    first: { type: 'string', default: '0' },
    preset: { type: 'string', default: 'auto' },
    palette: { type: 'string', default: 'auto' },
    scale: { type: 'string', default: '4' },
    out: { type: 'string', default: 'out/sheet.png' },
  },
})

const count = Math.max(1, Number.parseInt(values.count, 10))
const size = Math.max(16, Number.parseInt(values.size, 10))
const first = Math.max(0, Number.parseInt(values.first, 10))
const scale = Math.max(1, Number.parseInt(values.scale, 10))
if (!['auto', 'default', 'classic'].includes(values.preset)) {
  throw new Error(`Unknown preset "${values.preset}". Use auto, default or classic.`)
}
const classic = values.preset === 'classic'
if (values.palette !== 'auto' && values.palette !== 'berry' && !(MODES as readonly string[]).includes(values.palette)) {
  throw new Error(`Unknown palette "${values.palette}". Use auto, berry or one of: ${MODES.join(', ')}.`)
}

function monsterFor(seed: number): ReturnType<typeof generateMonster> & { genes: Genes } {
  const locked: Partial<Genes> = {
    ...(values.preset === 'default' ? DEFAULT_LOCKS : {}),
    ...((MODES as readonly string[]).includes(values.palette) ? { mode: values.palette as PaletteMode } : {}),
  }
  const genes = classic ? { ...CLASSIC_GENES, ...locked } : resolveGenes(seed, locked)
  const settings = genesToSettings(genes, {
    seed,
    width: size,
    height: size,
    outline: true,
    palette: {
      seed: deriveSeed(seed, STREAM.palette),
      customColors: values.palette === 'berry' ? BERRY_NEBULA : undefined,
    },
  })
  return { ...generateMonster(settings), genes }
}

/** The mean OKLab lightness and chroma of the pixels that are drawn, without the black outline. */
function shownColor(image: { data: Uint8ClampedArray }): { lightness: number; chroma: number } {
  let sumL = 0
  let sumC = 0
  let n = 0
  for (let i = 0; i < image.data.length; i += 4) {
    const [r, g, b, a] = image.data.subarray(i, i + 4)
    if (a === 0 || (r === 0 && g === 0 && b === 0)) continue
    const lab = oklab({ r: r / 255, g: g / 255, b: b / 255, a: 1 })
    sumL += lab.l
    sumC += Math.hypot(lab.a, lab.b)
    n++
  }
  return { lightness: sumL / Math.max(1, n), chroma: sumC / Math.max(1, n) }
}

const columns = Math.min(10, count)
const rows = Math.ceil(count / columns)
const gap = 4
const tile = size * scale
const sheet = createRaster(columns * (tile + gap) + gap, rows * (tile + gap) + gap, [255, 255, 255, 255])

const totals = {
  lit: 0,
  outside: 0,
  withHoles: 0,
  drift: 0,
  sameEyes: 0,
  retried: 0,
  failed: 0,
  layers: 0,
  holes: 0,
  withEyes: 0,
  eyes: 0,
  placedRequests: 0,
  fewerEyes: 0,
  mouthRequests: 0,
  withMouth: 0,
  offCenterMouths: 0,
}
const fills: number[] = []
const aspects: number[] = []
const shownLightness: number[] = []
const shownChroma: number[] = []
const masks: Uint8Array[] = []
const envelopes = new Map<string, number>()

for (let i = 0; i < count; i++) {
  const { sprite, attempt, genes, quality } = monsterFor(seedAt(first + i))
  const image = rasterizeSprite(sprite)

  const left = gap + (i % columns) * (tile + gap)
  const top = gap + Math.floor(i / columns) * (tile + gap)
  drawScaled(sheet, createRaster(size, size, [216, 216, 220, 255]), left, top, scale)
  drawScaled(sheet, image, left, top, scale)

  totals.lit += topMinusBottomLightness(sprite) > 0 ? 1 : 0
  totals.outside += cellsOutsideFrame(sprite, FRAME_COUNT, DEFAULT_MOTION) > 0 ? 1 : 0
  if (holeLayers(sprite).length > 0) {
    totals.withHoles++
    totals.drift += holesDrift(sprite, FRAME_COUNT, DEFAULT_MOTION) ? 1 : 0
  }
  totals.sameEyes += JSON.stringify(sprite.eyePalette) === JSON.stringify(sprite.palette) ? 1 : 0
  totals.retried += attempt > 0 ? 1 : 0
  totals.failed += quality.penalty > 0 ? 1 : 0
  totals.layers += sprite.layers.filter((layer) => layer.kind === 'body').length
  totals.holes += holeLayers(sprite).length
  const eyes = sprite.layers.filter((layer) => layer.isEye).length
  totals.withEyes += eyes > 0 ? 1 : 0
  totals.eyes += eyes
  const mouth = sprite.layers.find((layer) => layer.kind === 'mouth')
  if (genes.mouth !== 'none') {
    totals.mouthRequests++
    if (mouth) {
      totals.withMouth++
      const xs = mouth.cells.filter((cell) => cell.role !== 'outline').map((cell) => cell.x)
      totals.offCenterMouths += Math.min(...xs) + Math.max(...xs) + 1 !== sprite.width ? 1 : 0
    }
  }
  if (genes.eyeStyle !== 'classic' && genes.eyes > 0) {
    totals.placedRequests++
    totals.fewerEyes += eyes < genes.eyes ? 1 : 0
  }
  fills.push(quality.fill)
  aspects.push(quality.spanX / Math.max(quality.spanY, 0.01))
  const shown = shownColor(image)
  shownLightness.push(shown.lightness)
  shownChroma.push(shown.chroma)
  masks.push(sprite.shape.data)
  envelopes.set(genes.envelope, (envelopes.get(genes.envelope) ?? 0) + 1)
}

mkdirSync(dirname(values.out), { recursive: true })
writeFileSync(values.out, encodePng(sheet))

// Silhouette overlap: intersection over union of the body masks, for all pairs. Lower is more varied.
let overlap = 0
let pairs = 0
for (let a = 0; a < masks.length; a++) {
  for (let b = a + 1; b < masks.length; b++) {
    let both = 0
    let either = 0
    for (let i = 0; i < masks[a].length; i++) {
      both += masks[a][i] & masks[b][i]
      either += masks[a][i] | masks[b][i]
    }
    overlap += either > 0 ? both / either : 0
    pairs++
  }
}

const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / Math.max(1, list.length)
const spread = (list: number[]) => Math.sqrt(mean(list.map((value) => (value - mean(list)) ** 2)))
const percent = (part: number, whole: number) => `${((100 * part) / Math.max(1, whole)).toFixed(1)}%`
const body = bodySize(size, size)
const report: Array<[string, string]> = [
  ['Lit from above (top edges lighter than bottom edges)', percent(totals.lit, count)],
  ['Cells outside the frame in an animation frame', percent(totals.outside, count)],
  [`Eyes or holes that leave their body (of ${totals.withHoles} with holes)`, percent(totals.drift, totals.withHoles)],
  ['Eye palette identical to body palette', percent(totals.sameEyes, count)],
  ['Quality filter: needed another attempt', percent(totals.retried, count)],
  ['Quality filter: still outside the limits', percent(totals.failed, count)],
  ['Body fill (part of the body grid): mean / spread', `${mean(fills).toFixed(2)} / ${spread(fills).toFixed(2)}`],
  ['Body width / height: mean / spread', `${mean(aspects).toFixed(2)} / ${spread(aspects).toFixed(2)}`],
  ['Body parts per monster (mean)', (totals.layers / count).toFixed(1)],
  ['Holes and eyes per monster (mean)', (totals.holes / count).toFixed(1)],
  ['Monsters with eyes', percent(totals.withEyes, count)],
  ['Eyes per monster (mean)', (totals.eyes / count).toFixed(2)],
  [`Placed eyes: fewer than requested (of ${totals.placedRequests})`, percent(totals.fewerEyes, totals.placedRequests)],
  [`Mouths placed (of ${totals.mouthRequests} requested)`, percent(totals.withMouth, totals.mouthRequests)],
  ['Mouths next to the center axis (not centered)', percent(totals.offCenterMouths, totals.withMouth)],
  ['Silhouette overlap between monsters (lower is more varied)', (overlap / Math.max(1, pairs)).toFixed(3)],
  [
    'Shown lightness (OKLab L of the drawn pixels): mean / spread',
    `${mean(shownLightness).toFixed(2)} / ${spread(shownLightness).toFixed(2)}`,
  ],
  [
    'Shown chroma (OKLab C of the drawn pixels): mean / spread',
    `${mean(shownChroma).toFixed(3)} / ${spread(shownChroma).toFixed(3)}`,
  ],
  ['Dark monsters (mean L below 0.45)', percent(shownLightness.filter((value) => value < 0.45).length, count)],
  ['Dull monsters (mean C below 0.04)', percent(shownChroma.filter((value) => value < 0.04).length, count)],
  [
    'Outlines (envelopes)',
    [...envelopes.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, n]) => `${name} ${n}`)
      .join(', '),
  ],
]

console.log(`Contact sheet: ${values.out}`)
console.log(
  `${count} monsters, ${size} x ${size} (body ${body.width} x ${body.height}), preset ${values.preset}, palette ${values.palette}, seeds from index ${first}`,
)
for (const [label, value] of report) {
  console.log(`  ${label.padEnd(62)} ${value}`)
}
