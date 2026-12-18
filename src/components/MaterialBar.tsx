// The little row under a player's name: the pieces they've captured, and their lead.
import { defaultPieces } from 'react-chessboard'
import { lostPieces, materialBalance, PIECE_NAME } from '../lib/material.ts'
import type { Color } from '../lib/types.ts'

interface Props {
  startFen: string // the position the game began from
  fen: string // the position on screen
  color: Color // whose row this is
}

export function MaterialBar({ startFen, fen, color }: Props) {
  const enemy = color === 'w' ? 'b' : 'w'
  const taken = lostPieces(startFen, fen, enemy)
  const lead = materialBalance(fen, color)
  const names = taken.map((type) => PIECE_NAME[type]).join(', ') || 'nothing'

  return (
    // The fixed height stops the board from jumping when the first piece is taken.
    <div className="flex h-6 items-center gap-1.5">
      <span className="flex" role="img" aria-label={`Captured: ${names}`}>
        {taken.map((type, i) => (
          // Pieces of the same kind overlap so that a long row stays short.
          <span key={i} className={`size-6 ${i === 0 ? '' : type === taken[i - 1] ? '-ml-3' : 'ml-0.5'}`}>
            {/* Black pieces are lightened to grey so they show up on the night sky. */}
            {defaultPieces[enemy + type.toUpperCase()](enemy === 'b' ? { fill: '#8f86b8' } : undefined)}
          </span>
        ))}
      </span>
      {lead > 0 && <span className="text-xs font-semibold text-violet-200/80">+{lead}</span>}
    </div>
  )
}
