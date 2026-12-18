# Jackie's Chess Review

Paste a chess game (PGN) and get an engine review: a label for every move, accuracy for both
sides, a win-chance graph, best lines, and a coach that explains mistakes in plain words and
reads them aloud. You can drag pieces at any point to try your own moves.

## Run it

You need [Node.js](https://nodejs.org) 24.

```
npm install
npm run dev
```

Then open http://localhost:5173.

The coach needs a free Google Gemini key. Copy `.env.example` to `.env.local` and put your key
in it. Everything else works without one.

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the site while you work on it |
| `npm test` | Runs the automated checks |
| `npm run build` | Builds the version that goes online |
| `npm start` | Serves the built version at http://localhost:4173 |

## Browser extension

The `extension` folder adds a button to finished Chess.com games that opens them in the site.
In a Chromium browser, open the extensions page, turn on developer mode, choose "Load unpacked"
and pick the folder. The site's address is set in `extension/lib.js` and `extension/manifest.json`.

This project is not affiliated with Chess.com.

## Privacy

Games are analyzed in your browser and are not stored on a server. The coach sends facts about
the move (never player names) and any question you type to Google's Gemini API. On Google's free
tier, Google may use that text to improve its products.

## Credits and license

GPL-3.0-or-later; see [LICENSE](LICENSE). Built with [Stockfish.js](https://github.com/nmrugg/stockfish.js)
(GPL-3.0), [chess.js](https://github.com/jhlywa/chess.js),
[react-chessboard](https://github.com/Clariity/react-chessboard) and the
[Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) voice model (Apache-2.0). The first screen's games
come from the free PGN files at [pgnmentor.com](https://www.pgnmentor.com).
