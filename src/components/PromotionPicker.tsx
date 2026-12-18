// The menu that drops over the board when a pawn reaches the last rank.
import { defaultPieces } from 'react-chessboard'
import { PIECE_NAME } from '../lib/material.ts'
import type { Color } from '../lib/types.ts'

// The order they're listed in, nearest the promotion square first.
const CHOICES = ['q', 'n', 'r', 'b'] as const

interface Props {
  square: string // where the pawn is going, e.g. "e8"
  color: Color // whose pawn it is
  flipped: boolean // true when black is at the bottom of the board
  onPick: (piece: string) => void
  onCancel: () => void
}

export function PromotionPicker({ square, color, flipped, onPick, onCancel }: Props) {
  // Which column of the screen the square is in, 0 (left) to 7 (right).
  const file = square.charCodeAt(0) - 'a'.charCodeAt(0)
  const column = flipped ? 7 - file : file
  // The square is on the top edge or the bottom edge; the menu opens toward the middle.
  const atTop = (square[1] === '8') !== flipped

  return (
    <>
      {/* An invisible sheet over the board: clicking anywhere else cancels. */}
      <button className="absolute inset-0 z-10 cursor-default bg-black/45" onClick={onCancel} aria-label="Cancel promotion" />
      <div
        role="menu"
        aria-label="Promote to"
        className={`absolute z-20 flex w-[12.5%] overflow-hidden rounded-md bg-violet-50 shadow-xl shadow-black/60 ${
          atTop ? 'top-0 flex-col' : 'bottom-0 flex-col-reverse'
        }`}
        style={{ left: `${column * 12.5}%` }}
      >
        {CHOICES.map((piece) => (
          <button
            key={piece}
            role="menuitem"
            autoFocus={piece === 'q'}
            className="aspect-square w-full cursor-pointer p-0.5 hover:bg-violet-300 focus-visible:bg-violet-300"
            onClick={() => onPick(piece)}
            aria-label={PIECE_NAME[piece]}
            title={PIECE_NAME[piece]}
          >
            {defaultPieces[color + piece.toUpperCase()]()}
          </button>
        ))}
      </div>
    </>
  )
}
