// Downloads the engine's big file (99 MB) once and keeps it. Browsers don't hold on to
// files this size by themselves, so without this every new game would download it again.
import { createBigCache } from './bigCache.ts'

// Filled in by vite.config.ts. A new engine version gets a new address and a fresh download.
declare const __ENGINE_VERSION__: string

const FOLDER = `${import.meta.env.BASE_URL}engine/stockfish-19-single`
const STORE = `chess-engine-${__ENGINE_VERSION__}`

let file: Promise<string> | null = null // shared, so two engines never download it twice

async function load(): Promise<string> {
  const url = `${FOLDER}.wasm?v=${__ENGINE_VERSION__}`
  const cache = createBigCache(STORE)
  let response = await cache.match(url)
  if (!response) {
    response = await fetch(url)
    if (!response.ok) throw new Error('The chess engine failed to load.')
    void cache.put(url, response.clone())
    void forgetOldEngines()
  }
  // A "blob URL" is a temporary address for data the page already has.
  return URL.createObjectURL(new Blob([await response.blob()], { type: 'application/wasm' }))
}

async function forgetOldEngines() {
  if (!('caches' in globalThis)) return
  for (const name of await caches.keys()) {
    if (name.startsWith('chess-engine-') && name !== STORE) await caches.delete(name)
  }
}

/** The address to start an engine from. The part after "#" tells it where its big file is. */
export async function engineUrl(): Promise<string> {
  file ??= load().catch(() => {
    file = null // let the next game try again
    throw new Error('The chess engine failed to load. Check your connection and start a new game.')
  })
  return `${FOLDER}.js?v=${__ENGINE_VERSION__}#${encodeURIComponent(await file)}`
}
