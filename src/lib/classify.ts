// Decides which label a move gets. All the tuning numbers live here.
import type { Classification } from './types.ts'

export const THRESHOLDS = {
  inaccuracy: 5, // win-chance points lost
  mistake: 10,
  blunder: 20,
  brilliantMaxDrop: 2, // a sacrifice must be this close to the best move
  brilliantSacrifice: 2, // pawns of material offered
  greatGap: 15, // how much worse the second-best move must be
  bigSwing: 1.5, // pawns lost that still deserve a closer look when the label is Good
}

export interface MoveFacts {
  isBest: boolean // same move the engine picked
  winDrop: number
  winBefore: number // mover's win chance before the move
  winAfter: number
  sacrificed: number // pawns the opponent can grab, minus what the move captured
  secondBestGap: number | null // null when there is only one legal move
  isRecapture: boolean
  forcesMate: boolean // the mover has a forced checkmate after this move
}

export function classifyMove(f: MoveFacts): Classification {
  if (
    f.sacrificed >= THRESHOLDS.brilliantSacrifice &&
    f.winDrop <= THRESHOLDS.brilliantMaxDrop &&
    f.winAfter >= 50 && // the sacrifice doesn't leave you worse
    // Don't praise showing off when already winning, unless it forces mate.
    (f.winBefore < 97 || f.forcesMate)
  ) {
    return 'brilliant'
  }
  if (f.isBest) {
    const onlyMove = f.secondBestGap !== null && f.secondBestGap >= THRESHOLDS.greatGap
    return onlyMove && !f.isRecapture ? 'great' : 'best'
  }
  if (f.winDrop >= THRESHOLDS.blunder) return 'blunder'
  if (f.winDrop >= THRESHOLDS.mistake) return 'mistake'
  if (f.winDrop >= THRESHOLDS.inaccuracy) return 'inaccuracy'
  return 'good'
}
