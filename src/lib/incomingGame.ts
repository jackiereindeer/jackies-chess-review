// The browser extension hands a game over in the address: http://.../#pgn=<the game>.
// Everything after "#" stays in the browser and is never sent to the server.

/** The PGN in an address's "#" part, or null if there isn't one. */
export function readIncomingGame(hash: string): string | null {
  return new URLSearchParams(hash.slice(1)).get('pgn') || null
}
