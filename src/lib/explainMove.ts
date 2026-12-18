// Writes the plain-English comment for a move, using fixed rules (no AI, no API).
// Everything it needs comes in through ExplainInput, so a language model can
// later replace or extend this one file without touching the rest of the app.
import { Chess } from 'chess.js'
import { THRESHOLDS } from './classify.ts'
import { exchangeGain, materialSwing, PIECE_NAME, PIECE_VALUE, uciToMove } from './material.ts'
import type { Classification, GameMove, Score } from './types.ts'
import { pawnSwing, winPercent } from './winProb.ts'

export interface ExplainInput {
  move: GameMove
  classification: Classification
  evalBefore: Score
  evalAfter: Score
  bestSan?: string
  bestPv: string[] // engine's preferred line from before the move
  replyPv: string[] // engine's preferred line after the move
}

const side = (color: string) => (color === 'w' ? 'White' : 'Black')

export function explainMove(input: ExplainInput): string {
  const { move, classification, evalBefore, evalAfter, bestSan } = input
  const mover = move.color
  const me = side(mover)
  const opponent = side(mover === 'w' ? 'b' : 'w')

  if (evalAfter.kind === 'mate' && evalAfter.moves === 0) return `Checkmate. ${me} wins the game.`

  const hadMate = evalBefore.kind === 'mate' && evalBefore.winner === mover
  const hasMate = evalAfter.kind === 'mate' && evalAfter.winner === mover
  const facesMate = evalAfter.kind === 'mate' && evalAfter.winner !== mover
  const alreadyFacedMate = evalBefore.kind === 'mate' && evalBefore.winner !== mover

  if (facesMate && !alreadyFacedMate) {
    return `This allows ${opponent} to force checkmate in ${evalAfter.moves}.`
  }
  if (hadMate && !hasMate) {
    const how = bestSan ? ` starting with ${bestSan}` : ''
    return `${me} missed a forced checkmate in ${evalBefore.moves}${how}.`
  }

  if (classification === 'brilliant') {
    return `A sound sacrifice: ${opponent} can take the ${PIECE_NAME[move.piece]} on ${move.to}, but the engine confirms ${me} comes out well.`
  }
  if (classification === 'great') {
    return `The only strong move here. The next-best option was much worse.`
  }
  if (hasMate) return `${me} has a forced checkmate in ${evalAfter.moves}.`

  if (classification === 'best') return `This is the engine's top choice.`
  if (classification === 'good' && pawnSwing(evalBefore, evalAfter, mover) < THRESHOLDS.bigSwing) {
    return `A solid move that keeps the position about where it was.`
  }

  // Below this line the move lost something. Find the most concrete reason.
  const hanging = findHangingPiece(input)
  if (hanging) return hanging

  const lost = -materialSwing(move.fenBefore, [move.uci, ...input.replyPv], mover)
  if (lost >= 1) {
    return `After ${opponent}'s best reply, ${me} ends up losing about ${lost} ${lost === 1 ? 'point' : 'points'} of material.`
  }

  const missed = materialSwing(move.fenBefore, input.bestPv, mover)
  if (missed >= 2 && bestSan) {
    return `${me} missed a chance to win about ${missed} points of material with ${bestSan}.`
  }

  const before = Math.round(winPercent(evalBefore, mover))
  const after = Math.round(winPercent(evalAfter, mover))
  return `No immediate material is lost, but ${me}'s winning chances fall from ${before}% to ${after}%.`
}

/** Is the opponent's best reply a capture that simply wins material? */
function findHangingPiece({ move, replyPv }: ExplainInput): string | null {
  if (!replyPv[0]) return null
  const reply = new Chess(move.fenAfter).move(uciToMove(replyPv[0]))
  if (!reply.captured) return null
  let gain = exchangeGain(move.fenAfter, reply.to)
  // If they are recapturing, subtract what the move had already taken.
  if (reply.to === move.to && move.captured) gain -= PIECE_VALUE[move.captured]
  if (gain < 2) return null
  return `This leaves the ${PIECE_NAME[reply.captured]} on ${reply.to} hanging: ${side(reply.color)} can win it with ${reply.san}.`
}
