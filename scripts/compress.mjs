// Runs at the end of "npm run build": saves a smaller Brotli copy of each big
// file, so visitors download less and Render's monthly allowance lasts longer.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'

for (const name of readdirSync('dist', { recursive: true })) {
  const file = join('dist', String(name))
  if (!/\.(js|css|wasm|html|svg)$/.test(file) || !statSync(file).isFile()) continue
  const data = readFileSync(file)
  // Quality 5 is nearly as small as the maximum for the engine and far quicker.
  writeFileSync(`${file}.br`, brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }))
}
