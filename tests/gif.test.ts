import { describe, expect, it } from 'vitest'
import { SeededRng } from '../src/core/rng.ts'
import { encodeGif, gifDelays } from '../src/render/gif.ts'
import { DEFAULT_MOTION, type Raster, rasterizeSprite } from '../src/render/rasterize.ts'
import { scaleRaster } from '../src/render/sheet.ts'
import { appSprite, seedAt } from '../tools/presets.ts'

// A small GIF decoder for the output of encodeGif: one global color table, full frames, no interlace.
// It follows the decoder side of the format, so it is an independent check of the encoder.

interface DecodedFrame {
  delay: number
  disposal: number
  transparent: number
  pixels: Uint8ClampedArray
}

function lzwDecode(data: Uint8Array, minCodeSize: number, pixelCount: number): number[] {
  const clearCode = 1 << minCodeSize
  const endCode = clearCode + 1
  let codeSize = minCodeSize + 1
  let dictionary: number[][] = []
  const reset = () => {
    dictionary = Array.from({ length: clearCode + 2 }, (_, i) => (i < clearCode ? [i] : []))
    codeSize = minCodeSize + 1
  }
  reset()
  const out: number[] = []
  let previous: number[] | null = null
  let bit = 0
  while (bit + codeSize <= data.length * 8) {
    let code = 0
    for (let b = 0; b < codeSize; b++, bit++) {
      code |= ((data[bit >> 3] >> (bit & 7)) & 1) << b
    }
    if (code === clearCode) {
      reset()
      previous = null
      continue
    }
    if (code === endCode) break
    let entry: number[]
    if (code < dictionary.length) {
      entry = dictionary[code]
    } else if (code === dictionary.length && previous) {
      entry = [...previous, previous[0]]
    } else {
      throw new Error(`Invalid LZW code ${code}`)
    }
    for (const value of entry) out.push(value)
    if (previous && dictionary.length < 4096) dictionary.push([...previous, entry[0]])
    previous = entry
    if (dictionary.length === 1 << codeSize && codeSize < 12) codeSize++
  }
  expect(out.length).toBe(pixelCount)
  return out
}

function decodeGif(bytes: Uint8Array) {
  let p = 0
  const u8 = () => bytes[p++]
  const u16 = () => {
    p += 2
    return bytes[p - 2] | (bytes[p - 1] << 8)
  }
  const subBlocks = () => {
    const parts: number[] = []
    for (let size = u8(); size > 0; size = u8()) {
      for (let i = 0; i < size; i++) parts.push(u8())
    }
    return Uint8Array.from(parts)
  }
  const header = String.fromCharCode(...bytes.slice(0, 6))
  p = 6
  const width = u16()
  const height = u16()
  const packed = u8()
  u8() // background color index
  u8() // pixel aspect ratio
  const tableSize = packed & 0x80 ? 1 << ((packed & 7) + 1) : 0
  const table = bytes.slice(p, p + 3 * tableSize)
  p += 3 * tableSize

  let loop: number | undefined
  let control = { delay: 0, disposal: 0, transparent: -1 }
  const frames: DecodedFrame[] = []
  for (;;) {
    const block = u8()
    if (block === 0x3b) break
    if (block === 0x21) {
      const label = u8()
      const data = subBlocks()
      // NETSCAPE2.0: 11 bytes of name, then 1 and the loop count (0 = forever).
      if (label === 0xff && String.fromCharCode(...data.slice(0, 11)) === 'NETSCAPE2.0') {
        loop = data[12] | (data[13] << 8)
      }
      if (label === 0xf9) {
        control = {
          disposal: (data[0] >> 2) & 7,
          delay: data[1] | (data[2] << 8),
          transparent: data[0] & 1 ? data[3] : -1,
        }
      }
      continue
    }
    expect(block).toBe(0x2c)
    expect([u16(), u16(), u16(), u16(), u8()]).toEqual([0, 0, width, height, 0])
    const minCodeSize = u8()
    const indices = lzwDecode(subBlocks(), minCodeSize, width * height)
    const pixels = new Uint8ClampedArray(width * height * 4)
    indices.forEach((index, i) => {
      if (index === control.transparent) return
      pixels.set([table[3 * index], table[3 * index + 1], table[3 * index + 2], 255], 4 * i)
    })
    frames.push({ ...control, pixels })
    control = { delay: 0, disposal: 0, transparent: -1 }
  }
  return { header, width, height, tableSize, loop, frames }
}

/** The pixels that a GIF can show: transparent (all zero) or opaque. */
function asGifPixels(raster: Raster): Uint8ClampedArray {
  const out = new Uint8ClampedArray(raster.data.length)
  for (let i = 0; i < out.length; i += 4) {
    if (raster.data[i + 3] >= 128) out.set([raster.data[i], raster.data[i + 1], raster.data[i + 2], 255], i)
  }
  return out
}

function raster(width: number, height: number, color: (x: number, y: number) => number[]): Raster {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(color(x, y), 4 * (y * width + x))
  }
  return { width, height, data }
}

describe('GIF export', () => {
  it('encodes a sprite animation that decodes to the same pixels', () => {
    const sprite = appSprite(seedAt(3))
    const frames = Array.from({ length: 16 }, (_, i) =>
      scaleRaster(rasterizeSprite(sprite, { phase: (i / 16) * Math.PI * 2, motion: DEFAULT_MOTION }), 2),
    )
    const delays = gifDelays(16, 16)
    const bytes = encodeGif(frames, delays)
    const gif = decodeGif(bytes)
    expect(gif.header).toBe('GIF89a')
    expect([gif.width, gif.height]).toEqual([64, 64])
    expect(gif.loop).toBe(0)
    expect(gif.frames).toHaveLength(16)
    gif.frames.forEach((frame, i) => {
      expect(frame.delay).toBe(delays[i])
      expect(frame.disposal).toBe(2)
      expect(frame.transparent).toBe(0)
      expect(frame.pixels).toEqual(asGifPixels(frames[i]))
    })
  })

  it('keeps the most frequent colors when a GIF has more than 255 colors, and uses the nearest color for the others', () => {
    // 255 frequent colors (4 pixels each), 45 rare colors (1 pixel each), and transparent pixels.
    const frequent = Array.from({ length: 255 }, (_, i) => [i, 255 - i, (i * 7) % 256, 255])
    const rare = Array.from({ length: 45 }, (_, i) => [(i * 5 + 2) % 256, (i * 11 + 1) % 256, (i * 13) % 256, 255])
    const pixels = [...frequent.flatMap((color) => [color, color, color, color]), ...rare, [0, 0, 0, 0]]
    const frame = raster(pixels.length, 1, (x) => pixels[x])
    const gif = decodeGif(encodeGif([frame], [10]))
    const decoded = gif.frames[0].pixels
    const at = (x: number) => Array.from(decoded.slice(4 * x, 4 * x + 4))
    frequent.forEach((color, i) => {
      expect(at(4 * i)).toEqual(color)
    })
    const distance = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
    rare.forEach((color, i) => {
      const best = Math.min(...frequent.map((other) => distance(color, other)))
      expect(distance(color, at(4 * frequent.length + i))).toBe(best)
    })
    expect(at(pixels.length - 1)).toEqual([0, 0, 0, 0])
  })

  it('starts a new code table when the table is full', () => {
    const rng = new SeededRng(7)
    const colors = Array.from({ length: 64 }, (_, i) => [i * 4, 255 - i * 4, (i * 37) % 256, 255])
    const frames = [0, 1].map(() => raster(160, 120, () => colors[rng.randi(colors.length)]))
    const gif = decodeGif(encodeGif(frames, [5, 5]))
    expect(gif.frames.map((frame) => frame.pixels)).toEqual(frames.map(asGifPixels))
  })

  it('encodes a GIF without transparent pixels and a GIF with one color', () => {
    const opaque = raster(5, 3, (x, y) => [x * 50, y * 100, 7, 255])
    const gif = decodeGif(encodeGif([opaque], [4]))
    expect(gif.frames[0].transparent).toBe(-1)
    expect(gif.frames[0].pixels).toEqual(opaque.data)
    const single = raster(4, 4, () => [9, 8, 7, 255])
    expect(decodeGif(encodeGif([single], [4])).frames[0].pixels).toEqual(single.data)
  })

  it('needs frames of the same size', () => {
    expect(() => encodeGif([], [])).toThrow()
    expect(() => encodeGif([raster(2, 2, () => [0, 0, 0, 255]), raster(3, 2, () => [0, 0, 0, 255])], [5, 5])).toThrow()
  })

  it('gives delays in hundredths of a second without a rounding drift', () => {
    expect(gifDelays(16, 16).reduce((sum, delay) => sum + delay, 0)).toBe(100)
    expect(gifDelays(3, 3)).toEqual([33, 34, 33])
    expect(gifDelays(4, 60).every((delay) => delay >= 2)).toBe(true)
  })
})
