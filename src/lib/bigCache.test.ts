import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { createBigCache } from './bigCache.ts'

// A stand-in for the browser's storage, which Node doesn't have.
function fakeStorage(refuse: (key: string) => boolean = () => false) {
  const files = new Map<string, Response>()
  const store = {
    match: async (key: string) => files.get(key)?.clone(),
    put: async (key: string, response: Response) => {
      if (refuse(key)) throw new Error('full')
      files.set(key, response)
    },
    delete: async (key: string) => files.delete(key),
  }
  Object.assign(globalThis, { caches: { open: async () => store } })
  return files
}
afterEach(() => void Reflect.deleteProperty(globalThis, 'caches'))

test('a big file is saved in slices and comes back whole', async () => {
  const files = fakeStorage()
  const big = new Uint8Array(70 * 1024 * 1024)
  big[big.length - 1] = 7
  const cache = createBigCache('test')
  assert.equal(await cache.match('/big?v=1'), undefined)
  await cache.put('/big?v=1', new Response(big))
  assert.deepEqual([...files.keys()], ['/big?v=1&part=0', '/big?v=1&part=1', '/big?v=1'])
  const back = new Uint8Array(await (await cache.match('/big?v=1'))!.arrayBuffer())
  assert.deepEqual([back.length, back.at(-1)], [big.length, 7])
  files.delete('/big?v=1&part=1')
  assert.equal(await cache.match('/big?v=1'), undefined) // incomplete, so not used
})

test('full or missing storage is not an error and leaves nothing behind', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const files = fakeStorage((key) => key === '/f')
  const cache = createBigCache('test')
  await cache.put('/f', new Response('data'))
  assert.equal(files.size, 0)
  Reflect.deleteProperty(globalThis, 'caches')
  await cache.put('/f', new Response('data'))
  assert.equal(await cache.match('/f'), undefined)
})
