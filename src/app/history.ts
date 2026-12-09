/**
 * Back and forward through monsters. An entry is an encoded state.
 * A new monster adds an entry. A change of settings replaces the current entry.
 */
export class MonsterHistory {
  private entries: string[] = []
  private index = -1
  private readonly limit: number

  constructor(limit = 200) {
    this.limit = limit
  }

  get current(): string | undefined {
    return this.entries[this.index]
  }

  get canGoBack(): boolean {
    return this.index > 0
  }

  get canGoForward(): boolean {
    return this.index < this.entries.length - 1
  }

  /** Add an entry after the current one. The entries after the current one are removed. */
  push(entry: string): void {
    if (entry === this.current) {
      return
    }
    this.entries.splice(this.index + 1)
    this.entries.push(entry)
    if (this.entries.length > this.limit) {
      this.entries.shift()
    }
    this.index = this.entries.length - 1
  }

  /** Replace the current entry, for example after a change of settings. */
  replace(entry: string): void {
    if (this.index < 0) {
      this.push(entry)
    } else {
      this.entries[this.index] = entry
    }
  }

  back(): string | undefined {
    if (!this.canGoBack) {
      return undefined
    }
    this.index--
    return this.current
  }

  forward(): string | undefined {
    if (!this.canGoForward) {
      return undefined
    }
    this.index++
    return this.current
  }
}
