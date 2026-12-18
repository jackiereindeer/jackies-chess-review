// "npm start" runs this: it reads the settings and switches the web server on.
import { existsSync } from 'node:fs'
import { createApp } from './app.ts'

// On Render the settings come from its dashboard. On your PC they come from .env.local.
if (existsSync('.env.local')) process.loadEnvFile('.env.local')
const { GEMINI_API_KEY, GEMINI_MODEL, PORT, RENDER, COACH_PER_MINUTE, COACH_PER_VISITOR_DAY, COACH_PER_DAY } = process.env

const port = Number(PORT) || 4173
const app = createApp({
  root: 'dist',
  env: { GEMINI_API_KEY, GEMINI_MODEL },
  limits: {
    perMinute: Number(COACH_PER_MINUTE) || 10,
    perVisitorDay: Number(COACH_PER_VISITOR_DAY) || 100,
    perDay: Number(COACH_PER_DAY) || 500,
  },
  behindProxy: Boolean(RENDER),
})
// 0.0.0.0 lets Render reach the server. On your PC, only this computer can.
app.listen(port, RENDER ? '0.0.0.0' : '127.0.0.1', () => console.log(`Listening on http://localhost:${port}`))
