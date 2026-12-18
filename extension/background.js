// The behind-the-scenes part: receives the PGN from the button and opens your site.
// Only the extension itself is allowed to open and switch tabs, so content.js asks it to.
import { SITE, reviewUrl } from './lib.js'

// Reuses the site's tab if one is already open.
async function openReview(pgn) {
  const url = reviewUrl(pgn)
  // Tab patterns can't name a port number, so ask for every tab on that host and filter.
  const { protocol, hostname } = new URL(SITE)
  const tabs = await chrome.tabs.query({ url: `${protocol}//${hostname}/*` })
  const open = tabs.find((tab) => tab.url.startsWith(`${SITE}/`))
  if (open) {
    await chrome.tabs.update(open.id, { url, active: true })
    await chrome.windows.update(open.windowId, { focused: true })
  } else {
    await chrome.tabs.create({ url })
  }
}

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message.type !== 'review') return
  openReview(message.pgn).then(() => reply(true))
  return true // tells the browser the reply comes later
})
