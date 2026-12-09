/**
 * Make an independent seed for one part of the generator (for example, the eye palette),
 * so that each part has its own random stream. Uses the MurmurHash3 finalizer.
 */
export function deriveSeed(seed: number, stream: number): number {
  let h = (seed ^ Math.imul(stream + 1, 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

export class SeededRng {
  private state: number

  constructor(seed: number) {
    // Scramble the seed, so that small or similar seeds (1, 2, 3, ...) give unrelated streams.
    // xorshift32 needs a state that is not 0.
    this.state = deriveSeed(seed >>> 0, 0) || 0x6d2b79f5
  }

  nextUInt32(): number {
    let x = this.state
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    this.state = x >>> 0
    return this.state
  }

  /** A number from 0 (included) to 1 (not included). */
  nextFloat(): number {
    return this.nextUInt32() / 0x100000000
  }

  randfRange(min: number, max: number): number {
    return min + (max - min) * this.nextFloat()
  }

  randi(maxExclusive?: number): number {
    const value = this.nextUInt32() >>> 0
    if (maxExclusive == null) {
      return value
    }
    if (maxExclusive <= 0) {
      return 0
    }
    return value % maxExclusive
  }

  /** True with the given probability (0 to 1). */
  chance(probability: number): boolean {
    return this.nextFloat() < probability
  }
}
