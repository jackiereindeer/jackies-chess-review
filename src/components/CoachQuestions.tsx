// The "Ask the coach" box under an explanation: a few follow-up questions per move.
import { useState, type FormEvent } from 'react'
import { askQuestion, MAX_QUESTION, MAX_QUESTIONS, type Exchange } from '../lib/coach.ts'
import type { CoachSheet } from '../lib/coachFacts.ts'

// Kept until the page is reloaded, so closing the panel doesn't lose your
// questions or hand out a fresh allowance.
const history = new Map<string, Exchange[]>()

interface Props {
  sheet: CoachSheet
  shown: object // the explanation on screen
}

export function CoachQuestions({ sheet, shown }: Props) {
  const key = JSON.stringify(sheet.payload)
  const [asked, setAsked] = useState<Exchange[]>(() => history.get(key) ?? [])
  const [text, setText] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [note, setNote] = useState('')
  const left = MAX_QUESTIONS - asked.length

  async function submit(event: FormEvent) {
    event.preventDefault() // stops the browser reloading the page
    const question = text.trim()
    if (!question || waiting || left <= 0) return
    setWaiting(true)
    setNote('')
    const reply = await askQuestion(sheet, shown, question, asked.at(-1))
    setWaiting(false)
    if (reply.kind === 'unavailable') {
      setNote(reply.note) // your question stays in the box so you can send it again
      return
    }
    const next = [...(history.get(key) ?? []), { question, answer: reply.text }]
    history.set(key, next)
    setAsked(next)
    setText('')
  }

  return (
    <div className="space-y-2 border-t border-violet-400/25 pt-3">
      <div aria-live="polite" className="space-y-2">
        {asked.map((exchange, i) => (
          <div key={i}>
            <p className="text-sm font-semibold text-amber-200">{exchange.question}</p>
            <p>{exchange.answer}</p>
          </div>
        ))}
        {waiting && <p className="text-sm text-violet-200/70">Thinking...</p>}
        {note && <p className="text-sm text-violet-200/70">{note}</p>}
      </div>
      <form onSubmit={submit} className="flex gap-2">
        <input
          className="min-w-0 flex-1 rounded-lg border border-violet-400/40 bg-indigo-950 px-2 py-1 text-sm disabled:opacity-40"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={MAX_QUESTION}
          disabled={left <= 0}
          placeholder={left > 0 ? 'Ask the coach a question' : 'No questions left for this move'}
          aria-label="Ask the coach a question"
        />
        <button className="neon-button px-3 py-1 text-sm disabled:opacity-40" disabled={waiting || !text.trim()}>
          Ask
        </button>
      </form>
    </div>
  )
}
