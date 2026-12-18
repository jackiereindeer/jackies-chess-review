// Saves big downloads (the chess engine and the voice) in the browser, so they download
// only once. The browser refuses very large files in one piece, so they are kept in slices.
const SLICE = 64 * 1024 * 1024

const partName = (key: string, i: number) => `${key}${key.includes('?') ? '&' : '?'}part=${i}`

/** `name` is the drawer the files go in. Each kind of download has its own. */
export function createBigCache(name: string) {
  return {
    /** Returns the saved file, or undefined if any of it is missing or saving isn't possible here. */
    async match(key: string): Promise<Response | undefined> {
      try {
        const store = await caches.open(name)
        const head = await store.match(key)
        if (!head) return undefined
        const { parts, size } = (await head.json()) as { parts: number; size: number }
        const blobs: Blob[] = []
        for (let i = 0; i < parts; i++) {
          const part = await store.match(partName(key, i))
          if (!part) return undefined
          blobs.push(await part.blob())
        }
        const file = new Blob(blobs)
        if (file.size !== size) return undefined
        return new Response(file, { headers: { 'content-length': String(size) } })
      } catch {
        return undefined // some private windows have no storage; download again instead
      }
    },

    /** Saves a file. If there's no room, it cleans up after itself and carries on. */
    async put(key: string, response: Response): Promise<void> {
      const file = await response.blob()
      const parts = Math.ceil(file.size / SLICE)
      try {
        const store = await caches.open(name)
        try {
          for (let i = 0; i < parts; i++) {
            await store.put(partName(key, i), new Response(file.slice(i * SLICE, (i + 1) * SLICE)))
          }
          // Written last, so a half-finished save is never mistaken for a whole file.
          await store.put(key, new Response(JSON.stringify({ parts, size: file.size })))
        } catch (error) {
          for (let i = 0; i < parts; i++) await store.delete(partName(key, i))
          throw error
        }
      } catch (error) {
        console.warn(`[storage] Couldn't save a download: ${(error as Error).message}`)
      }
    },
  }
}
