// Small pieces of logic with no browser calls in them, so they can be tested with Node.

// Where your review site runs. If it ever moves, change this and host_permissions in manifest.json.
export const SITE = 'https://jackies-chess-review.onrender.com'

// The game travels after the "#". Browsers never send that part to a server.
export const reviewUrl = (pgn, site = SITE) => `${site}/#pgn=${encodeURIComponent(pgn)}`
