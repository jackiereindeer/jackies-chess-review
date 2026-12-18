// The explanation card for the selected move.
import type { ReactNode } from 'react'
import type { AnalyzedMove } from '../lib/types.ts'
import { formatScore } from '../lib/winProb.ts'
import { Badge, STYLE } from './Badge.tsx'

interface Props {
  move: AnalyzedMove
  showBest: boolean
  onToggleBest: () => void
  onCoach?: () => void // missing when the move doesn't need coaching
  coach?: ReactNode // the open coach panel
}

export function MoveCard({ move, showBest, onToggleBest, onCoach, coach }: Props) {
  const hadBetter = move.bestSan && move.uci !== move.bestUci

  return (
    <section className="panel p-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Badge type={move.classification} />
        {move.san}
        <span style={{ color: STYLE[move.classification].color }}>
          {STYLE[move.classification].label}
        </span>
      </h2>
      <p className="mt-1 text-sm text-violet-200/70 tabular-nums">
        Eval {formatScore(move.evalBefore)} → {formatScore(move.evalAfter)}
      </p>
      <p className="mt-2">{move.explanation}</p>
      {coach}
      {hadBetter && !coach && (
        <div className="mt-3">
          <p className="text-sm">
            Engine preferred <strong>{move.bestSan}</strong>
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {onCoach && (
              <button onClick={onCoach} className="neon-button border-pink-400/70! px-3 py-1 text-sm">
                Break It Down
              </button>
            )}
            <button onClick={onToggleBest} aria-pressed={showBest} className="neon-button px-3 py-1 text-sm">
              {showBest ? 'Hide Best Line' : 'Show Best Line'}
            </button>
          </div>
          {showBest && (
            <p className="mt-2 font-mono text-sm text-emerald-300">{move.bestLine.join(' ')}</p>
          )}
        </div>
      )}
    </section>
  )
}
