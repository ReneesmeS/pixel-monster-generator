import { clamp } from './math.ts'
import { Area, type Box, boxesTouch } from './placement.ts'
import type { SeededRng } from './rng.ts'
import type { CellRole, SpriteCell, SpriteLayer } from './types.ts'

// Eyes that the generator places on the body (see docs/design/eyes.md). The classic style keeps
// the eyes of the original algorithm: some holes in the body become eyes (see layers.ts).

export type EyeStyle = 'round' | 'dot' | 'slit' | 'glow' | 'sleepy' | 'angry' | 'classic'
export type EyeLayout = 'symmetric' | 'row' | 'scattered'

export const EYE_STYLES: EyeStyle[] = ['round', 'dot', 'slit', 'glow', 'sleepy', 'angry', 'classic']
export const EYE_LAYOUTS: EyeLayout[] = ['symmetric', 'row', 'scattered']
export const MAX_EYES = 8
export const MAX_EYE_SIZE = 6

export interface EyeSettings {
  /** The number of eyes, 0 to MAX_EYES. */
  count: number
  /** The eye diameter in pixels for a 32-pixel frame (1 to MAX_EYE_SIZE). See `eyeDiameter` for other frames. */
  size: number
  style: EyeStyle
  layout: EyeLayout
  blink: boolean
}

/** Eye settings in their valid ranges. Missing or invalid values get a default. */
export function sanitizeEyes(eyes: Partial<EyeSettings>): EyeSettings {
  const whole = (value: number | undefined, fallback: number, max: number) =>
    value === undefined || !Number.isFinite(value) ? fallback : clamp(Math.round(value), 0, max)
  return {
    count: whole(eyes.count, 2, MAX_EYES),
    size: Math.max(1, whole(eyes.size, 3, MAX_EYE_SIZE)),
    style: eyes.style && EYE_STYLES.includes(eyes.style) ? eyes.style : 'round',
    layout: eyes.layout && EYE_LAYOUTS.includes(eyes.layout) ? eyes.layout : 'symmetric',
    blink: eyes.blink === true,
  }
}

/**
 * The eye diameter in pixels for a frame: `size` pixels in a 32-pixel frame. It grows with the
 * square root of the frame size, because larger bodies are more detailed, not only larger.
 */
export function eyeDiameter(size: number, frameWidth: number, frameHeight: number): number {
  return Math.max(1, Math.round(size * Math.sqrt(Math.min(frameWidth, frameHeight) / 32)))
}

// Placement ----------------------------------------------------------------------------------

/** A placed eye, and its side of the face: left of the center axis, right of it, or on it. */
export interface PlacedEye extends Box {
  side: 'left' | 'right' | 'center'
}

/** The side of the face of a box, from its position. */
function sideOf(x: number, size: number, width: number): PlacedEye['side'] {
  const center = 2 * x + size
  return center < width ? 'left' : center > width ? 'right' : 'center'
}

/** Candidates with a score within this value of the best score are equally good. */
const SCORE_TOLERANCE = 0.06
/** The preferred height of the eyes: this part of the body from its top. */
const EYE_LINE = 0.35

/** One of the candidates near the best score, selected by the random stream. */
function pick<T extends { score: number }>(candidates: T[], rng: SeededRng): T | undefined {
  if (candidates.length === 0) return undefined
  const best = candidates.reduce((max, candidate) => Math.max(max, candidate.score), Number.NEGATIVE_INFINITY)
  const near = candidates.filter((candidate) => candidate.score >= best - SCORE_TOLERANCE)
  return near[rng.randi(near.length)]
}

/** The height of a box center in the body: 0 at the top of the area, 1 at the bottom. */
function heightIn(area: Area, y: number, size: number): number {
  return (y + size / 2 - area.minY) / Math.max(1, area.maxY - area.minY + 1)
}

/** 0 at the preferred eye line, negative above and below it. */
function heightScore(area: Area, y: number, size: number): number {
  return -Math.abs(heightIn(area, y, size) - EYE_LINE)
}

/**
 * Eyes in mirrored pairs (x and width − x − size), and one eye on the center axis when the count
 * is odd. A second pair goes below the first. Returns undefined when not all eyes fit.
 */
function layoutSymmetric(
  area: Area,
  count: number,
  size: number,
  margin: number,
  rng: SeededRng,
): PlacedEye[] | undefined {
  const { width, height } = area
  const bodyWidth = Math.max(1, area.maxX - area.minX + 1)
  const bodyHeight = Math.max(1, area.maxY - area.minY + 1)
  const eyes: PlacedEye[] = []
  const free = (box: Box) => eyes.every((eye) => !boxesTouch(eye, box))

  for (let pair = 0; pair < Math.floor(count / 2); pair++) {
    const top = pair === 0 ? 0 : eyes[eyes.length - 1].y + size + 1
    const candidates: Array<{ x: number; y: number; score: number }> = []
    for (let y = top; y + size <= height; y++) {
      // The left eye ends at least 1 pixel before the right eye starts.
      for (let x = 0; 2 * x + 2 * size + 1 <= width; x++) {
        const left = { x, y, size }
        const right = { x: width - x - size, y, size }
        if (!area.fits(left, margin) || !area.fits(right, margin) || !free(left) || !free(right)) continue
        const gap = right.x - (x + size)
        const level = pair === 0 ? heightScore(area, y, size) : -(y - top) / bodyHeight
        candidates.push({ x, y, score: level - (0.5 * Math.abs(gap - size)) / bodyWidth })
      }
    }
    const choice = pick(candidates, rng)
    if (!choice) return undefined
    eyes.push({ x: choice.x, y: choice.y, size, side: 'left' })
    eyes.push({ x: width - choice.x - size, y: choice.y, size, side: 'right' })
  }

  if (count % 2 === 1) {
    // An eye on the axis needs a width with the parity of the frame width, so that it is centered.
    const centerSize = (width - size) % 2 === 0 ? size : size > 1 ? size - 1 : size + 1
    const x = (width - centerSize) / 2
    // With pairs, the best place is above the first pair (a third eye). Without pairs, the eye line.
    const target = eyes.length > 0 ? eyes[0].y - centerSize - 1 : -1
    const candidates: Array<{ y: number; score: number }> = []
    for (let y = 0; y + centerSize <= height; y++) {
      const box = { x, y, size: centerSize }
      if (!area.fits(box, margin) || !free(box)) continue
      candidates.push({ y, score: target < 0 ? heightScore(area, y, centerSize) : -Math.abs(y - target) / bodyHeight })
    }
    const choice = pick(candidates, rng)
    if (!choice) return undefined
    eyes.push({ x, y: choice.y, size: centerSize, side: 'center' })
  }
  return eyes
}

/** The side of the largest square box that fits anywhere in the area. */
function largestFit(area: Area): number {
  let low = 0
  let high = Math.min(area.width, area.height)
  while (low < high) {
    const size = Math.ceil((low + high + 1) / 2)
    let found = false
    for (let y = 0; y + size <= area.height && !found; y++) {
      for (let x = 0; x + size <= area.width && !found; x++) {
        found = area.fits({ x, y, size })
      }
    }
    if (found) low = size
    else high = size - 1
  }
  return low
}

/**
 * Eyes anywhere in the area, not mirrored: each eye at one of the best free positions (near the
 * eye line and the center axis). The result can have fewer eyes than `count`.
 */
function layoutFree(area: Area, count: number, size: number, margin: number, rng: SeededRng): PlacedEye[] {
  const bodyWidth = Math.max(1, area.maxX - area.minX + 1)
  const eyes: PlacedEye[] = []
  for (let i = 0; i < count; i++) {
    const candidates: Array<{ x: number; y: number; score: number }> = []
    for (let y = 0; y + size <= area.height; y++) {
      for (let x = 0; x + size <= area.width; x++) {
        const box = { x, y, size }
        if (!area.fits(box, margin) || eyes.some((eye) => boxesTouch(eye, box))) continue
        const center = Math.abs(x + size / 2 - area.width / 2) / bodyWidth
        candidates.push({ x, y, score: heightScore(area, y, size) - 0.3 * center })
      }
    }
    const choice = pick(candidates, rng)
    if (!choice) break
    eyes.push({ x: choice.x, y: choice.y, size, side: sideOf(choice.x, size, area.width) })
  }
  return eyes
}

/**
 * All eyes on one row, centered on the axis, with gaps of at least 1 pixel. With an odd count,
 * the middle eye is on the axis, so the eye width needs the parity of the frame width. With an
 * even count, the middle gap is 1 pixel wider when the row would not be centered.
 */
function layoutRow(area: Area, count: number, size: number, margin: number, rng: SeededRng): PlacedEye[] | undefined {
  const { width, height } = area
  const eyeSize = count % 2 === 1 && (width - size) % 2 !== 0 ? (size > 1 ? size - 1 : size + 1) : size
  const gap = Math.max(1, Math.round(eyeSize / 2))
  const middle = count % 2 === 0 ? count / 2 - 1 : -1
  let total = count * eyeSize + (count - 1) * gap
  const middleGap = (width - total) % 2 !== 0 ? gap + 1 : gap
  total += middleGap - gap
  if (total > width) return undefined
  const xs: number[] = []
  for (let i = 0, x = (width - total) / 2; i < count; i++) {
    xs.push(x)
    x += eyeSize + (i === middle ? middleGap : gap)
  }
  const candidates: Array<{ y: number; score: number }> = []
  for (let y = 0; y + eyeSize <= height; y++) {
    if (xs.every((x) => area.fits({ x, y, size: eyeSize }, margin))) {
      candidates.push({ y, score: heightScore(area, y, eyeSize) })
    }
  }
  const choice = pick(candidates, rng)
  if (!choice) return undefined
  return xs.map((x) => ({ x, y: choice.y, size: eyeSize, side: sideOf(x, eyeSize, width) }))
}

/**
 * Eyes at random positions that fit, with gaps of at least 1 pixel, not mirrored. A position in
 * the upper 70 % of the body is more likely. Returns undefined when not all eyes fit.
 */
function layoutScattered(
  area: Area,
  count: number,
  size: number,
  margin: number,
  rng: SeededRng,
): PlacedEye[] | undefined {
  const eyes: PlacedEye[] = []
  for (let i = 0; i < count; i++) {
    const all: Box[] = []
    const upper: Box[] = []
    for (let y = 0; y + size <= area.height; y++) {
      for (let x = 0; x + size <= area.width; x++) {
        const box = { x, y, size }
        if (!area.fits(box, margin) || eyes.some((eye) => boxesTouch(eye, box))) continue
        all.push(box)
        if (heightIn(area, y, size) <= 0.7) upper.push(box)
      }
    }
    const pool = upper.length > 0 ? upper : all
    if (pool.length === 0) return undefined
    const box = pool[rng.randi(pool.length)]
    eyes.push({ ...box, side: sideOf(box.x, size, area.width) })
  }
  return eyes
}

const LAYOUTS = { symmetric: layoutSymmetric, row: layoutRow, scattered: layoutScattered }

/**
 * Place the eyes with the arrangement of the settings. `areas` are in order of preference (for
 * example: the largest body part, then all body parts). The fallbacks are, in this order: the
 * next area, no margin around the eyes, smaller eyes, fewer eyes, and at last eyes one by one,
 * without an arrangement. A result has no eyes only when the count is 0 or when no area has
 * room for 1 pixel.
 */
export function placeEyes(
  areas: Area[],
  eyes: EyeSettings,
  frameWidth: number,
  frameHeight: number,
  rng: SeededRng,
): PlacedEye[] {
  const usable = areas.filter((area) => !area.empty)
  if (usable.length === 0 || eyes.count === 0) return []
  const diameter = eyeDiameter(eyes.size, frameWidth, frameHeight)
  const startSize = new Map(usable.map((area) => [area, Math.min(diameter, largestFit(area))]))

  for (let count = eyes.count; count >= 1; count--) {
    for (const area of usable) {
      for (let size = startSize.get(area) ?? 1; size >= 1; size--) {
        for (const margin of [1, 0]) {
          const placed = LAYOUTS[eyes.layout](area, count, size, margin, rng)
          if (placed) return placed
        }
      }
    }
  }

  // The arrangement does not fit: place the eyes one by one, in the last (largest) area.
  const area = usable[usable.length - 1]
  let best: PlacedEye[] = []
  for (let size = startSize.get(area) ?? 1; size >= 1; size--) {
    for (const margin of [1, 0]) {
      const placed = layoutFree(area, eyes.count, size, margin, rng)
      if (placed.length > best.length) best = placed
      if (best.length === eyes.count) return best
    }
  }
  return best
}

// Drawing ------------------------------------------------------------------------------------

interface EyePixel {
  dx: number
  dy: number
  /** `lid` uses the body color under the eye (its shade comes from the body). */
  role: CellRole
  shade: number
}

/** True when the cell (i, j) of a size × size box is in the circle of that box. */
function inCircle(i: number, j: number, size: number): boolean {
  if (i < 0 || j < 0 || i >= size || j >= size) return false
  if (size <= 2) return true
  const dx = i + 0.5 - size / 2
  const dy = j + 0.5 - size / 2
  return dx * dx + dy * dy <= (size / 2) ** 2 - 0.3
}

/** True when the cell is part of an eye of `size` pixels: a square up to 3 pixels, a circle from 4 pixels. */
function inEye(i: number, j: number, size: number): boolean {
  return size <= 3 ? i >= 0 && j >= 0 && i < size && j < size : inCircle(i, j, size)
}

/** The integer nearest to `target` (1 or more) that has the parity of `size`, so that it is centered in `size`. */
function centeredSize(target: number, size: number): number {
  let best = size % 2 === 0 ? 2 : 1
  for (let value = best; value <= size; value += 2) {
    if (Math.abs(value - target) < Math.abs(best - target)) best = value
  }
  return best
}

/** The shades of the eye palette that the styles use. */
function eyeShades(colors: number) {
  return {
    light: colors - 1,
    shadow: Math.max(0, colors - 2),
    bright: Math.round((colors - 1) * 0.75),
    iris: Math.round((colors - 1) / 2),
  }
}

/**
 * A round eye: sclera, iris, pupil and a highlight. Small eyes have fewer parts: 1 pixel is a
 * pupil; 2 pixels are a row of sclera above a row of pupil; 3 pixels are a square of sclera
 * around a pupil (with an outline, a cross shape looks like a checkerboard).
 */
function roundEye(size: number, colors: number): EyePixel[] {
  const { light, shadow, iris } = eyeShades(colors)
  if (size === 1) return [{ dx: 0, dy: 0, role: 'pupil', shade: iris }]
  if (size === 2) {
    return [0, 1].flatMap((dx) => [
      { dx, dy: 0, role: 'fill' as const, shade: light },
      { dx, dy: 1, role: 'pupil' as const, shade: iris },
    ])
  }
  const irisSize = size === 3 ? 1 : centeredSize(size * 0.65, size)
  const pupilSize = size === 3 ? 1 : centeredSize(size * 0.3, size)
  const irisStart = (size - irisSize) / 2
  const pupilStart = (size - pupilSize) / 2
  const highlight = pupilSize >= 2 ? Math.max(1, Math.round(size / 10)) : 0
  const pixels: EyePixel[] = []
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      if (!inEye(dx, dy, size)) continue
      const px = dx - pupilStart
      const py = dy - pupilStart
      if (inCircle(px, py, pupilSize) && px < highlight && py < highlight) {
        pixels.push({ dx, dy, role: 'fill', shade: light })
      } else if (inCircle(px, py, pupilSize)) {
        pixels.push({ dx, dy, role: 'pupil', shade: iris })
      } else if (inCircle(dx - irisStart, dy - irisStart, irisSize)) {
        pixels.push({ dx, dy, role: 'fill', shade: iris })
      } else {
        // The lower part of the sclera is a little darker, as the light comes from above.
        pixels.push({ dx, dy, role: 'fill', shade: size >= 5 && dy > size / 2 ? shadow : light })
      }
    }
  }
  return pixels
}

/** A bead eye: a dark pupil with a highlight in its upper left part, and no sclera. */
function dotEye(size: number, colors: number): EyePixel[] {
  const { light, iris } = eyeShades(colors)
  const spot = size <= 3 ? 0 : 1
  const highlight = size === 1 ? 0 : Math.max(1, Math.round(size / 5))
  const pixels: EyePixel[] = []
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      if (!inEye(dx, dy, size)) continue
      const isHighlight = dx >= spot && dy >= spot && dx < spot + highlight && dy < spot + highlight
      pixels.push(isHighlight ? { dx, dy, role: 'fill', shade: light } : { dx, dy, role: 'pupil', shade: iris })
    }
  }
  return pixels
}

/**
 * A slit eye: a bright iris with a vertical pupil of 1 pixel. With an even size, the slit is one
 * pixel left of the center, and the right eye of a pair is mirrored.
 */
function slitEye(size: number, colors: number, side: PlacedEye['side']): EyePixel[] {
  if (size <= 2) return roundEye(size, colors)
  const { bright, iris } = eyeShades(colors)
  const left = Math.floor((size - 1) / 2)
  const column = side === 'right' ? size - 1 - left : left
  const top = size === 3 ? 0 : 1
  const pixels: EyePixel[] = []
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      if (!inEye(dx, dy, size)) continue
      const isSlit = dx === column && dy >= top && dy < size - top
      pixels.push(isSlit ? { dx, dy, role: 'pupil', shade: iris } : { dx, dy, role: 'fill', shade: bright })
    }
  }
  return pixels
}

/** A glowing eye: a saturated rim, a bright inside and a light center, with no pupil. */
function glowEye(size: number, colors: number): EyePixel[] {
  const { light, bright, iris } = eyeShades(colors)
  if (size <= 2) {
    return Array.from({ length: size * size }, (_, i) => ({
      dx: i % size,
      dy: Math.floor(i / size),
      role: 'fill',
      shade: light,
    }))
  }
  const innerSize = size === 3 ? 1 : centeredSize(size * 0.65, size)
  const coreSize = size === 3 ? 1 : centeredSize(size * 0.3, size)
  const innerStart = (size - innerSize) / 2
  const coreStart = (size - coreSize) / 2
  const pixels: EyePixel[] = []
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      if (!inEye(dx, dy, size)) continue
      let shade = iris
      if (inCircle(dx - coreStart, dy - coreStart, coreSize)) shade = light
      else if (size > 3 && inCircle(dx - innerStart, dy - innerStart, innerSize)) shade = bright
      pixels.push({ dx, dy, role: 'fill', shade })
    }
  }
  return pixels
}

/** Cover the cells of an eye where `covered(dx, dy)` is true with a lid (the body color). */
function withLid(pixels: EyePixel[], covered: (dx: number, dy: number) => boolean): EyePixel[] {
  return pixels.map((pixel) => (covered(pixel.dx, pixel.dy) ? { ...pixel, role: 'lid', shade: -1 } : pixel))
}

/** The height of an angry lid at column dx: low on the outer side, high on the side of the face center. */
function angryLidHeight(dx: number, size: number, side: PlacedEye['side']): number {
  const half = size / 2
  if (side === 'center') {
    const middle = (size - 1) / 2
    return Math.round((1 - Math.abs(dx - middle) / Math.max(0.5, middle)) * half)
  }
  const inner = side === 'right' ? size - 1 - dx : dx
  return Math.round((inner / Math.max(1, size - 1)) * half)
}

/** The pixels of one eye, in the eye box. The right eye of a pair is mirrored where the style is not symmetric. */
export function eyePixels(style: EyeStyle, size: number, colors: number, side: PlacedEye['side']): EyePixel[] {
  switch (style) {
    case 'dot':
      return dotEye(size, colors)
    case 'slit':
      return slitEye(size, colors, side)
    case 'glow':
      return glowEye(size, colors)
    case 'sleepy': {
      const lid = Math.max(1, Math.round(size / 3))
      return size === 1 ? roundEye(size, colors) : withLid(roundEye(size, colors), (_, dy) => dy < lid)
    }
    case 'angry':
      return withLid(roundEye(size, colors), (dx, dy) => dy < angryLidHeight(dx, size, side))
    default:
      return roundEye(size, colors)
  }
}

/** Bead eyes are dark at the edge, so an outline would only make them larger. */
const hasOutline = (style: EyeStyle) => style !== 'dot'

/** A blink closes the eyes for this part of the animation loop (at least one frame). */
export const BLINK_LENGTH = 1 / 8

/**
 * True when an eye is closed at this phase of the loop. With `frames` (the number of frames in
 * the loop), the blink takes whole frames, at least one.
 */
export function isBlinking(blink: SpriteLayer['blink'], phase: number | undefined, frames?: number): boolean {
  if (!blink || phase === undefined) return false
  const t = (((phase / (2 * Math.PI)) % 1) + 1) % 1
  if (frames !== undefined && frames > 0) {
    const frame = Math.round(t * frames) % frames
    const first = Math.floor(blink.start * frames)
    const count = Math.max(1, Math.round(blink.length * frames))
    return (frame - first + frames) % frames < count
  }
  return (((t - blink.start) % 1) + 1) % 1 < blink.length
}

/** Outline cells around a set of eye cells: the 4 neighbors that are not part of the eye. */
function outlineAround(cells: SpriteCell[]): SpriteCell[] {
  const key = (x: number, y: number) => `${x},${y}`
  const inside = new Set(cells.map((cell) => key(cell.x, cell.y)))
  const ring = new Map<string, SpriteCell>()
  for (const { x, y } of cells) {
    for (const [nx, ny] of [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ]) {
      const k = key(nx, ny)
      if (!inside.has(k) && !ring.has(k)) ring.set(k, { x: nx, y: ny, role: 'outline', shade: 0 })
    }
  }
  return [...ring.values()]
}

/**
 * The eye layers for a sprite: eyes placed on the largest body layer, which is their parent, so
 * that they move with it. `eyeColors` is the number of colors in the eye palette. With `outline`,
 * each eye has a dark outline, as the body has.
 */
export function eyeLayers(
  layers: SpriteLayer[],
  frameWidth: number,
  frameHeight: number,
  eyes: EyeSettings,
  eyeColors: number,
  outline: boolean,
  rng: SeededRng,
): SpriteLayer[] {
  const fillCount = (layer: SpriteLayer) =>
    layer.cells.reduce((count, cell) => count + (cell.role === 'fill' ? 1 : 0), 0)
  const bodyIndices = layers.flatMap((layer, index) => (layer.kind === 'body' ? [index] : []))
  if (bodyIndices.length === 0) return []
  const main = bodyIndices.reduce((best, index) => (fillCount(layers[index]) > fillCount(layers[best]) ? index : best))

  // The body part of each cell (-1 for none), without the cells that holes and their outlines cover.
  const owner = new Int16Array(frameWidth * frameHeight).fill(-1)
  const bodyShade = new Int16Array(frameWidth * frameHeight)
  const inFrame = (cell: SpriteCell) => cell.x >= 0 && cell.y >= 0 && cell.x < frameWidth && cell.y < frameHeight
  for (const index of bodyIndices) {
    for (const cell of layers[index].cells) {
      if (cell.role === 'fill' && inFrame(cell)) {
        owner[cell.y * frameWidth + cell.x] = index
        bodyShade[cell.y * frameWidth + cell.x] = cell.shade
      }
    }
  }
  for (const layer of layers) {
    if (layer.kind === 'body') continue
    for (const cell of layer.cells) {
      if (inFrame(cell)) owner[cell.y * frameWidth + cell.x] = -1
    }
  }
  const areaOf = (accept: (index: number) => boolean) =>
    new Area(
      Uint8Array.from(owner, (index) => (index >= 0 && accept(index) ? 1 : 0)),
      frameWidth,
      frameHeight,
    )

  // First the largest body part; then all parts, for example two halves that are not connected.
  const areas = [areaOf((index) => index === main)]
  if (bodyIndices.length > 1) areas.push(areaOf(() => true))
  const placed = placeEyes(areas, eyes, frameWidth, frameHeight, rng)
  // The blink comes from the stream after the placement, so blinking does not move the eyes.
  const blink = eyes.blink && placed.length > 0 ? { start: rng.nextFloat(), length: BLINK_LENGTH } : undefined

  return placed.map((eye) => {
    const cells: SpriteCell[] = eyePixels(eyes.style, eye.size, eyeColors, eye.side).map(({ dx, dy, role, shade }) => {
      const x = eye.x + dx
      const y = eye.y + dy
      return { x, y, role, shade: role === 'lid' ? bodyShade[y * frameWidth + x] : shade }
    })
    // Lids first, then the outline (it makes the edge of a lid dark), then the open part of the eye.
    const lid = cells.filter((cell) => cell.role === 'lid')
    const open = cells.filter((cell) => cell.role !== 'lid')
    const ring = outline && hasOutline(eyes.style) ? outlineAround(open) : []
    const layer: SpriteLayer = {
      kind: 'eye',
      isEye: true,
      // An eye box is inside one body part (its cells are connected), so any of its cells gives the part.
      parent: owner[eye.y * frameWidth + eye.x],
      startTime: 0,
      cells: [...lid, ...ring, ...open],
    }
    if (blink) {
      // A closed eye: the body color over the whole eye and its outline, with a dark line on the
      // middle row. Outside the body, the outline stays (it is the outline of the body there).
      const line = Math.floor(eye.size / 2)
      layer.closedCells = layer.cells.map((cell) => {
        const index = cell.y * frameWidth + cell.x
        const inBody = inFrame(cell) && owner[index] === layer.parent
        const isLine = eye.size > 1 && cell.y === eye.y + line && cell.role !== 'outline'
        return inBody && !isLine
          ? { ...cell, role: 'lid', shade: bodyShade[index] }
          : { ...cell, role: 'outline', shade: 0 }
      })
      layer.blink = blink
    }
    return layer
  })
}
