// The "Break It Down" part of the move card: the coach's words, plus two lines
// you can step through on the board.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { askCoach, coachKey, type CoachAnswer } from '../lib/coach.ts'
import type { CoachSheet } from '../lib/coachFacts.ts'
import { speechChunks } from '../lib/speechText.ts'
import { setMuted, speak, stopSpeaking, voiceState, watchVoice } from '../lib/voice.ts'
import { CoachQuestions } from './CoachQuestions.tsx'

/** Which line is on the board, and how many of its moves have been played. */
export interface Demo {
  line: 'played' | 'better'
  step: number
}

const VOICE_WAIT = 3000 // the words never wait longer than this for the voice

/** The explanation as it is read aloud, one heading after another. */
function script(sheet: CoachSheet, answer: CoachAnswer): string[] {
  const words = answer.kind === 'coach' ? answer : sheet.payload.draft
  const lesson = answer.kind === 'coach' ? [answer.lesson] : []
  return speechChunks([words.problem, words.betterIdea, ...lesson])
}

interface Props {
  sheet: CoachSheet
  demo: Demo | null // null = the board shows the real game
  onDemo: (demo: Demo) => void
  onClose: () => void
}

export function CoachPanel({ sheet, demo, onDemo, onClose }: Props) {
  const [answer, setAnswer] = useState<CoachAnswer | null>(null) // null = still waiting
  const [attempt, setAttempt] = useState(0)
  const [shown, setShown] = useState(false) // words are held until the voice starts
  const voice = useSyncExternalStore(watchVoice, voiceState)
  const key = coachKey(sheet)

  useEffect(() => {
    let current = true // turns false if you leave before the answer arrives
    let timer: ReturnType<typeof setTimeout> | undefined
    setAnswer(null)
    setShown(false)
    void askCoach(sheet).then((result) => {
      if (!current) return
      setAnswer(result)
      const reveal = () => current && setShown(true)
      const { muted, status } = voiceState()
      // Only a voice that's ready is worth waiting for.
      if (!muted && status === 'ready') timer = setTimeout(reveal, VOICE_WAIT)
      else reveal()
      speak(script(sheet, result), reveal)
    })
    return () => {
      current = false
      clearTimeout(timer)
      stopSpeaking()
    }
  }, [key, attempt])

  const tab = (line: Demo['line'], label: string) => (
    <button
      onClick={() => onDemo({ line, step: 0 })}
      disabled={sheet.lines[line].length === 0}
      aria-pressed={demo?.line === line}
      className={`neon-button px-3 py-1 text-sm disabled:opacity-40 ${demo?.line === line ? 'bg-violet-500/40!' : ''}`}
    >
      {label}
    </button>
  )

  // Without the coach you still get our own draft, under the same headings.
  const words = !shown ? null : answer?.kind === 'coach' ? answer : answer && sheet.payload.draft

  return (
    <div className="mt-3 space-y-3 border-t border-violet-400/25 pt-3">
      <div aria-live="polite" className="space-y-2">
        {!shown && <p className="text-sm text-violet-200/70">Looking at the position...</p>}
        {words && (
          <>
            <h3 className="text-sm font-semibold text-pink-300">What went wrong</h3>
            <p>{words.problem}</p>
            <h3 className="text-sm font-semibold text-emerald-300">The better idea</h3>
            <p>{words.betterIdea}</p>
            {answer?.kind === 'coach' && (
              <>
                <h3 className="text-sm font-semibold text-cyan-300">Remember</h3>
                <p>{answer.lesson}</p>
              </>
            )}
          </>
        )}
        {shown && answer?.kind === 'unavailable' && (
          <p className="text-sm text-violet-200/70">
            {answer.note}{' '}
            <button className="cursor-pointer underline" onClick={() => setAttempt(attempt + 1)}>
              Try again
            </button>
          </p>
        )}
      </div>

      {shown && answer && (
        <div className="flex flex-wrap items-center gap-2">
          {voice.status !== 'failed' && (
            <>
              <button
                className="neon-button px-3 py-1 text-sm"
                onClick={() => setMuted(!voice.muted)}
                aria-pressed={!voice.muted}
              >
                Voice: {voice.muted ? 'off' : 'on'}
              </button>
              {!voice.muted && (
                <button className="neon-button px-3 py-1 text-sm" onClick={() => speak(script(sheet, answer))}>
                  Replay
                </button>
              )}
            </>
          )}
          <span className="text-xs text-violet-200/60">
            {voice.status === 'failed' && "The voice couldn't load on this device."}
            {voice.status === 'loading' && !voice.muted && `Loading voice: ${voice.percent}%`}
          </span>
        </div>
      )}

      {shown && answer?.kind === 'coach' && (
        <CoachQuestions
          key={key}
          sheet={sheet}
          shown={{ problem: answer.problem, betterIdea: answer.betterIdea, lesson: answer.lesson }}
        />
      )}

      <div className="flex flex-wrap gap-2">
        {tab('played', `After ${sheet.payload.played}`)}
        {tab('better', `With ${sheet.payload.better}`)}
      </div>
      {demo && (
        <p className="flex flex-wrap gap-1 font-mono text-sm">
          {sheet.lines[demo.line].map((step, i) => (
            <button
              key={i}
              onClick={() => onDemo({ ...demo, step: i + 1 })}
              aria-current={demo.step === i + 1 ? 'step' : undefined}
              className={`cursor-pointer rounded px-1.5 py-0.5 hover:bg-violet-500/20 ${
                demo.step === i + 1 ? 'bg-fuchsia-500/30' : i < demo.step ? '' : 'text-violet-200/60'
              }`}
            >
              {step.san}
            </button>
          ))}
        </p>
      )}
      <button className="neon-button px-3 py-1 text-sm" onClick={onClose}>
        Close
      </button>
    </div>
  )
}
