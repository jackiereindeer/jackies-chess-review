// Counting pieces: who is ahead, and what can be won by capturing.
import { Chess, type Square } from 'chess.js'
import type { Color } from './types.ts'

export const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
export const PIECE_NAME: Record<string, string> = {
  p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king',
}

/** Splits "e7e8q" into the object chess.js wants. */
export function uciToMove(uci: string) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }
}

/** Material lead of `color`, in pawns. */
export function materialBalance(fen: string, color: Color): number {
  let balance = 0
  for (const row of new Chess(fen).board()) {
    for (const piece of row) {
      if (piece) balance += PIECE_VALUE[piece.type] * (piece.color === color ? 1 : -1)
    }
  }
  return balance
}

/**
 * Points the side to move can win by capturing on `square`, assuming both sides
 * keep recapturing with their cheapest piece and may stop whenever they like.
 */
export function exchangeGain(fen: string, square: string): number {
  const chess = new Chess(fen)
  // Only asks for the moves of pieces that attack the square; listing every move is slow.
  const captures = chess
    .attackers(square as Square, chess.turn())
    .flatMap((from) => chess.moves({ square: from, verbose: true }))
    .filter((m) => m.to === (square as Square) && m.captured)
    .sort((a, b) => (PIECE_VALUE[a.piece] || 100) - (PIECE_VALUE[b.piece] || 100))
  if (captures.length === 0) return 0
  const capture = captures[0]
  chess.move(capture)
  return Math.max(0, PIECE_VALUE[capture.captured!] - exchangeGain(chess.fen(), square))
}

/**
 * Plays an engine line and reports how `color`'s material lead changes.
 * Looks 6 half-moves ahead, then keeps going until the captures stop.
 */
export function materialSwing(fen: string, line: string[], color: Color): number {
  const chess = new Chess(fen)
  let lastWasCapture = false
  for (let i = 0; i < line.length && (i < 6 || lastWasCapture); i++) {
    lastWasCapture = Boolean(chess.move(uciToMove(line[i])).captured)
  }
  return materialBalance(chess.fen(), color) - materialBalance(fen, color)
}

/** Converts an engine line ("e2e4 e7e5") into human notation ("e4 e5"). */
export function lineToSan(fen: string, line: string[], maxMoves = 8): string[] {
  const chess = new Chess(fen)
  return line.slice(0, maxMoves).map((uci) => chess.move(uciToMove(uci)).san)
}

/**
 * The pieces of `color` that have left the board since `startFen`, pawns first.
 * It compares piece counts, so it also works in your own lines.
 */
export function lostPieces(startFen: string, fen: string, color: Color): string[] {
  const count = (from: string, type: string) =>
    new Chess(from).board().flat().filter((p) => p?.color === color && p.type === type).length
  const change = (type: string) => count(startFen, type) - count(fen, type)
  // A promoted pawn left the board too, but nobody captured it.
  let promoted = 0
  for (const type of 'nbrq') promoted += Math.max(0, -change(type))
  return [...'pnbrq'].flatMap((type) => {
    const lost = change(type) - (type === 'p' ? promoted : 0)
    return Array<string>(Math.max(0, lost)).fill(type)
  })
}
