import assert from 'node:assert/strict'
import { test } from 'node:test'
import { speechChunks, spokenText } from './speechText.ts'

test('chess shorthand is turned into words before it is spoken', () => {
  assert.equal(spokenText('Nxd5+ wins.'), 'knight takes D 5, check wins.')
  assert.equal(spokenText('exd5, then O-O-O or O-O.'), 'E takes D 5, then castles queen side or castles king side.')
  assert.equal(spokenText('Rae1 and b8=Q#'), 'rook A E 1 and B 8 promotes to queen, checkmate')
  assert.equal(spokenText('the a-file, the e-pawn and the a1-h8 diagonal'), 'the A file, the E pawn and the A 1 to H 8 diagonal')
  assert.equal(spokenText('Move a knight to a4.'), 'Move a knight to A 4.')
})

test('speech is cut into sentences', () => {
  assert.deepEqual(speechChunks(['First one. Second one!', 'Third.']), ['First one.', 'Second one!', 'Third.'])
})
