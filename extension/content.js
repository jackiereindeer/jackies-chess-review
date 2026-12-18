// Runs on Chess.com pages. Adds one button to the left of Share. It stays grey until the game
// is over; clicking it opens the Share window, reads the PGN, closes it and opens your site.
// Chess.com can change their page at any time, so things are found by their names, not position.

const ID = 'jackies-review-button'
const LABEL = "Jackie's Review"

const visible = (element) => element.getClientRects().length > 0
const clickables = () =>
  [...document.querySelectorAll('button, a, [role="button"], [role="tab"]')].filter(
    (element) => element.id !== ID && visible(element),
  )
// Every name an element might go by: screen-reader label, tooltip, test tag and its text.
const names = (element) =>
  [element.getAttribute('aria-label'), element.title, element.dataset.cy, element.textContent]
    .filter(Boolean)
    .map((name) => name.trim())

const findShare = () =>
  clickables()
    .filter((element) => names(element).some((name) => /^share([ -_](button|game))?$/i.test(name)))
    .pop() // the last one on the page is the one in the bottom bar

// Things that only show up once a game is over: a rematch button and the like, or the result.
function gameIsOver() {
  const offers = /^(rematch|game review|new \d+ ?(min|sec))/i
  if (clickables().some((element) => names(element).some((name) => offers.test(name)))) return true
  return [...document.querySelectorAll('span, div')].some(
    (element) =>
      element.childElementCount === 0 &&
      /^(1-0|0-1|1\/2-1\/2|½-½)$/.test(element.textContent.trim()) &&
      visible(element),
  )
}

const findPgn = () =>
  [...document.querySelectorAll('textarea, input')]
    .map((box) => box.value.trim())
    .find((text) => text.startsWith('[Event '))

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const isClose = (element) => names(element).some((name) => /^(close|×)$/i.test(name))

async function readPgn(share) {
  const closeBefore = new Set(clickables().filter(isClose))
  share.click()
  let pgn
  let pickedTab = false
  // Look ten times a second, for up to five seconds.
  for (let tries = 0; tries < 50 && !pgn; tries++) {
    await sleep(100)
    pgn = findPgn()
    if (!pgn && !pickedTab) {
      const tab = clickables().find((element) => element.textContent.trim().toUpperCase() === 'PGN')
      if (tab) {
        tab.click()
        pickedTab = true
      }
    }
  }
  // Close only the window we opened.
  clickables().find((element) => isClose(element) && !closeBefore.has(element))?.click()
  return pgn
}

async function send(button, share) {
  const say = (text) => {
    button.textContent = text
    setTimeout(() => (button.textContent = LABEL), 4000)
  }
  button.dataset.busy = 'yes'
  button.textContent = 'Copying...'
  try {
    const pgn = await readPgn(share)
    if (!pgn) say("Couldn't find PGN")
    else if (!/\[Result "(1-0|0-1|1\/2-1\/2)"\]/.test(pgn)) say('Game not over')
    else {
      await chrome.runtime.sendMessage({ type: 'review', pgn })
      button.textContent = LABEL
    }
  } catch {
    say('Reload this page') // happens after the extension itself has been reloaded
  }
  delete button.dataset.busy
}

// Chess.com redraws its page without reloading, so keep checking that the button is in place.
function update() {
  const share = findShare()
  let button = document.getElementById(ID)
  if (!share) {
    if (button && !button.dataset.busy) button.remove()
    return
  }
  if (!button) {
    button = document.createElement('button')
    button.id = ID
    button.type = 'button'
    button.textContent = LABEL
    button.title = "Export to Jackie's Chess Review"
    button.addEventListener('click', () => void send(button, findShare()))
  }
  if (button.nextElementSibling !== share) share.before(button)
  if (button.dataset.busy) return
  const ready = gameIsOver()
  button.disabled = !ready
  button.style.cssText =
    'flex:0 0 auto;margin:0 6px;padding:6px 10px;border:0;border-radius:6px;font-weight:700;' +
    (ready ? 'background:#7c3aed;color:#fff;cursor:pointer' : 'background:#555;color:#bbb;cursor:default')
}

setInterval(update, 1000)
