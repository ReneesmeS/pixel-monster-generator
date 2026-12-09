import { deflateSync } from 'node:zlib'
import type { Raster } from '../src/render/rasterize.ts'

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Uint8Array): Buffer {
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const out = Buffer.alloc(typeAndData.length + 8)
  out.writeUInt32BE(data.length, 0)
  typeAndData.copy(out, 4)
  out.writeUInt32BE(crc32(typeAndData), typeAndData.length + 4)
  return out
}

/** Encode a raster as an 8-bit RGBA PNG file. */
export function encodePng(image: Raster): Buffer {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(image.width, 0)
  header.writeUInt32BE(image.height, 4)
  header[8] = 8 // bit depth
  header[9] = 6 // color type: RGBA

  const stride = image.width * 4
  const rows = Buffer.alloc((stride + 1) * image.height)
  for (let y = 0; y < image.height; y++) {
    rows[y * (stride + 1)] = 0 // filter: none
    rows.set(image.data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1)
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', new Uint8Array(0)),
  ])
}

/** A new raster with every pixel set to one RGBA color. */
export function createRaster(width: number, height: number, rgba: [number, number, number, number]): Raster {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) {
    data.set(rgba, i)
  }
  return { width, height, data }
}

/** Copy `source` into `target` at (left, top), scaled up by `scale`. Transparent pixels are skipped. */
export function drawScaled(target: Raster, source: Raster, left: number, top: number, scale: number): void {
  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < source.width; x++) {
      const from = (y * source.width + x) * 4
      if (source.data[from + 3] === 0) {
        continue
      }
      const pixel = source.data.subarray(from, from + 4)
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const tx = left + x * scale + dx
          const ty = top + y * scale + dy
          if (tx >= 0 && ty >= 0 && tx < target.width && ty < target.height) {
            target.data.set(pixel, (ty * target.width + tx) * 4)
          }
        }
      }
    }
  }
}
