// The page's side of the voice: loads it early, asks it to speak and plays the sound.
import type { FromWorker, ToWorker } from './tts.worker.ts'

export interface VoiceState {
  status: 'loading' | 'ready' | 'failed'
  percent: number // how much of the model has downloaded
  muted: boolean
}

let state: VoiceState = { status: 'loading', percent: 0, muted: false }
const listeners = new Set<() => void>()
function update(change: Partial<VoiceState>) {
  state = { ...state, ...change }
  for (const listener of listeners) listener()
}

// These two let a React component redraw when the voice's state changes.
export const voiceState = () => state
export function watchVoice(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

let worker: Worker | null = null
let context: AudioContext | null = null
let playing: AudioBufferSourceNode[] = []
let nextStart = 0 // when the next sentence should begin, so they don't overlap
let request = 0
let onStart: (() => void) | null = null

// iPads introduce themselves as Macs, but Macs have no touch screen.
const isPhone = () =>
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/** Starts the download. Called when the page opens; later calls do nothing. */
export function preloadVoice() {
  if (worker) return
  worker = new Worker(new URL('./tts.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (event: MessageEvent<FromWorker>) => receive(event.data)
  worker.onerror = () => update({ status: 'failed' })
  worker.postMessage({ type: 'load', small: isPhone() } satisfies ToWorker)

  // Browsers only allow sound after a click or key press, so switch it on at the first one.
  const unlock = () => {
    context ??= new AudioContext()
    if (context.state !== 'running') void context.resume()
  }
  window.addEventListener('pointerdown', unlock, true)
  window.addEventListener('keydown', unlock, true)
}

function receive(message: FromWorker) {
  if (message.type === 'progress') update({ percent: message.percent })
  else if (message.type === 'ready') update({ status: 'ready' })
  else if (message.type === 'failed') update({ status: 'failed' })
  else if (message.type === 'audio' && message.id === request) play(message.samples, message.rate)
}

function play(samples: Float32Array, rate: number) {
  context ??= new AudioContext()
  const buffer = context.createBuffer(1, samples.length, rate)
  buffer.getChannelData(0).set(samples)
  const source = context.createBufferSource()
  source.buffer = buffer
  source.connect(context.destination)
  nextStart = Math.max(nextStart, context.currentTime)
  source.start(nextStart)
  nextStart += buffer.duration + 0.15 // a short breath between sentences
  playing.push(source)
  onStart?.()
  onStart = null
}

function silence() {
  for (const source of playing) source.stop()
  playing = []
  nextStart = 0
  onStart = null
}

export function stopSpeaking() {
  request += 1 // anything still on its way is now ignored
  silence()
  worker?.postMessage({ type: 'stop' } satisfies ToWorker)
}

/** Says the sentences in order. `started` runs when the first sound plays. */
export function speak(chunks: string[], started?: () => void) {
  stopSpeaking()
  if (state.muted || state.status === 'failed') return
  preloadVoice()
  onStart = started ?? null
  worker?.postMessage({ type: 'say', id: request, chunks } satisfies ToWorker)
}

export function setMuted(muted: boolean) {
  if (muted) stopSpeaking()
  update({ muted })
}
