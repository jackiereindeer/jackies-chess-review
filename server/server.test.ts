import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { brotliCompressSync } from 'node:zlib'
import { createApp } from './app.ts'
import { createLimiter } from './limit.ts'

test('the limit counts per visitor and per day, then starts over', () => {
  let time = 0
  const allow = createLimiter({ perMinute: 2, perVisitorDay: 9, perDay: 3 }, () => time)
  assert.deepEqual([allow('a'), allow('a'), allow('a')], [true, true, false])
  assert.equal(allow('b'), true)
  assert.equal(allow('c'), false) // the day's total is used up
  time = 24 * 60 * 60 * 1000
  assert.equal(allow('a'), true)
})

test('one visitor cannot use up the whole day', () => {
  let time = 0
  const allow = createLimiter({ perMinute: 2, perVisitorDay: 3, perDay: 10 }, () => time)
  assert.deepEqual([allow('a'), allow('a')], [true, true])
  time = 60_000
  assert.deepEqual([allow('a'), allow('a'), allow('b')], [true, false, true])
})

test('the online server hands out the site, guards other files and limits the coach', async () => {
  const base = mkdtempSync(join(tmpdir(), 'chess-server-'))
  const root = join(base, 'dist')
  mkdirSync(join(root, 'engine'), { recursive: true })
  writeFileSync(join(base, 'secret.txt'), 'secret')
  writeFileSync(join(root, 'index.html'), '<p>home</p>')
  writeFileSync(join(root, 'engine', 'e.wasm'), 'engine')
  writeFileSync(join(root, 'engine', 'e.wasm.br'), brotliCompressSync('engine'))

  const app = createApp({ root, env: {}, limits: { perMinute: 1, perVisitorDay: 9, perDay: 9 }, behindProxy: false })
  await new Promise<void>((done) => app.listen(0, '127.0.0.1', done))
  const { port } = app.address() as AddressInfo
  const url = `http://127.0.0.1:${port}`
  try {
    assert.equal(await (await fetch(url)).text(), '<p>home</p>')
    const engine = await fetch(`${url}/engine/e.wasm`, { headers: { 'accept-encoding': 'br' } })
    assert.equal(engine.headers.get('content-type'), 'application/wasm')
    assert.equal(engine.headers.get('content-encoding'), 'br')
    assert.equal(await engine.text(), 'engine')

    // fetch tidies "..", so this asks with the raw address.
    const status = await new Promise((done) => {
      request({ port, host: '127.0.0.1', path: '/..%2Fsecret.txt' }, (res) => done(res.resume().statusCode)).end()
    })
    assert.equal(status, 404)

    const ask = () =>
      fetch(`${url}/api/coach`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"played":"e4","better":"d4"}',
      })
    assert.equal((await ask()).status, 503) // no key in this test
    const limited = await ask()
    assert.equal(limited.status, 429)
    assert.deepEqual(await limited.json(), { error: 'rate-limit' })
  } finally {
    app.closeAllConnections()
    app.close()
    rmSync(base, { recursive: true, force: true })
  }
})
