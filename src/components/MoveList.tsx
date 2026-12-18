// The scrollable two-column list of moves.
import { useEffect, useRef } from 'react'
import type { AnalyzedMove, GameMove } from '../lib/types.ts'
import { Badge } from './Badge.tsx'

interface Props {
  moves: GameMove[]
  reviewed: AnalyzedMove[] // the first moves of the game, as far as the review has got
  stopped: boolean // the review failed and won't get any further
  ply: number
  onSelect: (ply: number) => void
}

export function MoveList({ moves, reviewed, stopped, ply, onSelect }: Props) {
  const selected = useRef<HTMLButtonElement>(null)
  // The braces matter: an effect must not return a value, and some browsers'
  // scrollIntoView returns one.
  useEffect(() => {
    selected.current?.scrollIntoView({ block: 'nearest' })
  }, [ply])

  // Group moves into rows by move number (the last field of a FEN).
  const rows: { number: string; w?: number; b?: number }[] = []
  moves.forEach((move, i) => {
    const number = move.fenBefore.split(' ')[5]
    let row = rows.at(-1)
    if (row?.number !== number) rows.push((row = { number }))
    row[move.color] = i
  })

  const cell = (i: number | undefined) => {
    if (i === undefined) return <span />
    const active = ply === i + 1
    return (
      <button
        ref={active ? selected : undefined}
        onClick={() => onSelect(i + 1)}
        className={`flex items-center gap-2 rounded px-2 py-1 text-left ${active ? 'bg-fuchsia-500/30 shadow-[0_0_12px_rgb(255_45_149/0.5)]' : 'hover:bg-violet-500/20'}`}
      >
        {reviewed[i] ? <Badge type={reviewed[i].classification} /> : <span className="size-4" />}
        {moves[i].san}
      </button>
    )
  }

  return (
    <div className="relative shrink-0">
      {ply > reviewed.length && !stopped && <Hourglass />}
    <ol className="panel h-56 overflow-y-auto p-2">
      {rows.map((row) => (
        <li key={row.number} className="grid grid-cols-[2.5rem_1fr_1fr] items-center gap-1">
          <span className="text-violet-300/60">{row.number}.</span>
          {cell(row.w)}
          {cell(row.b)}
        </li>
      ))}
    </ol>
    </div>
  )
}

/** Shown when you've skipped ahead of the background review. */
function Hourglass() {
  return (
    <svg
      role="img"
      aria-label="Still reviewing"
      viewBox="0 0 24 24"
      className="pointer-events-none absolute top-2 right-5 size-5 animate-[spin_2s_ease-in-out_infinite] text-amber-300"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9" />
    </svg>
  )
}
