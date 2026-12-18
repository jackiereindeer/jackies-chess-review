// Reads PGN (the standard text format for chess games) into our Game shape.
import { Chess } from 'chess.js'
import type { Game } from './types.ts'

export function parseGame(pgn: string): Game {
  if ((pgn.match(/^\s*\[White /gm) ?? []).length > 1) {
    throw new Error('That\'s more than one game. Paste one game at a time.')
  }
  const chess = new Chess()
  try {
    chess.loadPgn(pgn.trim())
  } catch (error) {
    const { message } = error as Error
    // chess.js describes layout problems in programmer terms ("Expected brace comment...").
    const reason = message.startsWith('Expected') ? 'Check that the whole game was copied.' : message
    throw new Error(`That PGN couldn't be read. ${reason}`)
  }
  const history = chess.history({ verbose: true })
  if (history.length === 0) throw new Error('No moves found. Paste a full PGN with at least one move.')
  if (!isPossible(history[0].before)) throw new Error('The game starts from an impossible position.')

  const headers = chess.getHeaders()
  const name = (value: string | undefined, fallback: string) =>
    value && value !== '?' ? value : fallback

  return {
    white: name(headers.White, 'White'),
    black: name(headers.Black, 'Black'),
    result: headers.Result ?? '*',
    startFen: history[0].before,
    moves: history.map((m) => ({
      san: m.san,
      uci: m.lan,
      from: m.from,
      to: m.to,
      color: m.color,
      piece: m.piece,
      captured: m.captured,
      fenBefore: m.before,
      fenAfter: m.after,
    })),
  }
}

/** False if the side that just moved left its king in check. The engine can't handle that. */
function isPossible(fen: string): boolean {
  const chess = new Chess(fen)
  const mover = chess.turn()
  const [king] = chess.findPiece({ type: 'k', color: mover === 'w' ? 'b' : 'w' })
  return !chess.isAttacked(king, mover)
}
