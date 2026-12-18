// The conductor: asks the engine about every position, then grades every move.
import { Chess } from 'chess.js'
import { classifyMove } from './classify.ts'
import { explainMove } from './explainMove.ts'
import { exchangeGain, lineToSan, PIECE_VALUE } from './material.ts'
import type { Analysis, AnalyzedMove, Color, Game, PositionEval, Score } from './types.ts'
import { gameAccuracy, moveAccuracy, winPercent } from './winProb.ts'

/** How many positions get reviewed before the next update. Smaller fills in sooner; bigger spots far-off mates better. */
const CHUNK = 4

/** Anything that can judge a position. The app passes Stockfish; tests pass a fake. */
export type Evaluate = (startFen: string, movesSoFar: string[]) => Promise<PositionEval>

export async function analyzeGame(
  game: Game,
  evaluate: Evaluate,
  onPartial: (soFar: Analysis) => void = () => {},
): Promise<Analysis> {
  const total = game.moves.length + 1
  const positions: PositionEval[] = new Array(total)

  const graded: Graded[] = []
  let result!: Analysis

  // The game is reviewed in chunks from the start, so you can begin reading early.
  // Inside a chunk we work from the last position back to the first: the engine
  // remembers what it has searched, so a mate is also seen a few moves earlier.
  for (let start = 0; start < total; ) {
    const end = Math.min(start === 0 ? CHUNK : start + CHUNK - 1, total - 1)
    for (let i = end; i >= start; i--) {
      const fen = i === 0 ? game.startFen : game.moves[i - 1].fenAfter
      positions[i] =
        finishedPosition(fen) ?? (await evaluate(game.startFen, game.moves.slice(0, i).map((m) => m.uci)))
    }
    result = summarize(game, positions.slice(0, end + 1), graded)
    onPartial(result)
    start = end + 1
  }
  return result
}

/** A finished grade, with the engine results it was based on. */
interface Graded {
  basis: string
  move: AnalyzedMove
}

/**
 * Grades every move that has been searched so far. Grading is slow, so a move is only
 * graded again if its engine results changed; `graded` remembers the rest.
 */
function summarize(game: Game, searched: PositionEval[], graded: Graded[]): Analysis {
  const positions = [...searched] // reconcile swaps entries, so give it a copy
  reconcile(game, positions)
  const moves = game.moves
    .slice(0, positions.length - 1)
    .map((_, i) => {
      const basis = JSON.stringify([positions[i].lines, positions[i + 1].lines[0]])
      if (graded[i]?.basis !== basis) {
        graded[i] = { basis, move: gradeMove(game, i, positions[i], positions[i + 1]) }
      }
      return graded[i].move
    })
  const accuracyFor = (color: 'w' | 'b') =>
    gameAccuracy(moves.filter((m) => m.color === color).map((m) => m.accuracy))

  return {
    game,
    moves,
    evals: positions.map((p) => p.lines[0].score),
    accuracy: { w: accuracyFor('w'), b: accuracyFor('b') },
  }
}

/**
 * Searching the position after a move looks one step further than searching
 * before it. So for a move that was actually played, the later score wins, and
 * the candidate moves are re-ranked. Without this, a move that walks into mate
 * could still be called "Best".
 */
function reconcile(game: Game, positions: PositionEval[]) {
  for (let i = positions.length - 2; i >= 0; i--) {
    const { uci, color } = game.moves[i]
    const lines = positions[i].lines.map((line) =>
      line.pv[0] === uci ? { ...line, score: oneMoveEarlier(positions[i + 1].lines[0].score, color) } : line,
    )
    lines.sort((a, b) => winPercent(b.score, color) - winPercent(a.score, color))
    positions[i] = { lines }
  }
}

/** "Mate in N" counts the winner's moves, so it grows by one before the winner moves. */
function oneMoveEarlier(score: Score, mover: Color): Score {
  return score.kind === 'mate' && score.winner === mover ? { ...score, moves: score.moves + 1 } : score
}

/** Checkmate and dead draws have no moves to search, so we score them ourselves. */
export function finishedPosition(fen: string): PositionEval | null {
  const chess = new Chess(fen)
  if (chess.isCheckmate()) {
    const winner = chess.turn() === 'w' ? 'b' : 'w'
    return { lines: [{ score: { kind: 'mate', moves: 0, winner }, pv: [] }] }
  }
  if (chess.isStalemate() || chess.isInsufficientMaterial()) {
    return { lines: [{ score: { kind: 'cp', cp: 0 }, pv: [] }] }
  }
  return null
}

function gradeMove(game: Game, i: number, before: PositionEval, after: PositionEval): AnalyzedMove {
  const move = game.moves[i]
  const [best, second] = before.lines
  const evalBefore = best.score
  const evalAfter = after.lines[0].score
  const bestUci = best.pv[0]
  const isBest = move.uci === bestUci

  const winBefore = winPercent(evalBefore, move.color)
  const winAfter = winPercent(evalAfter, move.color)
  const winDrop = isBest ? 0 : Math.max(0, winBefore - winAfter)

  // A sacrifice only counts for pieces (not pawns or the king) that can be taken.
  const offered = move.piece === 'p' || move.piece === 'k' ? 0 : exchangeGain(move.fenAfter, move.to)
  const previous = game.moves[i - 1]

  const classification = classifyMove({
    isBest,
    winDrop,
    winBefore,
    winAfter,
    sacrificed: offered - (move.captured ? PIECE_VALUE[move.captured] : 0),
    secondBestGap: second ? winBefore - winPercent(second.score, move.color) : null,
    isRecapture: Boolean(previous?.captured && previous.to === move.to),
    forcesMate: evalAfter.kind === 'mate' && evalAfter.winner === move.color,
  })

  const bestLine = bestUci ? lineToSan(move.fenBefore, best.pv) : []
  const bestSan = bestLine[0]

  return {
    ...move,
    evalBefore,
    evalAfter,
    winDrop,
    accuracy: moveAccuracy(winDrop),
    classification,
    bestUci,
    bestSan,
    bestLine,
    bestPv: best.pv,
    replyPv: after.lines[0].pv,
    explanation: explainMove({
      move,
      classification,
      evalBefore,
      evalAfter,
      bestSan,
      bestPv: best.pv,
      replyPv: after.lines[0].pv,
    }),
  }
}
