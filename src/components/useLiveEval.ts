// Keeps one engine running while you explore, and asks it about the current position.
import { useEffect, useRef, useState } from 'react'
import { finishedPosition } from '../lib/analyzeGame.ts'
import { Engine } from '../lib/engine.ts'
import { replay } from '../lib/explore.ts'
import type { PositionEval } from '../lib/types.ts'

/** `moves` is every move from the start in UCI form, or null when not exploring. */
export function useLiveEval(startFen: string, moves: string[] | null) {
  const key = moves?.join(' ') ?? null
  const [result, setResult] = useState<{ key: string; position: PositionEval } | null>(null)
  const [error, setError] = useState('')
  const engine = useRef<{ instance: Engine; queue: Promise<void> } | null>(null)
  const wanted = useRef(key)

  // Shut the engine down when you leave the review screen.
  useEffect(() => {
    return () => {
      engine.current?.instance.quit()
      engine.current = null
    }
  }, [])

  useEffect(() => {
    wanted.current = key
    if (key === null) return
    if (!engine.current) {
      const instance = new Engine()
      engine.current = { instance, queue: instance.init() }
    }
    const current = engine.current
    // The engine can only think about one position at a time, so requests line up.
    // A request you've already moved past is skipped.
    current.queue = current.queue
      .then(async () => {
        if (wanted.current !== key) return
        const ucis = key ? key.split(' ') : []
        const position =
          finishedPosition(replay(startFen, ucis).fen()) ?? (await current.instance.evaluate(startFen, ucis))
        setResult({ key, position })
        setError('')
      })
      .catch((caught) => {
        setError((caught as Error).message)
        // A broken engine never answers again, so the next move starts a new one.
        current.instance.quit()
        if (engine.current === current) engine.current = null
      })
  }, [startFen, key])

  return {
    position: result && result.key === key ? result.position : null, // null = still thinking
    error,
  }
}
