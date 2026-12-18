// Asks the coach about a move, checks the answer, and remembers it.
import { Chess, type Square } from 'chess.js'
import type { CoachSheet } from './coachFacts.ts'
import { PIECE_NAME } from './material.ts'

export type CoachAnswer =
  | { kind: 'coach'; problem: string; betterIdea: string; lesson: string }
  | { kind: 'unavailable'; note: string } // the panel shows our own draft instead

const NOTES: Record<string, string> = {
  'no-key': 'The coach has no API key yet.',
  'bad-key': 'Google refused the API key. Check GEMINI_API_KEY.',
  'not-ready': "Google isn't accepting this key everywhere yet. New keys can take a few minutes.",
  'bad-model': "Google doesn't know that model. Check GEMINI_MODEL.",
  'rate-limit': "The coach's request limit is used up for now. Try again in a minute, or tomorrow.",
  unchecked: "The coach's answer didn't match the position, so it was thrown out.",
  failed: "The coach couldn't be reached.",
}
const unavailable = (reason: string): CoachAnswer => ({
  kind: 'unavailable',
  note: NOTES[reason] ?? NOTES.failed,
})

export const MAX_QUESTION = 200 // the server refuses anything longer
export const MAX_QUESTIONS = 3 // follow-ups per move, to protect the free quota

export interface Exchange {
  question: string
  answer: string
}

export type Reply = { kind: 'answer'; text: string } | { kind: 'unavailable'; note: string }

/**
 * Asks a follow-up about a move. `shown` is the explanation on screen, and
 * `earlier` the previous question and answer, so "why?" makes sense.
 */
export async function askQuestion(
  sheet: CoachSheet,
  shown: object,
  question: string,
  earlier?: Exchange,
  send: typeof fetch = fetch,
): Promise<Reply> {
  const fail = (reason: string): Reply => ({ kind: 'unavailable', note: NOTES[reason] ?? NOTES.failed })
  try {
    const response = await post(send, JSON.stringify({ ...sheet.payload, shown, earlier, question }))
    const data = await response.json()
    if (!response.ok) return fail(String(data.error))
    const text = clean(data.answer)
    // You may name moves and squares yourself, and talk of the centre is always fair.
    if (!isGrounded(text, sheet, `${question} d4 e4 d5 e5`)) return fail('unchecked')
    return { kind: 'answer', text }
  } catch {
    return fail('failed')
  }
}

const post = (send: typeof fetch, body: string) =>
  send('/api/coach', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    signal: AbortSignal.timeout(25_000),
  })

// Answers kept until the page is reloaded. The fact sheet itself is the key, so
// the same move always finds its answer, and a move whose review changed asks again.
const cache = new Map<string, Promise<CoachAnswer>>()

export const coachKey = (sheet: CoachSheet) => JSON.stringify(sheet.payload)

export function askCoach(sheet: CoachSheet, send: typeof fetch = fetch): Promise<CoachAnswer> {
  const key = coachKey(sheet)
  const known = cache.get(key)
  if (known) return known
  const answer = request(sheet, key, send)
  cache.set(key, answer) // saved while still loading, so a double click asks only once
  void answer.then((result) => {
    if (result.kind === 'unavailable') cache.delete(key) // failures may be tried again
  })
  return answer
}

async function request(sheet: CoachSheet, body: string, send: typeof fetch): Promise<CoachAnswer> {
  try {
    const response = await post(send, body)
    const data = await response.json()
    if (!response.ok) return unavailable(String(data.error))
    const problem = clean(data.problem)
    const betterIdea = clean(data.betterIdea)
    const lesson = clean(data.lesson)
    if (!isGrounded(`${problem} ${betterIdea} ${lesson}`, sheet)) return unavailable('unchecked')
    return { kind: 'coach', problem, betterIdea, lesson }
  } catch {
    return unavailable('failed')
  }
}

/** Removes markdown stars and emojis in case the model ignores its instructions. */
function clean(text: string): string {
  return text.replace(/[*`]|\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').trim()
}

const MOVE = /\b[KQRBN][a-h]?[1-8]?x?[a-h][1-8]\b|\b[a-h]x[a-h][1-8]\b|\b[O0]-[O0](?:-[O0])?/g
const SQUARE = /(?<![A-Za-z0-9])[a-h][1-8](?![A-Za-z0-9])/g
const PIECE = 'pawn|knight|bishop|rook|queen|king'
const PIECE_ON_SQUARE = new RegExp(`\\b(${PIECE}) (?:on|at) ([a-h][1-8])\\b`, 'gi')

const moveNames = (text: string) =>
  (text.match(MOVE) ?? []).map((san) => san.replace('x', '').replaceAll('0', 'O'))

/**
 * Catches made-up chess: every move named must be in what we sent, every square
 * must be in there or hold a piece, and "the knight on f3" must really be there.
 * It can't judge whether an idea is wise, only whether the details exist.
 * `allowed` is extra text whose moves and squares may also be mentioned.
 */
export function isGrounded(text: string, sheet: CoachSheet, allowed = ''): boolean {
  if (!text.trim() || text.length > 1200) return false
  const facts = `${JSON.stringify(sheet.payload)} ${allowed}`
  const boards = sheet.positions.map((fen) => new Chess(fen))

  const knownMoves = new Set(moveNames(facts))
  if (!moveNames(text).every((san) => knownMoves.has(san))) return false

  const squares = text.match(SQUARE) ?? []
  if (!squares.every((sq) => facts.includes(sq) || boards.some((b) => b.get(sq as Square)))) return false

  return [...text.matchAll(PIECE_ON_SQUARE)].every(([, piece, square]) =>
    boards.some((b) => {
      const found = b.get(square.toLowerCase() as Square)
      return found && PIECE_NAME[found.type] === piece.toLowerCase()
    }),
  )
}
