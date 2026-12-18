// Shared "shapes" of data. A type is like a form with named blanks:
// TypeScript checks that every blank is filled with the right kind of thing.

export type Color = 'w' | 'b'

/** An engine score, always stated from a fixed point of view (never "side to move"). */
export type Score =
  | { kind: 'cp'; cp: number } // centipawns: 100 = one pawn. Positive = White is better.
  | { kind: 'mate'; moves: number; winner: Color } // moves 0 = checkmate is on the board

/** One candidate continuation from the engine. */
export interface EngineLine {
  score: Score
  pv: string[] // "principal variation": the expected moves, in UCI form such as "e2e4"
}

/** Everything the engine says about one position. lines[0] is the best. */
export interface PositionEval {
  lines: EngineLine[]
}

export type Classification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'

export interface GameMove {
  san: string // human notation, e.g. "Nf3"
  uci: string // engine notation, e.g. "g1f3"
  from: string
  to: string
  color: Color
  piece: string
  captured?: string
  fenBefore: string // FEN = a one-line text snapshot of the board
  fenAfter: string
}

export interface Game {
  white: string
  black: string
  result: string
  startFen: string
  moves: GameMove[]
}

export interface AnalyzedMove extends GameMove {
  evalBefore: Score
  evalAfter: Score
  winDrop: number // win-chance points the mover gave up (0-100)
  accuracy: number
  classification: Classification
  bestUci?: string
  bestSan?: string
  bestLine: string[] // best continuation in SAN
  bestPv: string[] // the same continuation in UCI form
  replyPv: string[] // what the engine expects after the move that was played, in UCI form
  explanation: string
}

export interface Analysis {
  game: Game
  moves: AnalyzedMove[]
  evals: Score[] // one per position: evals[0] is the start, evals[n] is after move n
  accuracy: { w: number; b: number }
}
