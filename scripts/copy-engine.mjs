// Copies the Stockfish engine out of node_modules into public/engine,
// so the browser can download it. Runs automatically after `npm install`.
import { copyFileSync, mkdirSync } from 'node:fs'

const source = 'node_modules/stockfish'
const target = 'public/engine'

mkdirSync(target, { recursive: true })
// "single" = the full-strength network (~99 MB) on one thread. It needs no special server headers.
for (const file of ['stockfish-19-single.js', 'stockfish-19-single.wasm']) {
  copyFileSync(`${source}/bin/${file}`, `${target}/${file}`)
}
// Stockfish is GPL-3.0, so its license travels with it.
copyFileSync(`${source}/Copying.txt`, `${target}/Copying.txt`)
