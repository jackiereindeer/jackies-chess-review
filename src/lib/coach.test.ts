// Checks for the coach: facts, answer checking, caching and the middleman.
import assert from 'node:assert/strict'
import test from 'node:test'
import { handleCoach } from '../../server/coach.ts'
import { analyzeGame } from './analyzeGame.ts'
import { askCoach, askQuestion, isGrounded } from './coach.ts'
import { buildCoachSheet, isCoachable } from './coachFacts.ts'
import { FAMOUS_GAMES, toPgn } from './famousGames.ts'
import { Chess } from 'chess.js'
import { parseGame } from './parseGame.ts'
import type { AnalyzedMove, Score } from './types.ts'

const cp = (n: number): Score => ({ kind: 'cp', cp: n })

/** Grades one move with made-up engine lines. */
async function review(pgn: string, bestPv: string[], replyPv: string[], before: Score, after: Score) {
  const game = parseGame(pgn)
  const last = game.moves.length
  const result = await analyzeGame(game, async (_fen, moves) => ({
    lines: [
      moves.length === last
        ? { score: after, pv: replyPv }
        : moves.length === last - 1
          ? { score: before, pv: bestPv }
          : { score: before, pv: [] },
    ],
  }))
  return result.moves[last - 1]
}

// White drops the queen on e5 instead of developing.
const queenDrop = () =>
  review('1. e4 e5 2. Qh5 Nc6 3. Qxe5+', ['f1c4', 'g7g6', 'h5f3'], ['c6e5', 'd2d4'], cp(0), cp(-800))

test('the draft names what was lost and the sheet shows both lines', async () => {
  const move = await queenDrop()
  assert.ok(isCoachable(move))
  const sheet = buildCoachSheet(move)
  const { draft } = sheet.payload
  assert.equal(sheet.payload.played, 'Qxe5+')
  assert.equal(sheet.payload.better, 'Bc4')
  assert.deepEqual(sheet.lines.played.map((s) => s.san), ['Nxe5', 'd4'])
  assert.deepEqual(sheet.lines.better.map((s) => s.san), ['Bc4', 'g6', 'Qf3'])
  assert.match(draft.problem, /^Qxe5\+ puts the queen on e5 where Black can take it with Nxe5\..* 8 points/)
  assert.match(draft.betterIdea, /^Bc4 avoids that loss\. Bc4 develops the bishop from the back rank/)
  assert.deepEqual(sheet.keySquares.played, ['e5'])
})

test('the draft notices ideas: fianchetto, castling, king cover, mate', async () => {
  const g3 = await review('1. a3', ['g2g3'], ['e7e5'], cp(50), cp(-150))
  assert.match(buildCoachSheet(g3).payload.draft.betterIdea, /frees g2 for the bishop on f1/)

  const f3 = await review('1. f3', ['e2e4'], ['e7e5'], cp(50), cp(-150))
  assert.ok(buildCoachSheet(f3).payload.background.some((f) => /f-pawn was sheltering White's king/.test(f)))

  const ke2 = await review('1. e4 e5 2. Ke2', ['g1f3'], ['g8f6'], cp(30), cp(-150))
  assert.match(buildCoachSheet(ke2).payload.draft.problem, /White's king is in the middle of the board and can no longer castle/)

  const mate = await review('1. f3 e5 2. g4', ['e2e4'], ['d8h4'], cp(0), { kind: 'mate', moves: 1, winner: 'b' })
  assert.equal(buildCoachSheet(mate).payload.draft.problem, 'g4 allows Qh4#, which is checkmate.')
  assert.deepEqual(buildCoachSheet(mate).keySquares.played, ['e1'])
})

test('trades and poisoned pawns are not called losses', async () => {
  // 4...Bxf3 5.Qxf3 is an even trade, so the bishop isn't "in danger".
  const trade = await review(
    '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3', ['b8d7', 'e5d6', 'f8d6'], ['d1f3', 'd6e5', 'f3b3'], cp(80), cp(150),
  )
  const sheet = buildCoachSheet(trade)
  assert.ok(!JSON.stringify(sheet.payload).includes('bishop on f3 is in danger'))
  assert.match(sheet.payload.draft.problem, /^Bxf3 trades the bishop for the knight without gaining anything, and taking back with Qxf3 brings White's queen into play/)
  assert.deepEqual(sheet.keySquares.played, [])

  // 3...Nd4 leaves e5 undefended, but taking it is a mistake and the engine doesn't.
  const bait = await review(
    '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4', ['g8f6', 'd2d3'], ['f3d4', 'e5d4', 'e1g1'], cp(10), cp(120),
  )
  const text = JSON.stringify(buildCoachSheet(bait).payload)
  assert.ok(!text.includes('pawn on e5 is in danger'))
  assert.ok(!text.includes('pawn on e5 unprotected'))
})

test("the draft blames the opponent's reply, not a side issue", async () => {
  const start = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5'
  const missed = await review(
    start, ['f3d4', 'e5d4'], ['d8g5', 'c4f7', 'e8d8', 'e1g1', 'g5e5'], cp(120), cp(-60),
  )
  assert.match(buildCoachSheet(missed).payload.draft.problem, /^Nxe5 overlooks the reply Qg5\. It prepares Qxe5/)

  const greedy = await review(
    start + ' Qg5 5. Nxf7', ['e1g1', 'g5e5'], ['g5g2', 'd2d3', 'd7d5', 'c4b5', 'c7c6'], cp(-60), cp(-770),
  )
  assert.equal(
    buildCoachSheet(greedy).payload.draft.problem,
    'Nxf7 allows Qxg2, which takes the pawn on g2 and attacks the rook on h1.',
  )
})

test('an en passant capture names the square the pawn was really on', async () => {
  const move = await review('1. e4 a6 2. e5 d5 3. a3', ['e5d6', 'c7d6'], ['e7e6'], cp(50), cp(-150))
  assert.match(buildCoachSheet(move).payload.draft.betterIdea, /pawn on d5/)
})

test('only moves with something to explain get the button', async () => {
  assert.ok(!isCoachable(await review('1. e4', ['e2e4'], ['e7e5'], cp(30), cp(30)))) // the best move
  assert.ok(!isCoachable(await review('1. d4', ['e2e4'], ['d7d5'], cp(30), cp(20)))) // nearly as good
  const slip = await review('1. d4', ['e2e4'], ['d7d5'], cp(1000), cp(700)) // still winning, but 3 pawns gone
  assert.equal(slip.classification, 'good')
  assert.ok(isCoachable(slip))
  assert.doesNotMatch(slip.explanation, /solid move/)
})

test('a stalemate blunder has no punishment line but still works', async () => {
  const pgn = '[SetUp "1"]\n[FEN "7k/8/6K1/8/8/8/8/5Q2 w - - 0 1"]\n\n1. Qf7 *'
  const move = await review(pgn, ['f1f8'], [], { kind: 'mate', moves: 1, winner: 'w' }, cp(0))
  const sheet = buildCoachSheet(move)
  assert.equal(sheet.lines.played.length, 0)
  assert.equal(sheet.payload.draft.problem, 'Qf7 ends the game at once. Draw by stalemate.')
  assert.equal(sheet.payload.draft.betterIdea, 'Qf8# forces checkmate in 1.')
})

test('fact sheets can be built for every kind of position', () => {
  // Pretend each move of 30 real games was wrong and the first legal move was better.
  for (const famous of FAMOUS_GAMES.slice(0, 30)) {
    const { moves } = parseGame(toPgn(famous))
    moves.forEach((m, i) => {
      const other = new Chess(m.fenBefore).moves({ verbose: true }).find((o) => o.lan !== m.uci)
      if (!other) return
      const sheet = buildCoachSheet({
        ...m, evalBefore: cp(0), evalAfter: cp(0), winDrop: 10, accuracy: 50, classification: 'mistake',
        bestUci: other.lan, bestSan: other.san, bestLine: [other.san], bestPv: [other.lan],
        replyPv: moves.slice(i + 1, i + 6).map((r) => r.uci), explanation: '',
      } satisfies AnalyzedMove)
      assert.ok(sheet.keySquares.played.length <= 2)
      assert.ok(JSON.stringify(sheet.payload).length < 15_000)
    })
  }
})

test('made-up chess is caught', async () => {
  const sheet = buildCoachSheet(await queenDrop())
  assert.ok(isGrounded('Grabbing the pawn loses the queen on e5 to Nxe5. Bc4 develops and eyes the centre.', sheet))
  assert.ok(isGrounded('The f-pawn is weak and the long diagonal matters.', sheet))
  assert.ok(!isGrounded('This runs into Nd4 with a fork.', sheet)) // no such move in the lines
  assert.ok(!isGrounded('The bishop on e5 is lost.', sheet)) // it's a queen
  assert.ok(!isGrounded('White should castle with O-O.', sheet))
  assert.ok(!isGrounded('Black takes over h3.', sheet)) // an empty square nobody mentioned
  assert.ok(!isGrounded('', sheet))
})

test('answers are remembered, failures are not', async () => {
  const sheet = buildCoachSheet(await queenDrop())
  let calls = 0
  const respond = (status: number, body: object) => async () => {
    calls++
    return Response.json(body, { status })
  }
  const limited = await askCoach(sheet, respond(429, { error: 'rate-limit' }))
  assert.ok(limited.kind === 'unavailable' && /limit/.test(limited.note))
  const offline = await askCoach(sheet, async () => { throw new Error('offline') })
  assert.ok(offline.kind === 'unavailable' && /reached/.test(offline.note))
  const invented = await askCoach(sheet, respond(200, { problem: 'It allows Qxa7.', betterIdea: 'Bc4.', lesson: 'Look first.' }))
  assert.ok(invented.kind === 'unavailable' && /thrown out/.test(invented.note))

  calls = 0
  const good = respond(200, { problem: 'The **queen** is simply lost.', betterIdea: 'Bc4 develops a piece.', lesson: 'Count defenders.' })
  const [first, second] = await Promise.all([askCoach(sheet, good), askCoach(sheet, good)])
  const third = await askCoach(sheet, good)
  assert.equal(calls, 1)
  assert.deepEqual(first, {
    kind: 'coach', problem: 'The queen is simply lost.', betterIdea: 'Bc4 develops a piece.', lesson: 'Count defenders.',
  })
  assert.equal(first, second)
  assert.equal(first, third)
})

test('follow-up questions are sent, checked and answered', async () => {
  const sheet = buildCoachSheet(await queenDrop())
  let sent: Record<string, unknown> = {}
  const respond = (answer: string) => async (_url: unknown, init?: RequestInit) => {
    sent = JSON.parse(String(init!.body))
    return Response.json({ answer })
  }
  const good = await askQuestion(sheet, {}, 'Why not Nc3?', undefined, respond('Nc3 is not covered here. The centre squares d4 and e4 matter.'))
  assert.equal(good.kind, 'answer')
  assert.deepEqual([sent.question, sent.played], ['Why not Nc3?', 'Qxe5+'])
  const invented = await askQuestion(sheet, {}, 'Why?', undefined, respond('Because of Qxa7.'))
  assert.equal(invented.kind, 'unavailable')

  // The server takes the question path and turns away oversized questions.
  const ask = (question: string) =>
    new Request('http://localhost/api/coach', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ played: 'a3', better: 'e4', question }),
    })
  const env = { GEMINI_API_KEY: 'test-key' }
  const gemini = async () =>
    Response.json({ steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"answer":"Control."}' }] }] })
  assert.deepEqual(await (await handleCoach(ask('Why?'), env, gemini)).json(), { answer: 'Control.' })
  assert.equal((await handleCoach(ask('x'.repeat(201)), env, gemini)).status, 400)
  assert.equal((await handleCoach(ask('  '), env, gemini)).status, 400)
})

test('the middleman calls Gemini correctly and hides the key', async (t) => {
  t.mock.method(console, 'error', () => {})
  const ask = (body: string, type = 'application/json') =>
    new Request('http://localhost/api/coach', { method: 'POST', headers: { 'content-type': type }, body })
  const facts = JSON.stringify({ played: 'a3', better: 'e4' })
  const env = { GEMINI_API_KEY: 'test-key' }
  const never = async () => assert.fail('Gemini must not be called')

  assert.equal((await handleCoach(ask(facts), {}, never)).status, 503)
  assert.equal((await handleCoach(ask('not json'), env, never)).status, 400)
  assert.equal((await handleCoach(ask('null'), env, never)).status, 400)
  assert.equal((await handleCoach(ask(facts, 'text/plain'), env, never)).status, 415)
  assert.equal((await handleCoach(ask('x'.repeat(30_000)), env, never)).status, 413)

  const text = JSON.stringify({ problem: 'Slow.', better_idea: 'Take the centre.', lesson: 'Fight for the centre.' })
  const ok = await handleCoach(ask(facts), env, async (_url, init) => {
    const sent = JSON.parse(String(init!.body))
    assert.equal(sent.model, 'gemini-3.5-flash-lite')
    assert.equal(sent.store, false)
    assert.equal(new Headers(init!.headers).get('x-goog-api-key'), 'test-key')
    return Response.json({ steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text }] }] })
  })
  const answer = await ok.text()
  assert.deepEqual(JSON.parse(answer), { problem: 'Slow.', betterIdea: 'Take the centre.', lesson: 'Fight for the centre.' })
  assert.ok(!answer.includes('test-key'))

  const errorFor = async (status: number, body = '{}') =>
    (await (await handleCoach(ask(facts), env, async () => new Response(body, { status }))).json()).error
  assert.equal(await errorFor(429), 'rate-limit')
  assert.equal(await errorFor(404), 'bad-model')
  assert.equal(await errorFor(400, '{"error":{"message":"API key not valid"}}'), 'bad-key')
  assert.equal(await errorFor(403), 'not-ready')
  assert.equal(await errorFor(500), 'failed')
  assert.equal(await errorFor(200, '{"steps":[]}'), 'failed')

  // A refusal that clears up is retried, but a used-up limit is not.
  let tries = 0
  const flaky = await handleCoach(ask(facts), env, async () =>
    ++tries < 3
      ? new Response('{}', { status: 403 })
      : Response.json({ steps: [{ type: 'model_output', content: [{ type: 'text', text }] }] }),
  )
  assert.deepEqual([flaky.status, tries], [200, 3])
  tries = 0
  await handleCoach(ask(facts), env, async () => (tries++, new Response('{}', { status: 429 })))
  assert.equal(tries, 1)
})
