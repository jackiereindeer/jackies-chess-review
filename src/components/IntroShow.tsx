// The intro screen's show: a board that replays a famous game on a loop.
// The screen around it picks the game, so "Load Sample Game" can load the same one.
import { Chess } from 'chess.js'
import { useEffect, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import type { FamousGame } from '../lib/famousGames.ts'

/** Works out every position in a game. */
function positions(info: FamousGame) {
  const chess = new Chess()
  chess.loadPgn(info.moves)
  return chess.history({ verbose: true })
}

const START = new Chess().fen()

export function IntroShow({ info }: { info: FamousGame }) {
  const [moves] = useState(() => positions(info))
  const [ply, setPly] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (paused) return
    // The first move comes almost at once. The finish plays slower and the last position lingers.
    const wait = ply === 0 ? 300 : ply === moves.length ? 5000 : ply >= moves.length - 2 ? 3000 : 1800
    const timer = setTimeout(() => setPly((n) => (n + 1) % (moves.length + 1)), wait)
    return () => clearTimeout(timer)
  }, [ply, paused, moves])

  const move = ply > 0 ? moves[ply - 1] : null
  const glow = { backgroundColor: move?.san.endsWith('#') ? '#f87171' : '#d9b95b' }
  const label = move ? `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'} ${move.san}` : ''

  return (
    <section aria-label="Replay of a famous game" className="flex w-full max-w-sm flex-col gap-3">
      <Chessboard
        options={{
          id: 'intro-show',
          position: move ? move.after : START,
          allowDragging: false,
          animationDurationInMs: 300,
          darkSquareStyle: { backgroundColor: '#3f4b5e' },
          lightSquareStyle: { backgroundColor: '#94a1b5' },
          squareStyles: move ? { [move.from]: glow, [move.to]: glow } : {},
        }}
      />
      <div className="rounded-lg border-2 border-pink-500 bg-slate-900 p-3">
        {info.nickname && <p className="font-bold text-amber-300">{info.nickname}</p>}
        <p className="font-semibold">
          {info.white} vs. {info.black}, {info.year}
        </p>
        <p className="text-sm text-slate-400">
          {info.result === '1-0' ? 'White wins' : info.result === '0-1' ? 'Black wins' : 'Draw'}
        </p>
        <div className="mt-2 flex items-center justify-between">
          <span className="min-h-6 rounded bg-amber-400 px-2 font-mono font-bold text-slate-950">
            {label || '...'}
          </span>
          <button
            onClick={() => setPaused(!paused)}
            className="rounded px-2 text-sm text-slate-400 hover:bg-slate-800"
          >
            {paused ? 'Play' : 'Pause'}
          </button>
        </div>
      </div>
    </section>
  )
}
