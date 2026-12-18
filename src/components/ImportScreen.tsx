// The landing screen: paste a PGN, then press Analyze.
import { useState } from 'react'
import { FAMOUS_GAMES, randomGame, toPgn } from '../lib/famousGames.ts'
import { LabelBanner, Shapes, Stripe } from './IntroDecor.tsx'
import { IntroShow } from './IntroShow.tsx'

interface Props {
  onAnalyze: (pgn: string) => void
  error: string
}

export function ImportScreen({ onAnalyze, error }: Props) {
  const [pgn, setPgn] = useState('')
  // Picked once, so the replay and the sample button agree until the screen reloads.
  const [sample] = useState(() => randomGame(FAMOUS_GAMES))

  return (
    <div className="flex min-h-screen flex-col">
      <Stripe />
      <Shapes />
      <main className="relative mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center gap-8 px-6 py-10 md:flex-row">
        <IntroShow info={sample} />
        <div className="flex w-full max-w-xl flex-col gap-4">
          <header className="rounded-xl bg-blue-600 p-4 shadow-[6px_6px_0_#ec4899]">
            <h1 className="text-4xl font-black text-white">Jackie's Chess Review</h1>
            <p className="text-blue-100">Paste a game in PGN format.</p>
          </header>

          <LabelBanner />

          <textarea
            aria-label="PGN"
            value={pgn}
            onChange={(event) => setPgn(event.target.value)}
            placeholder={'[White "..."]\n[Black "..."]\n\n1. e4 e5 2. Nf3 ...'}
            className="h-56 w-full rounded-lg border-2 border-teal-500 bg-slate-900 p-3 font-mono text-sm focus:border-amber-400 focus:outline-none"
          />
          {error && (
            <p role="alert" className="text-red-400">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <button
              onClick={() => onAnalyze(pgn)}
              disabled={!pgn.trim()}
              className="rounded-lg bg-emerald-500 px-5 py-2 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
            >
              Analyze game
            </button>
            <button
              onClick={() => setPgn(toPgn(sample))}
              className="rounded-lg bg-amber-400 px-5 py-2 font-bold text-slate-950 hover:bg-amber-300"
            >
              Load Sample Game
            </button>
          </div>
        </div>
      </main>
      {/* The GPL license asks for an easy way to get the source code. */}
      <footer className="relative pb-4 text-center text-sm">
        <a
          href="https://github.com/jackiereindeer/jackies-chess-review"
          target="_blank"
          rel="noreferrer"
          className="text-slate-300 underline hover:text-white"
        >
          Source code (GPL-3.0)
        </a>
      </footer>
      <Stripe />
    </div>
  )
}
