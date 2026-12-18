// White's winning chances over the whole game. Click anywhere to jump there.
import type { MouseEvent } from 'react'
import type { Analysis } from '../lib/types.ts'
import { winPercent } from '../lib/winProb.ts'
import { STYLE } from './Badge.tsx'

interface Props {
  analysis: Analysis
  ply: number
  onSelect: (ply: number) => void
}

export function EvalGraph({ analysis, ply, onSelect }: Props) {
  const last = analysis.game.moves.length // full width from the start, filling left to right
  const x = (i: number) => (i / last) * 100
  const y = (i: number) => 100 - winPercent(analysis.evals[i], 'w')
  const points = analysis.evals.map((_, i) => `${x(i)},${y(i)}`).join(' ')

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    onSelect(Math.round(((event.clientX - box.left) / box.width) * last))
  }

  return (
    <div
      onClick={handleClick}
      data-testid="eval-graph"
      className="relative h-28 shrink-0 cursor-pointer overflow-hidden rounded-2xl border border-slate-600 bg-slate-800"
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="size-full">
        <polygon points={`0,100 ${points} ${x(Math.max(0, analysis.evals.length - 1))},100`} fill="#e2e8f0" />
        <line x1="0" x2="100" y1="50" y2="50" stroke="#64748b" vectorEffect="non-scaling-stroke" />
        <line x1={x(ply)} x2={x(ply)} y1="0" y2="100" stroke="#10b981" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      {analysis.moves.map((move, i) =>
        ['best', 'good'].includes(move.classification) ? null : (
          <span
            key={i}
            className="pointer-events-none absolute size-2 -translate-1/2 rounded-full"
            style={{
              left: `${x(i + 1)}%`,
              top: `${Math.min(96, Math.max(4, y(i + 1)))}%`,
              backgroundColor: STYLE[move.classification].color,
            }}
          />
        ),
      )}
    </div>
  )
}
