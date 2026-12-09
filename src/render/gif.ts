import type { Raster } from './rasterize.ts'

// An animated GIF (GIF89a) encoder for pixel art. The frames share one color table. A GIF has no
// partial transparency: a pixel with an alpha below ALPHA_THRESHOLD is transparent, the others are opaque.

const ALPHA_THRESHOLD = 128
/** The largest color table of a GIF. */
const MAX_COLORS = 256
/** LZW codes have at most 12 bits, so the code table has at most 4096 codes. */
const MAX_CODES = 4096

/**
 * Frame delays for a GIF, in hundredths of a second (the unit of the format). The rounding error
 * does not add up: frame i ends at round((i + 1) × 100 / fps). Browsers play a delay below 2 as a
 * slow default, so the minimum is 2.
 */
export function gifDelays(frameCount: number, fps: number): number[] {
  const step = 100 / Math.max(1, fps)
  return Array.from({ length: frameCount }, (_, i) => Math.max(2, Math.round((i + 1) * step) - Math.round(i * step)))
}

/** A growable byte buffer. */
class Bytes {
  private data = new Uint8Array(4096)
  length = 0

  push(...values: number[]): void {
    for (const value of values) {
      if (this.length === this.data.length) {
        const bigger = new Uint8Array(this.data.length * 2)
        bigger.set(this.data)
        this.data = bigger
      }
      this.data[this.length++] = value
    }
  }

  u16(value: number): void {
    this.push(value & 0xff, (value >> 8) & 0xff)
  }

  text(value: string): void {
    this.push(...Array.from(value, (char) => char.charCodeAt(0)))
  }

  append(values: Uint8Array): void {
    for (const value of values) this.push(value)
  }

  /** The bytes from `start` to `end`. */
  slice(start = 0, end = this.length): Uint8Array<ArrayBuffer> {
    return this.data.slice(start, end)
  }
}

const rgbKey = (data: Uint8ClampedArray, i: number) => (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]

interface ColorTable {
  /** The table, 3 bytes (r, g, b) for each of its 2^bits entries. */
  rgb: Uint8Array
  bits: number
  /** The index of the transparent color, or -1 when no pixel is transparent. */
  transparent: number
  indexOf(key: number): number
}

/**
 * One color table for all frames. Index 0 is for the transparent pixels (when there are any).
 * With more opaque colors than the table can hold, the most frequent colors stay, and each other
 * color uses the nearest color that stays.
 */
function buildColorTable(frames: Raster[]): ColorTable {
  const counts = new Map<number, number>()
  let hasTransparent = false
  for (const { data } of frames) {
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < ALPHA_THRESHOLD) {
        hasTransparent = true
      } else {
        const key = rgbKey(data, i)
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
    }
  }

  const room = MAX_COLORS - (hasTransparent ? 1 : 0)
  let kept = [...counts.keys()]
  if (kept.length > room) {
    kept = kept.sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0)).slice(0, room)
  }
  const first = hasTransparent ? 1 : 0
  const index = new Map(kept.map((key, i) => [key, first + i]))
  const entries = Math.max(2, first + kept.length)
  const bits = Math.max(1, Math.ceil(Math.log2(entries)))

  const rgb = new Uint8Array(3 * (1 << bits))
  kept.forEach((key, i) => {
    rgb.set([(key >> 16) & 0xff, (key >> 8) & 0xff, key & 0xff], 3 * (first + i))
  })

  const nearest = (key: number) => {
    let best = first
    let bestDistance = Number.POSITIVE_INFINITY
    kept.forEach((other, i) => {
      const dr = ((key >> 16) & 0xff) - ((other >> 16) & 0xff)
      const dg = ((key >> 8) & 0xff) - ((other >> 8) & 0xff)
      const db = (key & 0xff) - (other & 0xff)
      const distance = dr * dr + dg * dg + db * db
      if (distance < bestDistance) {
        bestDistance = distance
        best = first + i
      }
    })
    index.set(key, best)
    return best
  }

  return { rgb, bits, transparent: hasTransparent ? 0 : -1, indexOf: (key) => index.get(key) ?? nearest(key) }
}

/** The color-table index of each pixel of a frame. */
function frameIndices(frame: Raster, colors: ColorTable): Uint8Array {
  const { data } = frame
  const indices = new Uint8Array(frame.width * frame.height)
  for (let p = 0, i = 0; p < indices.length; p++, i += 4) {
    indices[p] = data[i + 3] < ALPHA_THRESHOLD ? colors.transparent : colors.indexOf(rgbKey(data, i))
  }
  return indices
}

/**
 * The LZW code table. It maps (prefix code, next index) to a code; a key is prefix × 256 + index.
 * An entry stores generation × MAX_CODES + code, and it is valid only for the current generation.
 * Thus a new table is a new generation, and the array is not cleared.
 */
interface CodeTable {
  entries: Int32Array
  generation: number
}

/**
 * LZW-compress the indices and write them as GIF image data: the minimum code size, then
 * sub-blocks of at most 255 bytes, then an empty sub-block.
 */
function writeImageData(out: Bytes, indices: Uint8Array, minCodeSize: number, table: CodeTable): void {
  const clearCode = 1 << minCodeSize
  const endCode = clearCode + 1
  let codeSize = minCodeSize + 1
  let nextCode = endCode + 1
  const { entries } = table
  let generation = ++table.generation

  const stream = new Bytes()
  let bitBuffer = 0
  let bitCount = 0
  const emit = (code: number) => {
    bitBuffer |= code << bitCount
    bitCount += codeSize
    while (bitCount >= 8) {
      stream.push(bitBuffer & 0xff)
      bitBuffer >>>= 8
      bitCount -= 8
    }
  }

  emit(clearCode)
  let prefix = indices[0]
  for (let i = 1; i < indices.length; i++) {
    const next = indices[i]
    const key = prefix * 256 + next
    const entry = entries[key]
    if (entry !== 0 && Math.floor(entry / MAX_CODES) === generation) {
      prefix = entry % MAX_CODES
      continue
    }
    emit(prefix)
    if (nextCode === MAX_CODES) {
      // The table is full: start again with a new table.
      emit(clearCode)
      generation = ++table.generation
      nextCode = endCode + 1
      codeSize = minCodeSize + 1
    } else {
      // A larger code size starts with the first code that does not fit in the current size.
      if (nextCode >= 1 << codeSize) codeSize++
      entries[key] = generation * MAX_CODES + nextCode++
    }
    prefix = next
  }
  emit(prefix)
  emit(endCode)
  if (bitCount > 0) stream.push(bitBuffer & 0xff)

  out.push(minCodeSize)
  for (let start = 0; start < stream.length; start += 255) {
    const end = Math.min(start + 255, stream.length)
    out.push(end - start)
    out.append(stream.slice(start, end))
  }
  out.push(0)
}

/**
 * Encode frames of the same size as an animated GIF that plays in a loop. `delays` has one delay
 * for each frame, in hundredths of a second (see `gifDelays`).
 */
export function encodeGif(frames: Raster[], delays: number[]): Uint8Array<ArrayBuffer> {
  if (frames.length === 0) {
    throw new Error('A GIF needs at least one frame.')
  }
  const { width, height } = frames[0]
  if (frames.some((frame) => frame.width !== width || frame.height !== height)) {
    throw new Error('All frames of a GIF must have the same size.')
  }

  const colors = buildColorTable(frames)
  const minCodeSize = Math.max(2, colors.bits)
  const table: CodeTable = { entries: new Int32Array(MAX_CODES * 256), generation: 0 }
  const transparentIndex = Math.max(0, colors.transparent)
  const out = new Bytes()

  // Header and logical screen: a global color table with 2^bits entries and 8-bit color resolution.
  out.text('GIF89a')
  out.u16(width)
  out.u16(height)
  out.push(0x80 | 0x70 | (colors.bits - 1), transparentIndex, 0)
  out.append(colors.rgb)

  // NETSCAPE2.0 application extension: play the animation in a loop (0 = forever).
  out.push(0x21, 0xff, 0x0b)
  out.text('NETSCAPE2.0')
  out.push(0x03, 0x01, 0x00, 0x00, 0x00)

  frames.forEach((frame, i) => {
    // Graphic control extension: clear the frame before the next one (disposal 2), the delay and the transparent index.
    out.push(0x21, 0xf9, 0x04, (2 << 2) | (colors.transparent >= 0 ? 1 : 0))
    out.u16(Math.max(0, Math.round(delays[i] ?? 10)))
    out.push(transparentIndex, 0x00)
    // Image descriptor: the full frame, no local color table, not interlaced.
    out.push(0x2c)
    out.u16(0)
    out.u16(0)
    out.u16(width)
    out.u16(height)
    out.push(0x00)
    writeImageData(out, frameIndices(frame, colors), minCodeSize, table)
  })

  out.push(0x3b)
  return out.slice()
}
