// Stockfish talks in text lines (the "UCI" protocol). This reads its "info" lines.
import type { Color, EngineLine } from './types.ts'

/**
 * Example: "info depth 14 multipv 1 score cp 31 ... pv e2e4 e7e5"
 * Stockfish scores from the point of view of whoever moves next,
 * so we flip the sign when that is Black.
 */
export function parseInfoLine(text: string, turn: Color): (EngineLine & { index: number }) | null {
  if (!text.startsWith('info ') || /\b(upperbound|lowerbound)\b/.test(text)) return null
  const score = text.match(/\bscore (cp|mate) (-?\d+)/)
  const pv = text.match(/ pv (.+)$/)
  if (!score || !pv) return null

  const value = Number(score[2])
  const other: Color = turn === 'w' ? 'b' : 'w'
  return {
    index: Number(text.match(/\bmultipv (\d+)/)?.[1] ?? 1) - 1,
    pv: pv[1].trim().split(/\s+/),
    score:
      score[1] === 'cp'
        ? { kind: 'cp', cp: turn === 'w' ? value : -value }
        : { kind: 'mate', moves: Math.abs(value), winner: value > 0 ? turn : other },
  }
}
