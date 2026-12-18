import { PLANETS, rollPlanets } from './planets.ts'
import { gameOverText, replay, tryMove } from './explore.ts'
import { FAMOUS_GAMES, toPgn } from './famousGames.ts'
// Automated checks for the logic. Run with: npm test
import { Chess } from 'chess.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeGame } from './analyzeGame.ts'
import { classifyMove, type MoveFacts } from './classify.ts'
import { exchangeGain, lostPieces, materialSwing } from './material.ts'
import { parseGame } from './parseGame.ts'
import { SAMPLE_PGN } from './sampleGame.ts'
import type { AnalyzedMove } from './types.ts'
import { parseInfoLine } from './uci.ts'
import { formatScore, gameAccuracy, moveAccuracy, winPercent } from './winProb.ts'

test('win percentage', () => {
  assert.equal(winPercent({ kind: 'cp', cp: 0 }, 'w'), 50)
  assert.ok(winPercent({ kind: 'cp', cp: 300 }, 'w') > 70)
  assert.ok(winPercent({ kind: 'cp', cp: 300 }, 'b') < 30)
  assert.equal(winPercent({ kind: 'mate', moves: 3, winner: 'b' }, 'w'), 0)
})

test('accuracy and score labels', () => {
  assert.ok(moveAccuracy(0) > 99.9)
  assert.ok(moveAccuracy(30) < 30)
  assert.ok(gameAccuracy([100, 100, 100, 10]) < 77.5) // below the plain average
  assert.equal(formatScore({ kind: 'cp', cp: -150 }), '-1.50')
  assert.equal(formatScore({ kind: 'mate', moves: 2, winner: 'b' }), '-M2')
})

test('engine output is flipped to White point of view', () => {
  const info = parseInfoLine('info depth 9 multipv 2 score cp 40 nodes 5 pv e7e5 g1f3', 'b')
  assert.deepEqual(info, { index: 1, pv: ['e7e5', 'g1f3'], score: { kind: 'cp', cp: -40 } })
  assert.deepEqual(parseInfoLine('info depth 9 score mate -2 pv a2a3', 'w')?.score, {
    kind: 'mate', moves: 2, winner: 'b',
  })
  assert.equal(parseInfoLine('info depth 9 score cp 1 lowerbound pv a2a3', 'w'), null)
})

test('capture counting', () => {
  // Black knight on e5 is undefended: White's d4 pawn wins 3 points.
  assert.equal(exchangeGain('4k3/8/8/4n3/3P4/8/8/4K3 w - - 0 1', 'e5'), 3)
  // Defended pawn: a queen should not take it.
  assert.equal(exchangeGain('4k3/8/3p4/4p3/8/8/4Q3/4K3 w - - 0 1', 'e5'), 0)
  assert.equal(materialSwing('4k3/8/8/4n3/3P4/8/8/4K3 w - - 0 1', ['d4e5'], 'w'), 3)
})

test('classification thresholds', () => {
  const base: MoveFacts = {
    isBest: false, winDrop: 0, winBefore: 50, winAfter: 50,
    sacrificed: 0, secondBestGap: 0, isRecapture: false, forcesMate: false,
  }
  assert.equal(classifyMove({ ...base, winDrop: 3 }), 'good')
  assert.equal(classifyMove({ ...base, winDrop: 7 }), 'inaccuracy')
  assert.equal(classifyMove({ ...base, winDrop: 12 }), 'mistake')
  assert.equal(classifyMove({ ...base, winDrop: 40 }), 'blunder')
  assert.equal(classifyMove({ ...base, isBest: true }), 'best')
  assert.equal(classifyMove({ ...base, isBest: true, secondBestGap: 30 }), 'great')
  assert.equal(classifyMove({ ...base, isBest: true, sacrificed: 3 }), 'brilliant')
  // Already winning: a sacrifice is only brilliant if it forces mate.
  const winning = { ...base, isBest: true, sacrificed: 9, winBefore: 100, winAfter: 100 }
  assert.equal(classifyMove(winning), 'best')
  assert.equal(classifyMove({ ...winning, forcesMate: true }), 'brilliant')
})

test('PGN parsing', () => {
  assert.equal(parseGame(SAMPLE_PGN).moves.length, 33)
  assert.throws(() => parseGame('hello'))
  assert.throws(() => parseGame(''))
  assert.throws(() => parseGame(`${SAMPLE_PGN}\n\n${SAMPLE_PGN}`), /more than one game/)
  assert.throws(() => parseGame('1. e4 -- 2. d4 *'), /whole game was copied/)
  // Black is in check while it's White's turn, which can't happen. The engine can't handle it.
  assert.throws(() => parseGame('[SetUp "1"]\n[FEN "4k3/4R3/8/8/8/8/8/4K3 w - - 0 1"]\n\n1. Kd1 *'), /impossible/)
})

test('full analysis with a fake engine', async () => {
  // Fool's mate. The fake engine only "notices" the mate once it is available.
  const game = parseGame('1. f3 e5 2. g4 Qh4#')
  const result = await analyzeGame(game, async (_fen, moves) => ({
    lines: [
      moves.length === 3
        ? { score: { kind: 'mate', moves: 1, winner: 'b' }, pv: ['d8h4'] }
        : { score: { kind: 'cp', cp: 0 }, pv: [] },
    ],
  }))
  assert.equal(result.moves[2].classification, 'blunder')
  assert.match(result.moves[2].explanation, /checkmate in 1/)
  assert.match(result.moves[3].explanation, /^Checkmate/)
  assert.equal(result.evals.length, 5)
  assert.ok(result.accuracy.b > result.accuracy.w)
})

test('a later, deeper result overrules the earlier "best move"', async () => {
  const game = parseGame('1. f3 e5 2. g4 Qh4#')
  const even = { kind: 'cp' as const, cp: 0 }
  const result = await analyzeGame(game, async (_fen, moves) => {
    // Before move 3 the engine wrongly prefers g4, with d4 as runner-up.
    if (moves.length === 2) {
      return { lines: [{ score: even, pv: ['g2g4'] }, { score: even, pv: ['d2d4'] }] }
    }
    const mate = { kind: 'mate' as const, moves: 1, winner: 'b' as const }
    return { lines: [{ score: moves.length === 3 ? mate : even, pv: moves.length === 3 ? ['d8h4'] : [] }] }
  })
  assert.equal(result.moves[2].classification, 'blunder')
  assert.equal(result.moves[2].bestSan, 'd4')
})

test('a dropped piece is reported as hanging', async () => {
  const game = parseGame('1. e4 e5 2. Qh5 Nc6 3. Qxe5+ Nxe5')
  const result = await analyzeGame(game, async (_fen, moves) => ({
    lines: [
      moves.length >= 5
        ? { score: { kind: 'cp', cp: -800 }, pv: moves.length === 5 ? ['c6e5'] : [] }
        : { score: { kind: 'cp', cp: 0 }, pv: [] },
    ],
  }))
  assert.equal(result.moves[4].classification, 'blunder')
  assert.match(result.moves[4].explanation, /queen on e5 hanging/)
})

test('trying your own moves', () => {
  const start = replay('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [])
  assert.deepEqual(tryMove(start.fen(), 'g1', 'f3'), { uci: 'g1f3', san: 'Nf3' })
  assert.equal(tryMove(start.fen(), 'g1', 'g3'), null)
  assert.equal(tryMove('8/P6k/8/8/8/8/7K/8 w - - 0 1', 'a7', 'a8', 'n')?.uci, 'a7a8n')
  const mated = replay(start.fen(), ['f2f3', 'e7e5', 'g2g4', 'd8h4'])
  assert.equal(gameOverText(mated), 'Checkmate. Black wins.')
})

test('long games are reviewed in chunks', async () => {
  const shuffle = 'Nf3 Nf6 Ng1 Ng8 '.repeat(6)
  const game = parseGame(shuffle)
  const seen: number[] = []
  const result = await analyzeGame(
    game,
    async () => ({ lines: [{ score: { kind: 'cp', cp: 0 }, pv: [] }] }),
    (soFar) => seen.push(soFar.moves.length),
  )
  assert.deepEqual(seen, [4, 8, 12, 16, 20, 24])
  assert.equal(result.evals.length, 25)
})

test('a move is graded again only when its engine results change', async () => {
  const game = parseGame(SAMPLE_PGN)
  const seen: AnalyzedMove[][] = []
  await analyzeGame(
    game,
    async (_fen, moves) => ({ lines: [{ score: { kind: 'cp', cp: moves.length * 10 }, pv: [] }] }),
    (soFar) => seen.push(soFar.moves),
  )
  assert.equal(seen.at(-1)![0], seen[0][0]) // the very same object, not a copy
})

test('every intro screen game has only legal moves', () => {
  assert.equal(FAMOUS_GAMES.length, 100)
  for (const game of FAMOUS_GAMES) assert.equal(parseGame(toPgn(game)).moves.length, game.moves.split(' ').length)
})

test('planets spawn by chance, each in its own spot', () => {
  // A roll of 0 wins every chance; a roll just under 1 only wins the 100% one.
  const all = rollPlanets(() => 0)
  assert.equal(all.length, PLANETS.length)
  assert.equal(new Set(all.map((p) => `${p.left},${p.top}`)).size, PLANETS.length)
  assert.deepEqual(rollPlanets(() => 0.999).map((p) => p.name), ['earth'])
})

test('captured pieces are counted from the position', () => {
  const start = new Chess().fen()
  assert.deepEqual(lostPieces(start, start, 'w'), [])
  const traded = replay(start, ['e2e4', 'd7d5', 'e4d5', 'd8d5']).fen()
  assert.deepEqual(lostPieces(start, traded, 'w'), ['p'])
  assert.deepEqual(lostPieces(start, traded, 'b'), ['p'])
  // A pawn that became a queen was not captured.
  assert.deepEqual(lostPieces('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'Q3k3/8/8/8/8/8/8/4K3 b - - 0 1', 'w'), [])
})
