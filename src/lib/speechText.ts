// Turns the coach's written words into something a voice can read aloud.
// Chess shorthand such as "Nxd5+" would be spelled out letter by letter otherwise.

const PIECES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' }

// A capital file letter is read as a letter. A small "a" would be read as the word "a".
const square = (name: string) => `${name[0].toUpperCase()} ${name[1]}`
const ending = (mark: string | undefined) => (mark === '#' ? ', checkmate' : mark === '+' ? ', check' : '')

const CASTLES = /\b[O0]-[O0](-[O0])?(?![\w-])([+#])?/g
// Piece letter, where it came from (only when needed), capture, square, promotion, check.
const MOVE = /\b([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBN]))?(?![A-Za-z0-9])([+#])?/g

export function spokenText(text: string): string {
  return text
    .replace(CASTLES, (_, long, mark) => `castles ${long ? 'queen side' : 'king side'}${ending(mark)}`)
    .replace(MOVE, (_, piece, file, rank, takes, to, promotion, mark) => {
      const words = [
        piece && PIECES[piece],
        file && file.toUpperCase(),
        rank,
        takes && 'takes',
        square(to),
        promotion && `promotes to ${PIECES[promotion]}`,
      ]
      return words.filter(Boolean).join(' ') + ending(mark)
    })
    .replace(/\b([a-h])-(file|pawn)/g, (_, file, what) => `${file.toUpperCase()} ${what}`)
    .replace(/(?<=[A-H] [1-8])-(?=[A-H] [1-8])/g, ' to ')
}

/**
 * Cuts paragraphs into single sentences. The voice makes one at a time, so it can
 * start talking after the first instead of waiting for the whole explanation.
 */
export function speechChunks(paragraphs: string[]): string[] {
  return paragraphs.flatMap((paragraph) =>
    spokenText(paragraph)
      .split(/(?<=[.!?])\s+/)
      .filter((sentence) => sentence.trim()),
  )
}
