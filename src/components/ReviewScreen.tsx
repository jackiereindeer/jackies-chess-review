// The two-column review layout. It remembers which move you're looking at.
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'
import { buildCoachSheet, isCoachable } from '../lib/coachFacts.ts'
import { gameOverText, replay, tryMove, type TriedMove } from '../lib/explore.ts'
import { lineToSan } from '../lib/material.ts'
import type { Analysis, Color } from '../lib/types.ts'
import { formatScore } from '../lib/winProb.ts'
import { CoachPanel, type Demo } from './CoachPanel.tsx'
import { EvalBar } from './EvalBar.tsx'
import { EvalGraph } from './EvalGraph.tsx'
import { ExploreCard } from './ExploreCard.tsx'
import { MaterialBar } from './MaterialBar.tsx'
import { MoveCard } from './MoveCard.tsx'
import { MoveList } from './MoveList.tsx'
import { NightSky } from './NightSky.tsx'
import { PromotionPicker } from './PromotionPicker.tsx'
import { STYLE } from './Badge.tsx'
import { useLiveEval } from './useLiveEval.ts'

/** Your own moves, branching off the game after `base` half-moves. */
interface Line {
  base: number
  moves: TriedMove[]
}

interface Props {
  analysis: Analysis // grows while the background review runs
  error: string
  onNewGame: () => void
}

export function ReviewScreen({ analysis, error, onNewGame }: Props) {
  const { game, moves, evals, accuracy } = analysis
  const total = game.moves.length
  const reviewing = moves.length < total && !error
  const [ply, setPly] = useState(0) // "ply" = one half-move; 0 = starting position
  const [flipped, setFlipped] = useState(false)
  const [showBest, setShowBest] = useState(false)

  const [line, setLine] = useState<Line | null>(null) // null = following the real game
  // A pawn drop waiting for you to pick the new piece.
  const [promoting, setPromoting] = useState<{ from: string; to: string; fen: string } | null>(null)
  const [coachOpen, setCoachOpen] = useState(false)
  const [demo, setDemo] = useState<Demo | null>(null) // the coach's line on the board, if any

  const played = ply > 0 ? game.moves[ply - 1] : undefined
  const move = ply > 0 ? moves[ply - 1] : undefined // undefined until it's been reviewed
  const coachable = Boolean(move && isCoachable(move))
  // useMemo keeps the fact sheet instead of rebuilding it on every screen update.
  const sheet = useMemo(
    () => (coachOpen && move && isCoachable(move) ? buildCoachSheet(move) : null),
    [coachOpen, move],
  )
  const demoLine = demo && sheet ? sheet.lines[demo.line] : []
  const step = demo ? Math.min(demo.step, demoLine.length) : 0

  const history = line
    ? [...game.moves.slice(0, line.base).map((m) => m.uci), ...line.moves.map((m) => m.uci)]
    : null
  const board = history ? replay(game.startFen, history) : null
  const over = board ? gameOverText(board) : ''
  const live = useLiveEval(game.startFen, history)

  function undo() {
    if (!line) return
    const moves = line.moves.slice(0, -1)
    setLine(moves.length ? { ...line, moves } : null)
  }

  function goTo(next: number) {
    setLine(null)
    setPly(Math.min(total, Math.max(0, next)))
    setShowBest(false)
    closeCoach()
  }

  function openCoach() {
    setShowBest(false)
    setCoachOpen(true)
    // Start on the punishment, unless the game ended on the spot (stalemate).
    setDemo(move?.replyPv.length ? { line: 'played', step: 0 } : null)
  }

  function closeCoach() {
    setCoachOpen(false)
    setDemo(null)
  }

  // Back and forward walk through your own line, the coach's line or the game,
  // whichever is on the board.
  function back() {
    if (line) undo()
    else if (demo && sheet) setDemo(step > 0 ? { ...demo, step: step - 1 } : null)
    else goTo(ply - 1)
  }

  function forward() {
    if (demo && sheet && !line) setDemo({ ...demo, step: Math.min(demoLine.length, step + 1) })
    else goTo(ply + 1)
  }

  // Keyboard shortcuts. Re-registered whenever the position changes so it sees the latest value.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const actions: Record<string, () => void> = {
        ArrowLeft: back,
        ArrowRight: forward,
        ArrowUp: () => goTo(0),
        ArrowDown: () => goTo(total),
        Home: () => goTo(0),
        End: () => goTo(total),
        Escape: () => (promoting ? setPromoting(null) : closeCoach()),
        f: () => setFlipped((value) => !value),
      }
      // Typing a question to the coach must not move the board.
      if (event.target instanceof HTMLInputElement) return
      const action = actions[event.key]
      if (!action || event.ctrlKey || event.metaKey || event.altKey) return
      event.preventDefault()
      action()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ply, total, line, demo, sheet, promoting])

  // While showing the best line, rewind the board to before the move was played.
  const previewing = showBest && move?.bestUci
  const gamePosition = previewing ? move.fenBefore : (played?.fenAfter ?? game.startFen)
  // The "better" line starts before the move was played, the other one after it.
  const inDemo = Boolean(demo && sheet && move)
  const demoStart = demo?.line === 'better' ? move?.fenBefore : move?.fenAfter
  const demoPosition = inDemo ? (step > 0 ? demoLine[step - 1].fen : demoStart) : undefined
  const position = board ? board.fen() : (demoPosition ?? gamePosition)
  const shownPly = previewing || (inDemo && demo?.line === 'better') ? ply - 1 : ply

  // Moving to another position drops an unanswered promotion menu.
  useEffect(() => {
    setPromoting(null)
  }, [position])

  /** Called when you drop a piece. Returning false snaps it back. */
  function drop(from: string, to: string | null) {
    const tried = to ? tryMove(position, from, to) : null
    if (!tried) return false
    // A fifth letter in the move means a pawn is promoting: ask which piece first.
    if (tried.uci.length === 5) {
      setPromoting({ from, to: to!, fen: position })
      return false
    }
    play(tried)
    return true
  }

  function promote(piece: string) {
    const tried = promoting && tryMove(position, promoting.from, promoting.to, piece)
    setPromoting(null)
    if (tried) play(tried)
  }

  /** Adds your move to your own line, starting one if needed. */
  function play(tried: TriedMove) {
    setLine((now) =>
      now
        ? { ...now, moves: [...now.moves, tried] }
        : { base: shownPly, moves: [...demoLine.slice(0, step), tried] },
    )
    setDemo(null)
    setShowBest(false)
  }

  // While the engine thinks, keep showing the previous score.
  const liveScore = live.position?.lines[0].score
  const score = liveScore ?? evals[line ? line.base : shownPly] ?? evals.at(-1) ?? { kind: 'cp', cp: 0 }

  const best = live.position?.lines[0].pv ?? []
  const showHint = Boolean(line && !over && best.length)
  const hint = showHint
    ? `Engine suggests (${formatScore(liveScore!)}): ${lineToSan(position, best).join(' ')}`
    : ''

  // Number your moves the way the game does: "12. Nf3 Nc6" or "12... Nc6".
  let moveText = ''
  if (line) {
    const chess = replay(game.startFen, history!.slice(0, line.base))
    line.moves.forEach((tried, i) => {
      const number = chess.fen().split(' ')[5]
      if (chess.turn() === 'w') moveText += `${number}. `
      else if (i === 0) moveText += `${number}... `
      moveText += `${tried.san} `
      chess.move(tried.san)
    })
  }

  let status = over
  if (!status && live.error) status = live.error
  if (!status && board) {
    const side = board.turn() === 'w' ? 'White' : 'Black'
    status = live.position ? `${side} to move.` : 'Evaluating...'
  }

  const last = line?.moves.at(-1)?.uci

  // The game move your line started from, e.g. "4. dxe5" or "4... Bxf3".
  let resetLabel = 'Reset to start'
  if (line && line.base > 0) {
    const from = game.moves[line.base - 1]
    const dots = from.color === 'w' ? '.' : '...'
    resetLabel = `Reset to ${from.fenBefore.split(' ')[5]}${dots} ${from.san}`
  }
  const arrow = (uci: string, color: string) => ({
    startSquare: uci.slice(0, 2),
    endSquare: uci.slice(2, 4),
    color,
  })
  const highlight = { backgroundColor: 'rgba(255, 45, 149, 0.5)' }

  const keyHighlight = { boxShadow: 'inset 0 0 0 4px rgba(251, 191, 36, 0.9)' }

  // Coloured squares: the last move in pink, and the coach's key squares outlined in gold.
  const squareStyles: Record<string, CSSProperties> = {}
  const demoLast = step > 0 ? demoLine[step - 1].uci : demo?.line === 'played' ? move?.uci : undefined
  const lastShown = line ? last : inDemo ? demoLast : previewing ? undefined : played?.uci
  if (lastShown) {
    squareStyles[lastShown.slice(0, 2)] = highlight
    squareStyles[lastShown.slice(2, 4)] = highlight
  }
  // Key squares belong to one moment: right after the move in question.
  if (!line && sheet && demo && step === (demo.line === 'better' ? 1 : 0)) {
    for (const square of sheet.keySquares[demo.line]) {
      squareStyles[square] = { ...squareStyles[square], ...keyHighlight }
    }
  }

  let arrows: ReturnType<typeof arrow>[] = []
  if (showHint) arrows = [arrow(best[0], '#10b981')]
  else if (inDemo && !line) {
    const next = demoLine[step]
    if (next) arrows = [arrow(next.uci, demo?.line === 'better' ? '#10b981' : '#ef4444')]
  } else if (previewing && !line) {
    arrows = [arrow(move.bestUci!, '#10b981')]
    if (move.uci !== move.bestUci) arrows.push(arrow(move.uci, '#ef4444'))
  }

  const player = (color: 'w' | 'b') => (
    <div>
      <div className="flex justify-between gap-3 text-sm">
        <span className="font-semibold tracking-wide">{color === 'w' ? game.white : game.black}</span>
        <span className="text-violet-200/70">
          Accuracy{reviewing ? ' so far' : ''} <strong className="text-cyan-300">{moves.length ? `${accuracy[color].toFixed(1)}%` : '...'}</strong>
        </span>
      </div>
      <MaterialBar startFen={game.startFen} fen={position} color={color} />
    </div>
  )

  const button = 'neon-button px-4 py-2'

  // The room's light colour follows the label of the move on screen.
  let mood = '#8b5cff'
  if (line) mood = '#fbbf24'
  else if (move && move.classification !== 'good') mood = STYLE[move.classification].color
  const bigMoment = !line && (move?.classification === 'brilliant' || move?.classification === 'blunder')

  return (
    <>
    <NightSky />
    <main style={{ '--mood': mood } as CSSProperties} className="mx-auto grid max-w-6xl gap-6 p-4 lg:grid-cols-[minmax(0,1fr)_400px]">
      {/* Left column: board and controls. The width cap keeps it on screen. */}
      <div className="mx-auto w-full max-w-[min(100%,calc(100vh-11.5rem))] space-y-2">
        <div className="pl-12">{player(flipped ? 'w' : 'b')}</div>
        <div className="flex gap-2">
          <EvalBar score={score} flipped={flipped} />
          <div
            className="stage relative min-w-0 flex-1"
          >
            {bigMoment && <span key={ply} aria-hidden className="burst" />}
            <Chessboard
              options={{
                position,
                boardOrientation: flipped ? 'black' : 'white',
                allowDragging: !over,
                onPieceDrop: ({ sourceSquare, targetSquare }) => drop(sourceSquare, targetSquare),
                animationDurationInMs: 150,
                // Dimmed for the real game; full brightness in your own line.
                darkSquareStyle: { backgroundColor: line ? '#6d4fc4' : '#47337f' },
                lightSquareStyle: { backgroundColor: line ? '#e6deff' : '#a596da' },
                squareStyles,
                arrows,
              }}
            />
            {promoting && promoting.fen === position && (
              <PromotionPicker
                square={promoting.to}
                color={position.split(' ')[1] as Color}
                flipped={flipped}
                onPick={promote}
                onCancel={() => setPromoting(null)}
              />
            )}
          </div>
        </div>
        <div className="pl-12">{player(flipped ? 'b' : 'w')}</div>
        <nav className="flex flex-wrap justify-center gap-2 pl-12">
          <button className={button} onClick={() => goTo(0)} aria-label="First move"><Arrow back toEnd /></button>
          <button className={button} onClick={back} aria-label="Previous move"><Arrow back /></button>
          <button className={button} onClick={forward} aria-label="Next move"><Arrow /></button>
          <button className={button} onClick={() => goTo(total)} aria-label="Last move"><Arrow toEnd /></button>
          <button className={button} onClick={() => setFlipped(!flipped)}>Flip</button>
          <button className={button} onClick={onNewGame}>New game</button>
        </nav>
      </div>

      {/* Right column: graph, move list, explanation. */}
      <div className="flex min-w-0 flex-col gap-4">
        <h1 className="neon-sign text-center text-xl">Jackie's Chess Review</h1>
        <EvalGraph analysis={analysis} ply={ply} onSelect={goTo} />
        <MoveList moves={game.moves} reviewed={moves} stopped={Boolean(error)} ply={ply} onSelect={goTo} />
        {error && (
          <p role="alert" className="text-sm text-red-400">
            The review stopped early: {error}
          </p>
        )}
        {line ? (
          <ExploreCard
            moveText={moveText}
            status={status}
            hint={hint}
            onUndo={undo}
            resetLabel={resetLabel}
            canReset={line.moves.length > 0}
            onReset={() => setLine({ ...line, moves: [] })}
            onBack={() => setLine(null)}
          />
        ) : played && !move ? (
          <section className="panel p-4 text-violet-200/70">
            {played.san}: {error ? 'not reviewed.' : 'still being reviewed.'}
          </section>
        ) : move && (
          <MoveCard
            move={move}
            showBest={showBest}
            onToggleBest={() => setShowBest(!showBest)}
            onCoach={coachable ? openCoach : undefined}
            coach={sheet && <CoachPanel sheet={sheet} demo={demo} onDemo={setDemo} onClose={closeCoach} />}
          />
        )}
      </div>
    </main>
    </>
  )
}

/** Drawn by hand because Windows turns the arrow characters into emojis. */
function Arrow({ back = false, toEnd = false }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className={`size-4 ${back ? '-scale-x-100' : ''}`}>
      <path d={toEnd ? 'M4 4l12 8-12 8zM17 4h3v16h-3z' : 'M6 4l13 8-13 8z'} />
    </svg>
  )
}
