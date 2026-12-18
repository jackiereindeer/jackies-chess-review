// Runs Stockfish inside a Web Worker: a second "thread" in the browser, so the
// page stays responsive while the engine thinks.
import { Chess } from 'chess.js'
import { engineUrl } from './engineFile.ts'
import { uciToMove } from './material.ts'
import type { EngineLine, PositionEval } from './types.ts'
import { parseInfoLine } from './uci.ts'

export const SEARCH_DEPTH = 14 // higher = stronger but slower

export class Engine {
  private worker: Worker | null = null // started by init, once its file is here
  private stopped = false
  private listener: (line: string) => void = () => {}
  private fail: (error: Error) => void = () => {}

  /** Sends a command and waits until a reply line matches `isDone`. */
  private send(commands: string[], isDone: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      this.fail = reject
      this.listener = (line) => {
        if (isDone(line)) resolve()
      }
      commands.forEach((command) => this.worker?.postMessage(command))
    })
  }

  async init() {
    const url = await engineUrl()
    if (this.stopped) throw new Error('The engine was stopped.')
    this.worker = new Worker(url)
    this.worker.onmessage = (event) => this.listener(String(event.data))
    this.worker.onerror = () => this.fail(new Error('The chess engine stopped working. Start a new game to try again.'))
    await this.send(['uci'], (line) => line === 'uciok')
    await this.send(
      ['setoption name MultiPV value 2', 'setoption name Hash value 64', 'ucinewgame', 'isready'],
      (line) => line === 'readyok',
    )
  }

  async evaluate(startFen: string, moves: string[]): Promise<PositionEval> {
    const chess = new Chess(startFen)
    moves.forEach((uci) => chess.move(uciToMove(uci)))
    const lines: EngineLine[] = []
    const history = moves.length ? ` moves ${moves.join(' ')}` : ''

    await this.send([`position fen ${startFen}${history}`, `go depth ${SEARCH_DEPTH}`], (text) => {
      const info = parseInfoLine(text, chess.turn())
      if (info) lines[info.index] = { score: info.score, pv: info.pv }
      return text.startsWith('bestmove')
    })

    if (!lines[0]) throw new Error('The engine returned no evaluation for a position.')
    return { lines }
  }

  quit() {
    this.stopped = true
    this.worker?.terminate()
    this.worker = null
  }
}
