// Plugs the coach middleman into Vite, so "npm run dev" also answers /api/coach.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import type { CoachEnv } from './coach.ts'
import { answerCoach, sendJson } from './node.ts'

export function coachPlugin(env: CoachEnv): Plugin {
  const listen = (req: IncomingMessage, res: ServerResponse) => {
    answerCoach(req, res, env).catch(() => sendJson(res, 500, '{"error":"failed"}'))
  }

  return {
    name: 'coach-api',
    configureServer: (server) => void server.middlewares.use('/api/coach', listen),
    configurePreviewServer: (server) => void server.middlewares.use('/api/coach', listen),
  }
}
