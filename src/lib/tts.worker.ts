// Runs the Kokoro voice model in a background thread, so making speech never
// freezes the board. It is told what to say and sends back sound, a sentence at a time.
import { env } from '@huggingface/transformers'
import { KokoroTTS } from 'kokoro-js'
import { createBigCache } from './bigCache.ts'

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX'
const VERSION = '1939ad2a8e416c0acfeecc08a694d14ef25f2231' // locked, so a later upload can't reach visitors
const VOICE = 'am_michael'

export type ToWorker = { type: 'load'; small: boolean } | { type: 'say'; id: number; chunks: string[] } | { type: 'stop' }
export type FromWorker =
  | { type: 'progress'; percent: number }
  | { type: 'ready' }
  | { type: 'failed' }
  | { type: 'audio'; id: number; samples: Float32Array; rate: number }

env.remotePathTemplate = `{model}/resolve/${VERSION}/`
env.useBrowserCache = false
env.useCustomCache = true
env.customCache = createBigCache('voice-model')

const send = (message: FromWorker, transfer: Transferable[] = []) => self.postMessage(message, { transfer })

async function load(device: 'webgpu' | 'wasm'): Promise<KokoroTTS> {
  return KokoroTTS.from_pretrained(MODEL, {
    device,
    dtype: device === 'webgpu' ? 'fp32' : 'q8', // 310 MB on a graphics chip, 90 MB otherwise
    progress_callback: (info) => {
      if (info.status === 'progress' && info.file.endsWith('.onnx')) {
        send({ type: 'progress', percent: Math.round(info.progress) })
      }
    },
  })
}

/** `small` skips the 310 MB model, which is too much for a phone's memory. */
async function start(small: boolean): Promise<KokoroTTS> {
  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu
  const adapter = small ? null : await gpu?.requestAdapter().catch(() => null)
  const tts = adapter ? await load('webgpu').catch(() => load('wasm')) : await load('wasm')
  // A first throwaway word, so the first real sentence doesn't pay the setup time.
  await tts.generate('Ready.', { voice: VOICE })
  return tts
}

let model: Promise<KokoroTTS> | undefined
function loadModel(small: boolean) {
  model = start(small)
  model.then(
    () => send({ type: 'ready' }),
    (error) => {
      console.error('[voice]', error)
      send({ type: 'failed' })
    },
  )
}

let wanted = 0 // the request being spoken; anything else is out of date
let queue: Promise<void> = Promise.resolve() // the model can only do one thing at a time

async function speak(id: number, chunks: string[]) {
  const tts = await model
  if (!tts) return
  for (const chunk of chunks) {
    if (id !== wanted) return
    const { audio, sampling_rate } = await tts.generate(chunk, { voice: VOICE })
    if (id !== wanted) return
    send({ type: 'audio', id, samples: audio, rate: sampling_rate }, [audio.buffer])
  }
}

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const message = event.data
  if (message.type === 'load') return loadModel(message.small)
  if (message.type === 'stop') {
    wanted = 0
    return
  }
  wanted = message.id
  queue = queue.then(() => speak(message.id, message.chunks)).catch((error) => console.error('[voice]', error))
}
