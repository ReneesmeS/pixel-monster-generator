// localStorage can throw (for example, when the browser blocks site data). Then the app keeps
// the values in memory for this visit, and it continues to work.

const memory = new Map<string, string>()

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null
  } catch {
    return memory.get(key) ?? null
  }
}

export function writeStorage(key: string, value: string): void {
  memory.set(key, value)
  try {
    localStorage.setItem(key, value)
  } catch {
    // The value stays in memory.
  }
}
