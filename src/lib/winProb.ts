// Turns engine scores into "win chance" percentages and accuracy numbers.
// The two formulas are the ones Lichess publishes: https://lichess.org/page/accuracy
import type { Color, Score } from './types.ts'

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

/** Win chance (0-100) for the given color. */
export function winPercent(score: Score, color: Color): number {
  if (score.kind === 'mate') return score.winner === color ? 100 : 0
  const cp = clamp(score.cp, -1000, 1000) * (color === 'w' ? 1 : -1)
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

/**
 * Pawns the mover lost, judged by the raw score. Win chance hardly moves once a
 * side is far ahead, so this catches slips like +9 to +5. Huge scores are capped.
 */
export function pawnSwing(before: Score, after: Score, mover: Color): number {
  const pawns = (score: Score) => {
    const white = score.kind === 'mate' ? (score.winner === 'w' ? 15 : -15) : clamp(score.cp / 100, -10, 10)
    return mover === 'w' ? white : -white
  }
  return pawns(before) - pawns(after)
}

/** Accuracy (0-100) of a single move, based on how much win chance it gave up. */
export function moveAccuracy(winDrop: number): number {
  return clamp(103.1668 * Math.exp(-0.04354 * winDrop) - 3.1669, 0, 100)
}

/**
 * Accuracy for a whole game: halfway between the ordinary average and the
 * "harmonic" average. The harmonic one punishes blunders harder, so one
 * disaster isn't hidden by twenty easy moves.
 */
export function gameAccuracy(accuracies: number[]): number {
  if (accuracies.length === 0) return 100
  const n = accuracies.length
  const mean = accuracies.reduce((sum, a) => sum + a, 0) / n
  const harmonic = n / accuracies.reduce((sum, a) => sum + 1 / Math.max(a, 1), 0)
  return (mean + harmonic) / 2
}

/** Short label such as "+1.23", "M3" or "-M2". Positive means White. */
export function formatScore(score: Score): string {
  if (score.kind === 'mate') {
    if (score.moves === 0) return score.winner === 'w' ? '1-0' : '0-1'
    return `${score.winner === 'w' ? '' : '-'}M${score.moves}`
  }
  const pawns = score.cp / 100
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(2)}`
}
