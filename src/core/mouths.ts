import { clamp } from './math.ts'
import { Area } from './placement.ts'
import type { SeededRng } from './rng.ts'
import type { CellRole, SpriteCell, SpriteLayer } from './types.ts'

// A mouth that the generator places below the eyes (see docs/design/mouths.md).

export type MouthStyle = 'none' | 'line' | 'smile' | 'frown' | 'open' | 'fangs' | 'grin'

export const MOUTH_STYLES: MouthStyle[] = ['none', 'line', 'smile', 'frown', 'open', 'fangs', 'grin']
export const MIN_MOUTH_SIZE = 2
export const MAX_MOUTH_SIZE = 8

export interface MouthSettings {
  style: MouthStyle
  /** The mouth width in pixels for a 32-pixel frame (2 to 8). Larger frames scale it as the eyes. */
  size: number
}

/** Mouth settings in their valid ranges. Missing or invalid values get a default. */
export function sanitizeMouth(mouth: Partial<MouthSettings>): MouthSettings {
  const size = mouth.size === undefined || !Number.isFinite(mouth.size) ? 4 : Math.round(mouth.size)
  return {
    style: mouth.style && MOUTH_STYLES.includes(mouth.style) ? mouth.style : 'smile',
    size: clamp(size, MIN_MOUTH_SIZE, MAX_MOUTH_SIZE),
  }
}

/** The mouth width in pixels for a frame, scaled as the eye size. */
export function mouthWidth(size: number, frameWidth: number, frameHeight: number): number {
  return Math.max(MIN_MOUTH_SIZE, Math.round(size * Math.sqrt(Math.min(frameWidth, frameHeight) / 32)))
}

/** The mouth height for a style and a width. A mouth of 2 pixels is a short line. */
export function mouthHeight(style: MouthStyle, width: number): number {
  if (width <= 2 || style === 'line') return 1
  if (style === 'smile' || style === 'frown') return 2
  return width >= 6 ? 3 : 2
}

// Placement ----------------------------------------------------------------------------------

export interface PlacedMouth {
  x: number
  y: number
  width: number
  height: number
}

/** Candidates with a score within this value of the best score are equally good. */
const SCORE_TOLERANCE = 0.06

function pick<T extends { score: number }>(candidates: T[], rng: SeededRng): T | undefined {
  if (candidates.length === 0) return undefined
  const best = candidates.reduce((max, candidate) => Math.max(max, candidate.score), Number.NEGATIVE_INFINITY)
  const near = candidates.filter((candidate) => candidate.score >= best - SCORE_TOLERANCE)
  return near[rng.randi(near.length)]
}

/**
 * Place a mouth in the area, with its top row at `top` or lower; `target` is the best top row.
 * The mouth is centered on the axis. The fallbacks are, in this order: no margin, a smaller
 * mouth (down to 2 pixels), a position near the axis, and no mouth.
 */
export function placeMouth(
  area: Area,
  style: MouthStyle,
  startWidth: number,
  top: number,
  target: number,
  rng: SeededRng,
): PlacedMouth | undefined {
  if (area.empty) return undefined
  const { width: frameWidth, height: frameHeight } = area
  const bodyWidth = Math.max(1, area.maxX - area.minX + 1)
  const bodyHeight = Math.max(1, area.maxY - area.minY + 1)
  const first = Math.max(0, top)

  for (let width = startWidth; width >= MIN_MOUTH_SIZE; width--) {
    // On the axis, the width needs the parity of the frame width.
    if ((frameWidth - width) % 2 !== 0) continue
    const height = mouthHeight(style, width)
    const x = (frameWidth - width) / 2
    for (const margin of [1, 0]) {
      const candidates: Array<{ y: number; score: number }> = []
      for (let y = first; y + height <= frameHeight; y++) {
        if (area.fitsRect(x, y, width, height, margin))
          candidates.push({ y, score: -Math.abs(y - target) / bodyHeight })
      }
      const choice = pick(candidates, rng)
      if (choice) return { x, y: choice.y, width, height }
    }
  }

  // No centered mouth fits: the best position near the axis.
  for (let width = startWidth; width >= MIN_MOUTH_SIZE; width--) {
    const height = mouthHeight(style, width)
    const candidates: Array<{ x: number; y: number; score: number }> = []
    for (let y = first; y + height <= frameHeight; y++) {
      for (let x = 0; x + width <= frameWidth; x++) {
        if (!area.fitsRect(x, y, width, height)) continue
        const offAxis = Math.abs(2 * x + width - frameWidth) / 2 / bodyWidth
        candidates.push({ x, y, score: -Math.abs(y - target) / bodyHeight - offAxis })
      }
    }
    const choice = pick(candidates, rng)
    if (choice) return { x: choice.x, y: choice.y, width, height }
  }
  return undefined
}

// Drawing ------------------------------------------------------------------------------------

interface MouthPixel {
  dx: number
  dy: number
  role: CellRole
  shade: number
}

/**
 * The pixels of a mouth, in its width × height box. Dark pixels are a dark version of the accent
 * color (role `pupil`, as the pupil of an eye). Teeth are the lightest accent color, and a tongue
 * is a middle accent color. `colors` is the number of accent colors.
 */
export function mouthPixels(style: MouthStyle, width: number, height: number, colors: number): MouthPixel[] {
  const middle = Math.round((colors - 1) / 2)
  const light = colors - 1
  const tongue = Math.round((colors - 1) * 0.6)
  const ends = (dx: number) => dx === 0 || dx === width - 1
  const corner = (dx: number, dy: number) => ends(dx) && (dy === 0 || dy === height - 1)
  // Fangs hang from the top row: at the corners of a small mouth, 1 pixel inside a larger one.
  const fang = (dx: number) => (width <= 4 ? ends(dx) : dx === 1 || dx === width - 2)
  const pixels: MouthPixel[] = []
  for (let dy = 0; dy < height; dy++) {
    for (let dx = 0; dx < width; dx++) {
      let role: CellRole | undefined = 'pupil'
      let shade = middle
      if (height === 1) {
        role = 'pupil'
      } else if (style === 'smile') {
        // The ends are one row higher than the middle.
        role = (dy === 0 ? ends(dx) : !ends(dx)) ? 'pupil' : undefined
      } else if (style === 'frown') {
        role = (dy === 0 ? !ends(dx) : ends(dx)) ? 'pupil' : undefined
      } else if (style === 'open') {
        if (height >= 3 && width >= 5 && corner(dx, dy)) role = undefined
        else if (dy === height - 1 && !ends(dx)) [role, shade] = ['fill', tongue]
      } else if (style === 'fangs') {
        if (fang(dx) && dy < height - 1) [role, shade] = ['fill', light]
      } else if (style === 'grin') {
        // Rows of teeth with a dark row between the upper and the lower teeth, and a gap every 3 pixels.
        const teethRow = dy === 0 || (height >= 3 && dy === height - 1)
        if (teethRow && !(width >= 6 && dx % 3 === 2)) [role, shade] = ['fill', light]
      }
      if (role) pixels.push({ dx, dy, role, shade })
    }
  }
  return pixels
}

/** The 4-neighbor cells around a box: an outline for teeth. */
function ringAround(x: number, y: number, width: number, height: number): SpriteCell[] {
  const ring: SpriteCell[] = []
  for (let dx = 0; dx < width; dx++) {
    ring.push(
      { x: x + dx, y: y - 1, role: 'outline', shade: 0 },
      { x: x + dx, y: y + height, role: 'outline', shade: 0 },
    )
  }
  for (let dy = 0; dy < height; dy++) {
    ring.push(
      { x: x - 1, y: y + dy, role: 'outline', shade: 0 },
      { x: x + width, y: y + dy, role: 'outline', shade: 0 },
    )
  }
  return ring
}

/** The cells of the layers other than `part`, so that a mouth does not cover them. */
function areaOfPart(layers: SpriteLayer[], part: number, frameWidth: number, frameHeight: number): Area {
  const mask = new Uint8Array(frameWidth * frameHeight)
  const inFrame = (cell: SpriteCell) => cell.x >= 0 && cell.y >= 0 && cell.x < frameWidth && cell.y < frameHeight
  for (const cell of layers[part].cells) {
    if (cell.role === 'fill' && inFrame(cell)) mask[cell.y * frameWidth + cell.x] = 1
  }
  layers.forEach((layer, index) => {
    if (index === part) return
    for (const cell of layer.cells) {
      if (inFrame(cell)) mask[cell.y * frameWidth + cell.x] = 0
    }
  })
  return new Area(mask, frameWidth, frameHeight)
}

/**
 * The mouth layer for a sprite, or none. The mouth goes on the body part of the eyes (or on the
 * largest body part without eyes), below the eyes, and moves with that part.
 */
export function mouthLayers(
  layers: SpriteLayer[],
  frameWidth: number,
  frameHeight: number,
  mouth: MouthSettings,
  accentColors: number,
  outline: boolean,
  rng: SeededRng,
): SpriteLayer[] {
  if (mouth.style === 'none') return []
  const fillCount = (layer: SpriteLayer) =>
    layer.cells.reduce((count, cell) => count + (cell.role === 'fill' ? 1 : 0), 0)
  const bodies = layers.flatMap((layer, index) => (layer.kind === 'body' ? [index] : []))
  if (bodies.length === 0) return []
  const eyes = layers.filter((layer) => layer.isEye)
  const part =
    eyes.length > 0
      ? eyes[0].parent
      : bodies.reduce((best, index) => (fillCount(layers[index]) > fillCount(layers[best]) ? index : best))
  const area = areaOfPart(layers, part, frameWidth, frameHeight)
  if (area.empty) return []

  // Below the lowest eye of the part (with its outline) and 1 pixel of body; the best row is a
  // quarter of the way from there to the bottom of the body. Without eyes, 55 % of the body height.
  const faceEyes = eyes.filter((eye) => eye.parent === part)
  const bodyHeight = area.maxY - area.minY + 1
  let top = area.minY
  let target = area.minY + Math.round(bodyHeight * 0.55) - 1
  if (faceEyes.length > 0) {
    top = Math.max(...faceEyes.flatMap((eye) => eye.cells.map((cell) => cell.y))) + 2
    target = top + Math.round((area.maxY - top) * 0.25)
  }

  const width = mouthWidth(mouth.size, frameWidth, frameHeight)
  const placed = placeMouth(area, mouth.style, width, top, target, rng)
  if (!placed) return []
  const cells: SpriteCell[] = mouthPixels(mouth.style, placed.width, placed.height, accentColors).map(
    ({ dx, dy, role, shade }) => ({ x: placed.x + dx, y: placed.y + dy, role, shade }),
  )
  // Teeth of a grin need a dark outline, as the eyes have one.
  const ring =
    outline && mouth.style === 'grin' && placed.height > 1
      ? ringAround(placed.x, placed.y, placed.width, placed.height)
      : []
  return [{ kind: 'mouth', isEye: false, parent: part, startTime: 0, cells: [...ring, ...cells] }]
}
