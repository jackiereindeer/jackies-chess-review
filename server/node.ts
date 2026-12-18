// Node's web server speaks an older request format than handleCoach, so this
// translates in both directions. Both the dev server and the online server use it.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleCoach, type CoachEnv } from './coach.ts'

const MAX_BYTES = 80_000 // stops reading huge uploads before they fill the memory

export async function answerCoach(req: IncomingMessage, res: ServerResponse, env: CoachEnv) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size <= MAX_BYTES) chunks.push(chunk as Buffer)
  }
  if (size > MAX_BYTES) return sendJson(res, 413, '{"error":"bad-request"}')

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
  const request = new Request('http://localhost/api/coach', {
    method: req.method,
    headers: { 'content-type': req.headers['content-type'] ?? '' },
    body: hasBody ? Buffer.concat(chunks).toString('utf8') : undefined,
  })
  const response = await handleCoach(request, env)
  sendJson(res, response.status, await response.text())
}

export function sendJson(res: ServerResponse, status: number, body: string) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(body)
}
