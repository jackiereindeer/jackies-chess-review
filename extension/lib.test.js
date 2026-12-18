import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readIncomingGame } from '../src/lib/incomingGame.ts'
import { reviewUrl } from './lib.js'

test('a game survives the trip through the address', () => {
  const pgn = '[White "A & B"]\n\n1. e4 {[%clk 0:03:00]} e5 2. Qh5+ # 1-0'
  assert.equal(readIncomingGame(new URL(reviewUrl(pgn)).hash), pgn)
  assert.equal(readIncomingGame(''), null)
})
