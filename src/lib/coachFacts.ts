// Works out why a move was weak and writes a plain draft explanation, using only
// things chess.js and the engine have checked. The language model then rewrites
// the draft in a coach's voice. It never has to work out the chess by itself,
// which it is bad at.
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'
import { THRESHOLDS } from './classify.ts'
import { gameOverText } from './explore.ts'
import { exchangeGain, materialSwing, PIECE_NAME, PIECE_VALUE, uciToMove } from './material.ts'
import type { AnalyzedMove, Color, Score } from './types.ts'
import { formatScore, pawnSwing } from './winProb.ts'

const LINE_LENGTH = 5 // half-moves shown per line; engine lines get less reliable further out

/** One half-move of a line, with the board after it. */
export interface LineStep {
  uci: string
  san: string
  fen: string
}

/** What gets sent to the language model. Plain text only, and no player names. */
export interface CoachPayload {
  side: string
  moveNumber: string
  played: string
  better: string
  label: string
  draft: { problem: string; betterIdea: string } // our own explanation, to be rewritten
  background: string[] // more checked facts, for colour
}

export interface CoachSheet {
  payload: CoachPayload
  lines: { played: LineStep[]; better: LineStep[] } // for stepping on the board
  keySquares: { played: string[]; better: string[] } // at most two each
  positions: string[] // every board the coach may talk about
}

/** Does this move deserve a "Break It Down" button? */
export function isCoachable(move: AnalyzedMove): boolean {
  if (!move.bestSan || move.uci === move.bestUci) return false
  if (['inaccuracy', 'mistake', 'blunder'].includes(move.classification)) return true
  return move.classification === 'good' && pawnSwing(move.evalBefore, move.evalAfter, move.color) >= THRESHOLDS.bigSwing
}

export function buildCoachSheet(move: AnalyzedMove): CoachSheet {
  const me = move.color
  const played = playLine(move.fenAfter, move.replyPv)
  const better = playLine(move.fenBefore, move.bestPv)
  const playedPv = [move.uci, ...move.replyPv]

  const payload: CoachPayload = {
    side: NAME[me],
    moveNumber: move.fenBefore.split(' ')[5],
    played: move.san,
    better: better[0].san,
    label: move.classification,
    draft: writeDraft(move, better[0].san),
    background: [
      `With ${better[0].san}: ${scoreText(move.evalBefore)}`,
      `After ${move.san}: ${scoreText(move.evalAfter)}`,
      ...positionFacts(move.fenBefore, me),
      ...moveFacts(move.fenBefore, playedPv),
      ...moveFacts(move.fenBefore, move.bestPv),
      `The line after ${move.san}: ${tellLine(move.fenBefore, playedPv)}`,
      `The line with ${better[0].san}: ${tellLine(move.fenBefore, move.bestPv)}`,
    ],
  }

  return {
    payload,
    lines: { played, better },
    keySquares: {
      played: keySquares(move.fenBefore, playedPv, me, move.evalAfter),
      better: keySquares(move.fenBefore, move.bestPv, other(me), move.evalBefore),
    },
    positions: [move.fenBefore, move.fenAfter, ...played.map((s) => s.fen), ...better.map((s) => s.fen)],
  }
}

const NAME: Record<Color, string> = { w: 'White', b: 'Black' }
const other = (color: Color): Color => (color === 'w' ? 'b' : 'w')
const FILES = 'abcdefgh'

function playLine(fen: string, pv: string[]): LineStep[] {
  const chess = new Chess(fen)
  return pv.slice(0, LINE_LENGTH).map((uci) => {
    const { san, after } = chess.move(uciToMove(uci))
    return { uci, san, fen: after }
  })
}

function scoreText(score: Score): string {
  if (score.kind === 'mate') {
    if (score.moves === 0) return `${NAME[score.winner]} has delivered checkmate`
    return `${NAME[score.winner]} can force checkmate in ${score.moves}`
  }
  if (Math.abs(score.cp) < 50) return `roughly equal (${formatScore(score)})`
  return `${score.cp > 0 ? 'White' : 'Black'} is better by about ${Math.abs(score.cp / 100).toFixed(1)} pawns`
}

// ---------- Which pieces can be won? ----------

interface Target {
  square: Square
  piece: PieceSymbol
  gain: number
}

function listPieces(fen: string, color: Color) {
  return new Chess(fen).board().flat().filter((p) => p !== null).filter((p) => p.color === color)
}

/** The same board with `color` to move, or null if that would be an impossible position. */
function withTurn(fen: string, color: Color): string | null {
  const parts = fen.split(' ')
  if (parts[1] === color) return fen
  if (new Chess(fen).isCheck()) return null // the side to move can't just skip its turn
  parts[1] = color
  parts[3] = '-'
  return parts.join(' ')
}

/**
 * Wraps a slow function so it remembers its answers. One fact sheet asks about the
 * same few boards many times. The memory is emptied when it gets big.
 */
function remember<T>(work: (fen: string, color: Color) => T): (fen: string, color: Color) => T {
  const known = new Map<string, T>()
  return (fen, color) => {
    const key = fen + color
    if (!known.has(key)) {
      if (known.size > 200) known.clear()
      known.set(key, work(fen, color))
    }
    return known.get(key)!
  }
}

/** Pieces of `owner` that the other side could win by capturing, most valuable first. */
const winnable = remember(findWinnable)
const pieces = remember(listPieces)

function findWinnable(fen: string, owner: Color): Target[] {
  const turned = withTurn(fen, other(owner))
  if (!turned) return []
  const chess = new Chess(turned)
  return pieces(fen, owner)
    // Counting out an exchange is slow, so skip pieces nobody attacks.
    .filter((p) => p.type !== 'k' && chess.isAttacked(p.square, other(owner)))
    .map((p) => ({ square: p.square, piece: p.type, gain: exchangeGain(turned, p.square) }))
    .filter((t) => t.gain >= 1)
    .sort((a, b) => b.gain - a.gain)
}

const targetText = (t: Target, owner: Color) => `${NAME[owner]}'s ${PIECE_NAME[t.piece]} on ${t.square}`

/** Squares where `color` really captures within the next few moves of an engine line. */
function captureSquares(fen: string, pv: string[], color: Color): Set<string> {
  return new Set(playMoves(fen, pv.slice(0, LINE_LENGTH + 1)).filter((m) => m.captured && m.color === color).map((m) => m.to))
}

function playMoves(fen: string, pv: string[]): Move[] {
  const chess = new Chess(fen)
  return pv.map((uci) => chess.move(uciToMove(uci)))
}

/**
 * Pieces of `victim` that are in danger after the first move of `pv`. Counting
 * captures alone isn't enough: grabbing a piece can be a trap. So the engine's
 * own line has to take it too. A piece that just captured something of equal
 * value and gets taken back is a trade, not a loss.
 */
function inDanger(fen: string, pv: string[], victim: Color): Target[] {
  const taken = captureSquares(fen, pv, other(victim))
  const move = playMoves(fen, pv.slice(0, 1))[0]
  const isTrade = (t: Target) => t.square === move.to && move.captured && t.gain <= PIECE_VALUE[move.captured]
  return winnable(move.after, victim).filter((t) => taken.has(t.square) && !isTrade(t))
}

/** Up to two squares worth highlighting: pieces of `victim` newly in danger, or a king facing mate. */
function keySquares(fen: string, pv: string[], victim: Color, score: Score): string[] {
  if (score.kind === 'mate' && score.winner !== victim) {
    const after = playMoves(fen, pv.slice(0, 1))[0].after
    return pieces(after, victim).filter((p) => p.type === 'k').map((p) => p.square)
  }
  const old = new Set(winnable(fen, victim).map((t) => t.square))
  return inDanger(fen, pv, victim).filter((t) => !old.has(t.square)).slice(0, 2).map((t) => t.square)
}

/** Does the piece that just landed on `square` attack two or more valuable things at once? */
function forkText(fen: string, square: Square): string | null {
  const chess = new Chess(fen)
  const attacker = chess.get(square)
  if (!attacker) return null
  const enemy = other(attacker.color)
  // A piece that can simply be taken isn't much of a fork.
  const enemyTurn = withTurn(fen, enemy)
  if (enemyTurn && exchangeGain(enemyTurn, square) > 0) return null
  const hit = pieces(fen, enemy).filter(
    (p) =>
      chess.attackers(p.square, attacker.color).includes(square) &&
      (p.type === 'k' ||
        PIECE_VALUE[p.type] > PIECE_VALUE[attacker.type] ||
        (p.type !== 'p' && !chess.isAttacked(p.square, enemy))),
  )
  if (hit.length < 2) return null
  const names = hit.map((p) => `the ${PIECE_NAME[p.type]} on ${p.square}`).join(' and ')
  return `${NAME[attacker.color]}'s ${PIECE_NAME[attacker.type]} on ${square} attacks ${names} at the same time`
}

// ---------- Lasting features: king, pawns, files, diagonals ----------

/** Sentences that are true of this board. Comparing two boards shows what changed. */
function features(fen: string): string[] {
  const chess = new Chess(fen)
  const facts: string[] = []
  const pawnFiles = { w: [] as number[], b: [] as number[] }
  const pawns = { w: pieces(fen, 'w').filter((p) => p.type === 'p'), b: pieces(fen, 'b').filter((p) => p.type === 'p') }
  for (const color of ['w', 'b'] as const) {
    pawnFiles[color] = pawns[color].map((p) => FILES.indexOf(p.square[0]))
  }

  for (let f = 0; f < 8; f++) {
    if (!pawnFiles.w.includes(f) && !pawnFiles.b.includes(f)) facts.push(`The ${FILES[f]}-file is open (no pawns on it)`)
  }

  for (const color of ['w', 'b'] as const) {
    const name = NAME[color]
    const home = color === 'w' ? '1' : '8'
    const forward = color === 'w' ? 1 : -1

    for (let f = 0; f < 8; f++) {
      const count = pawnFiles[color].filter((file) => file === f).length
      if (count > 1) facts.push(`${name} has doubled pawns on the ${FILES[f]}-file`)
      if (count && !pawnFiles[color].includes(f - 1) && !pawnFiles[color].includes(f + 1)) {
        facts.push(`${name}'s ${FILES[f]}-pawn is isolated (no pawn beside it to defend it)`)
      }
    }
    for (const pawn of pawns[color]) {
      const file = FILES.indexOf(pawn.square[0])
      const blocked = pawns[other(color)].some(
        (p) =>
          Math.abs(FILES.indexOf(p.square[0]) - file) <= 1 &&
          (Number(p.square[1]) - Number(pawn.square[1])) * forward > 0,
      )
      if (!blocked) facts.push(`${name}'s ${pawn.square[0]}-pawn is passed (no enemy pawn can stop it)`)
    }

    const king = pieces(fen, color).find((p) => p.type === 'k')!.square
    const kingFile = FILES.indexOf(king[0])
    for (let f = Math.max(0, kingFile - 1); f <= Math.min(7, kingFile + 1); f++) {
      if (!pawnFiles[color].includes(f)) {
        facts.push(`${name} has no pawn on the ${FILES[f]}-file, ${f === kingFile ? 'where' : 'next to where'} the ${name} king stands`)
      }
    }
    const rights = chess.getCastlingRights(color)
    if (!rights.k && !rights.q && (king[0] === 'd' || king[0] === 'e')) {
      facts.push(`${name}'s king is in the middle of the board and can no longer castle`)
    }

    for (const bishop of pieces(fen, color).filter((p) => p.type === 'b')) {
      if (['b2', 'g7'].includes(bishop.square)) facts.push(`${name}'s bishop on ${bishop.square} is on the long a1-h8 diagonal`)
      if (['g2', 'b7'].includes(bishop.square)) facts.push(`${name}'s bishop on ${bishop.square} is on the long h1-a8 diagonal`)
    }
  }
  return facts
}

/** Features of `after` that weren't there `before`. */
function newFeatures(before: string, after: string): string[] {
  const old = new Set(features(before))
  return features(after).filter((fact) => !old.has(fact))
}

// ---------- The draft explanation ----------

/** "pawn on d5". In an en passant capture the pawn isn't on the square being moved to. */
const takenPiece = (m: Move) =>
  `${PIECE_NAME[m.captured!]} on ${m.isEnPassant() ? m.to[0] + m.from[1] : m.to}`

const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`

/** The first capture by `color` in a line that wins something, after counting an immediate recapture. */
function firstGain(fen: string, pv: string[], color: Color): Move | undefined {
  const moves = playMoves(fen, pv.slice(0, 8))
  return moves.find((move, i) => {
    if (move.color !== color || !move.captured) return false
    const [before, after] = [moves[i - 1], moves[i + 1]]
    let gain = PIECE_VALUE[move.captured]
    if (before?.captured && before.to === move.to) gain -= PIECE_VALUE[before.captured]
    if (after?.captured && after.to === move.to) gain -= PIECE_VALUE[move.piece]
    return gain > 0
  })
}

/** Picks the main reason the move was weak, and the main point of the better one. */
function writeDraft(move: AnalyzedMove, betterSan: string): CoachPayload['draft'] {
  const me = move.color
  const enemy = other(me)
  const fen = move.fenBefore
  const playedPv = [move.uci, ...move.replyPv]
  const cost = materialSwing(fen, move.bestPv, me) - materialSwing(fen, playedPv, me)
  const reply = playMoves(move.fenAfter, move.replyPv.slice(0, 1))[0]
  const gain = firstGain(fen, playedPv, enemy)
  const walksIntoMate = move.evalAfter.kind === 'mate' && move.evalAfter.winner === enemy

  let problem: string
  if (walksIntoMate && reply) {
    problem = reply.san.endsWith('#')
      ? `${move.san} allows ${reply.san}, which is checkmate.`
      : `${move.san} lets ${NAME[enemy]} force checkmate, starting with ${reply.san}.`
  } else if (!reply) {
    problem = `${move.san} ends the game at once. ${gameOverText(new Chess(move.fenAfter))}`
  } else if (cost >= 1 && gain) {
    const target = takenPiece(gain)
    if (gain.san !== reply.san) problem = `${move.san} overlooks the reply ${reply.san}. It prepares ${gain.san}, which wins the ${target}.`
    else if (gain.to === move.to) problem = `${move.san} puts the ${target} where ${NAME[enemy]} can take it with ${gain.san}.`
    else {
      problem = winnable(fen, me).some((t) => t.square === gain.to)
        ? `The ${target} was already under threat, and ${move.san} does nothing about it. ${NAME[enemy]} takes it with ${gain.san}.`
        : `${move.san} leaves the ${target} unprotected, and ${NAME[enemy]} takes it with ${gain.san}.`
    }
    problem += ` Compared with the better line, this costs ${NAME[me]} about ${points(cost)} of material.`
  } else {
    // A small weakness can't explain a huge loss, so it only counts for modest slips.
    const modest = pawnSwing(move.evalBefore, move.evalAfter, me) < 2.5
    const ideas = replyIdeas(move, reply)
    const weak = modest ? weaknesses(fen, playedPv, move.bestPv, me) : []
    const trade = move.captured && reply.to === move.to && PIECE_VALUE[move.captured] === PIECE_VALUE[move.piece]
    if (ideas.length) problem = `${move.san} allows ${reply.san}, which ${ideas.join(' and ')}.`
    else if (weak.length) problem = `${move.san} harms ${NAME[me]}'s position in the long run. After it, ${weak.join(', and ')}.`
    else if (trade) {
      const active = reply.piece !== 'p' && reply.from[1] === (enemy === 'w' ? '1' : '8')
      problem = `${move.san} trades the ${PIECE_NAME[move.piece]} for the ${PIECE_NAME[move.captured!]} without gaining anything`
      problem += active ? `, and taking back with ${reply.san} brings ${NAME[enemy]}'s ${PIECE_NAME[reply.piece]} into play.` : '.'
    } else if (modest) problem = `${move.san} does little for ${NAME[me]}'s position, and ${NAME[enemy]} gets the easier game after ${reply.san}.`
    else problem = `${move.san} allows the strong reply ${reply.san}, and ${NAME[me]}'s position becomes much harder to hold.`

    const { evalAfter } = move
    const losing = evalAfter.kind === 'cp' && evalAfter.cp * (me === 'w' ? 1 : -1) <= -100
    if (losing && materialSwing(fen, playedPv, me) >= 1) {
      problem += ` The material ${NAME[me]} wins doesn't make up for the worse position.`
    }
  }

  const purpose = purposes(fen, move.bestPv)
  const wins = firstGain(fen, move.bestPv, me)
  const sentences: string[] = []
  if (move.evalBefore.kind === 'mate' && move.evalBefore.winner === me) {
    sentences.push(`${betterSan} forces checkmate in ${move.evalBefore.moves}.`)
  } else {
    if (materialSwing(fen, move.bestPv, me) >= 1 && wins) {
      sentences.push(`${betterSan} wins material: ${wins.san} picks up the ${takenPiece(wins)}.`)
    } else if (cost >= 1) sentences.push(`${betterSan} avoids that loss.`)
    else if (walksIntoMate) sentences.push(`${betterSan} avoids the checkmate.`)
    if (purpose.length) sentences.push(`${betterSan} ${purpose.slice(0, 2).join(' and ')}.`)
    if (!sentences.length) sentences.push(`${betterSan} keeps more of ${NAME[me]}'s position together.`)
    const { evalBefore } = move
    const behind = evalBefore.kind === 'cp' && evalBefore.cp * (me === 'w' ? 1 : -1) <= -100
    if (behind) sentences.push(`The position stays difficult for ${NAME[me]}, but this limits the damage.`)
  }
  return { problem, betterIdea: sentences.join(' ') }
}

/** What the opponent's answer achieves, as endings to "allows Qxg2, which ...". */
function replyIdeas(move: AnalyzedMove, reply: Move): string[] {
  const me = move.color
  const ideas: string[] = []
  const gain = firstGain(move.fenBefore, [move.uci, ...move.replyPv], other(me))
  if (gain && gain.san === reply.san) ideas.push(`takes the ${takenPiece(reply)}`)
  const fork = forkText(reply.after, reply.to)
  if (fork) ideas.push(fork.replace(/^.* attacks /, 'attacks '))
  else {
    const old = new Set(winnable(move.fenAfter, me).map((t) => t.square))
    const target = winnable(reply.after, me).find((t) => !old.has(t.square) && t.piece !== 'p')
    if (target) ideas.push(`attacks the ${PIECE_NAME[target.piece]} on ${target.square}`)
    else if (ideas.length && reply.san.endsWith('+')) ideas.push('gives check')
  }
  return ideas
}

/** Lasting damage in the played line that the better line doesn't have, worst first. */
function weaknesses(fen: string, playedPv: string[], bestPv: string[], me: Color): string[] {
  const end = (pv: string[]) => playMoves(fen, pv.slice(0, LINE_LENGTH + 1)).at(-1)!.after
  const avoided = new Set(features(end(bestPv)))
  const mine = newFeatures(fen, end(playedPv)).filter((f) => f.startsWith(NAME[me]) && !avoided.has(f))
  const order = ['can no longer castle', 'king stands', 'doubled', 'isolated']
  return order.flatMap((word) => mine.filter((f) => f.includes(word))).slice(0, 2)
}

/** What a good move is for, as endings to "Nf3 ...". */
function purposes(fen: string, pv: string[]): string[] {
  const move = playMoves(fen, pv.slice(0, 1))[0]
  const me = move.color
  const home = me === 'w' ? '1' : '8'
  const list: string[] = []
  if (move.san.startsWith('O-O')) list.push('brings the king to safety and the rook into play')
  if (move.captured) {
    const back = playMoves(fen, pv.slice(0, 2))[1]
    list.push(
      back?.captured && back.to === move.to && PIECE_VALUE[move.captured] === PIECE_VALUE[move.piece]
        ? `trades off the ${takenPiece(move)}`
        : `takes the ${takenPiece(move)}`,
    )
  }
  if ('nb'.includes(move.piece) && move.from[1] === home && move.to[1] !== home) {
    list.push(`develops the ${PIECE_NAME[move.piece]} from the back rank`)
  }
  const stillThreatened = new Set(winnable(move.after, me).map((t) => t.square))
  const saved = winnable(fen, me).find((t) => t.square !== move.from && !stillThreatened.has(t.square))
  if (saved) list.push(`takes care of the threat to the ${PIECE_NAME[saved.piece]} on ${saved.square}`)
  const old = new Set(winnable(fen, other(me)).map((t) => t.square))
  const target = inDanger(fen, pv, other(me)).find((t) => !old.has(t.square))
  if (target) list.push(`threatens the ${PIECE_NAME[target.piece]} on ${target.square}`)
  if (move.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(move.to)) list.push('claims space in the centre')
  const bishop = freedBishop(fen, move)
  if (bishop) list.push(`frees ${move.from} for the bishop on ${bishop}, where it would control a long diagonal`)
  if (!list.length && move.san.endsWith('+')) list.push('gives check, so the opponent has to respond')
  return list
}

/** For b3 or g3 and the like: the home square of the bishop that can now use the empty square. */
function freedBishop(fen: string, move: Move): Square | null {
  const [home, second] = move.color === 'w' ? ['1', '2'] : ['8', '7']
  const file = { b: 'c', g: 'f' }[move.from[0]]
  if (move.piece !== 'p' || move.captured || !file || move.from[1] !== second) return null
  const bishop = new Chess(fen).get(`${file}${home}` as Square)
  return bishop?.type === 'b' && bishop.color === move.color ? (`${file}${home}` as Square) : null
}

// ---------- Background facts ----------

function positionFacts(fen: string, me: Color): string[] {
  const facts = features(fen)
  if (new Chess(fen).isCheck()) facts.push(`${NAME[me]} is in check`)
  return facts.map((fact) => `Before the move: ${fact}`)
}

/** "Black plays Bxf3, capturing the knight on f3, with check" */
function describe(move: Move): string {
  let text = `${NAME[move.color]} plays ${move.san}`
  if (move.captured) text += `, capturing a ${PIECE_NAME[move.captured]}`
  if (move.promotion) text += `, promoting to a ${PIECE_NAME[move.promotion]}`
  if (move.san.endsWith('#')) text += ', checkmate'
  else if (move.san.endsWith('+')) text += ', with check'
  return text
}

/** What the first move of an engine line does by itself. */
function moveFacts(fen: string, pv: string[]): string[] {
  const chess = new Chess(fen)
  const move = playMoves(fen, pv.slice(0, 1))[0]
  const me = move.color
  const enemy = other(me)
  const facts: string[] = []

  const before = chess.getCastlingRights(me)
  const after = new Chess(move.after).getCastlingRights(me)
  if (!move.san.startsWith('O-O') && (before.k || before.q) && !after.k && !after.q) {
    facts.push(`${NAME[me]} gives up the right to castle`)
  }
  if (move.piece === 'p') {
    const king = pieces(fen, me).find((p) => p.type === 'k')!.square
    const home = me === 'w' ? '1' : '8'
    const nearKing =
      king[0] === 'e' ? move.from[0] === 'f' && king[1] === home : Math.abs(FILES.indexOf(king[0]) - FILES.indexOf(move.from[0])) <= 1
    const ahead = (Number(move.from[1]) - Number(king[1])) * (me === 'w' ? 1 : -1)
    if (nearKing && king[0] !== 'd' && ahead >= 1 && ahead <= 2) {
      facts.push(`The ${move.from[0]}-pawn was sheltering ${NAME[me]}'s king on ${king}, and it has moved`)
    }
  }
  for (const purpose of purposes(fen, pv)) facts.push(`It ${purpose}`)
  for (const t of inDanger(fen, pv, me)) facts.push(`${targetText(t, me)} is in danger`)
  const fork = forkText(move.after, move.to)
  if (fork) facts.push(fork)
  for (const fact of newFeatures(fen, move.after)) facts.push(`Now ${fact}`)
  return facts.map((fact) => `${move.san}: ${fact}`)
}

/** A line told move by move, with how the material ends up once the captures stop. */
function tellLine(fen: string, pv: string[]): string {
  const moves = playMoves(fen, pv.slice(0, LINE_LENGTH + 1))
  const me = moves[0].color
  const swing = materialSwing(fen, pv, me)
  const result =
    swing === 0
      ? 'material ends up the same as before'
      : `${NAME[me]} ends up ${points(Math.abs(swing))} of material ${swing > 0 ? 'ahead of' : 'behind'} where it was before`
  const forks = moves.slice(1).map((m) => forkText(m.after, m.to)).filter((text) => text !== null)
  return [moves.map(describe).join('; '), ...forks, result].join('. ')
}
