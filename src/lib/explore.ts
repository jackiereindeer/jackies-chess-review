// Rules for trying your own moves on the board. No screen code here.
import { Chess } from 'chess.js'
import { uciToMove } from './material.ts'

export interface TriedMove {
  uci: string // engine notation, e.g. "g1f3"
  san: string // human notation, e.g. "Nf3"
}

/** Replays moves from the start, so repetition draws are noticed. */
export function replay(startFen: string, ucis: string[]): Chess {
  const chess = new Chess(startFen)
  ucis.forEach((uci) => chess.move(uciToMove(uci)))
  return chess
}

/** Returns the move if it is legal in this position, otherwise null. */
export function tryMove(fen: string, from: string, to: string, promotion = 'q'): TriedMove | null {
  try {
    const move = new Chess(fen).move({ from, to, promotion })
    return { uci: move.from + move.to + (move.promotion ?? ''), san: move.san }
  } catch {
    return null // chess.js throws an error for illegal moves
  }
}

/** A sentence if the game has ended, otherwise an empty string. */
export function gameOverText(chess: Chess): string {
  if (chess.isCheckmate()) return `Checkmate. ${chess.turn() === 'w' ? 'Black' : 'White'} wins.`
  if (chess.isStalemate()) return 'Draw by stalemate.'
  if (chess.isDraw()) return 'Draw.'
  return ''
}
