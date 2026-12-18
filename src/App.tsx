// The top level: decides which screen is showing (paste or review).
import { useEffect, useRef, useState } from 'react'
import { ImportScreen } from './components/ImportScreen.tsx'
import { ReviewScreen } from './components/ReviewScreen.tsx'
import { analyzeGame } from './lib/analyzeGame.ts'
import { Engine } from './lib/engine.ts'
import { readIncomingGame } from './lib/incomingGame.ts'
import { parseGame } from './lib/parseGame.ts'
import type { Analysis } from './lib/types.ts'
import { preloadVoice } from './lib/voice.ts'

/** Starts an engine loading now, so it's ready by the time you press Analyze. */
function warmUp() {
  const engine = new Engine()
  const ready = engine.init()
  ready.catch(() => {}) // a failure is reported when the engine is actually used
  return { engine, ready }
}

export default function App() {
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [error, setError] = useState('')
  const engineRef = useRef<ReturnType<typeof warmUp> | null>(null)

  const [gameNumber, setGameNumber] = useState(0) // a new number resets the review screen
  const startedRef = useRef(false) // has the current engine been given a game?

  // The coach's voice is a big download, so it starts as soon as the page opens.
  useEffect(() => {
    preloadVoice()
  }, [])

  useEffect(() => {
    engineRef.current ??= warmUp()
    return () => {
      engineRef.current?.engine.quit()
      engineRef.current = null
    }
  }, [])

  async function start(pgn: string) {
    setError('')
    startedRef.current = true
    setGameNumber((n) => n + 1)
    const current = (engineRef.current ??= warmUp())
    const isCurrent = () => engineRef.current === current
    try {
      const game = parseGame(pgn)
      // Show the board straight away; labels fill in as the engine gets to them.
      setAnalysis({ game, moves: [], evals: [], accuracy: { w: 100, b: 100 } })
      await current.ready
      await analyzeGame(game, current.engine.evaluate.bind(current.engine), (soFar) => {
        if (isCurrent()) setAnalysis(soFar)
      })
      current.engine.quit() // the review is done, so give its memory back
    } catch (caught) {
      if (isCurrent()) setError((caught as Error).message)
    }
  }

  function newGame() {
    // Stops the review if it's still running, and readies a fresh engine.
    engineRef.current?.engine.quit()
    engineRef.current = warmUp()
    startedRef.current = false
    setError('')
    setAnalysis(null)
  }

  // Opens a game sent by the browser extension, on page load or in an already open tab.
  useEffect(() => {
    function takeIncoming() {
      const pgn = readIncomingGame(window.location.hash)
      if (!pgn) return
      // Remove it from the address so that reloading the page doesn't open it again.
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
      if (startedRef.current) newGame() // stop the review that's on screen
      void start(pgn)
    }
    // Waits one tick: in development React runs this setup twice, and the first is cancelled.
    const first = setTimeout(takeIncoming)
    window.addEventListener('hashchange', takeIncoming)
    return () => {
      clearTimeout(first)
      window.removeEventListener('hashchange', takeIncoming)
    }
  }, [])

  if (analysis) return <ReviewScreen key={gameNumber} analysis={analysis} error={error} onNewGame={newGame} />
  return <ImportScreen onAnalyze={start} error={error} />
}
