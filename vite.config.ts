// Vite is the tool that serves the app while you work and bundles it for release.
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import { coachPlugin } from './server/vitePlugin.ts'

const engine = JSON.parse(readFileSync('node_modules/stockfish/package.json', 'utf8')) as { version: string }

export default defineConfig(({ mode }) => {
  // Reads .env.local. These values stay in this process and never reach the browser.
  const { GEMINI_API_KEY, GEMINI_MODEL } = loadEnv(mode, process.cwd(), 'GEMINI_')
  return {
    plugins: [react(), tailwindcss(), coachPlugin({ GEMINI_API_KEY, GEMINI_MODEL })],
    define: { __ENGINE_VERSION__: JSON.stringify(engine.version) }, // see src/lib/engineFile.ts
    worker: { format: 'es' }, // the voice's background thread uses modern import syntax
  }
})
