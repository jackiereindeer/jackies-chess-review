// The online web server: hands out the built site from "dist" and answers
// /api/coach. It plays the part Vite plays on your PC.
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream'
import type { CoachEnv } from './coach.ts'
import { createLimiter, type Limits } from './limit.ts'
import { answerCoach, sendJson } from './node.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm', // the browser needs exactly this to start the engine
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
}

export interface AppOptions {
  root: string // the folder with the built site
  env: CoachEnv
  limits: Limits
  /** True behind Render, which passes the visitor's address along in a header. */
  behindProxy: boolean
}

export function createApp({ root, env, limits, behindProxy }: AppOptions) {
  const folder = resolve(root)
  const allow = createLimiter(limits)

  function visitor(req: IncomingMessage): string {
    const forwarded = behindProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() : ''
    return forwarded || req.socket.remoteAddress || 'unknown'
  }

  async function serveFile(req: IncomingMessage, res: ServerResponse, path: string) {
    let file = join(folder, path === '/' ? 'index.html' : path)
    // Refuses addresses like /../.env.local that try to climb out of the folder.
    if (!file.startsWith(folder + sep)) return sendText(res, 404, 'Not found')
    let info = await stat(file).catch(() => null)
    if (!info?.isFile()) return sendText(res, 404, 'Not found')

    res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream')
    // index.html is checked on every visit. The other files have a version or
    // fingerprint in their name, so the browser may keep them and not ask again.
    const keeps = /^\/(assets|engine)\//.test(path)
    res.setHeader('cache-control', keeps ? 'public, max-age=31536000, immutable' : 'no-cache')
    // Send the smaller, pre-compressed copy if there is one and the browser can open it.
    res.setHeader('vary', 'accept-encoding')
    if (/\bbr\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
      const small = await stat(`${file}.br`).catch(() => null)
      if (small) {
        file = `${file}.br`
        info = small
        res.setHeader('content-encoding', 'br')
      }
    }
    res.setHeader('content-length', info.size)
    if (req.method === 'HEAD') return void res.end()
    // pipeline sends the file piece by piece and tidies up if the visitor leaves.
    pipeline(createReadStream(file), res, () => {})
  }

  async function route(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('x-content-type-options', 'nosniff')
    let path: string
    try {
      path = decodeURIComponent(new URL(`http://site${req.url}`).pathname)
    } catch {
      return sendText(res, 400, 'Bad address')
    }
    if (path === '/healthz') return sendText(res, 200, 'ok') // Render's "are you alive?" check
    if (path === '/api/coach') {
      if (req.method === 'POST' && !allow(visitor(req))) return sendJson(res, 429, '{"error":"rate-limit"}')
      return answerCoach(req, res, env)
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Not allowed')
    await serveFile(req, res, path)
  }

  return createServer((req, res) => {
    route(req, res).catch((error) => {
      console.error(`[server] ${(error as Error).message}`)
      if (res.headersSent) res.destroy()
      else sendText(res, 500, 'Something went wrong')
    })
  })
}

function sendText(res: ServerResponse, status: number, text: string) {
  res.statusCode = status
  res.setHeader('content-type', 'text/plain; charset=utf-8')
  res.end(text)
}
