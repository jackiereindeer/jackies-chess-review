// The panel shown while you're trying your own moves.
interface Props {
  moveText: string
  status: string
  hint: string
  onUndo: () => void
  resetLabel: string
  canReset: boolean
  onReset: () => void
  onBack: () => void
}

export function ExploreCard(props: Props) {
  const button = 'neon-button px-3 py-1 text-sm'

  return (
    <section className="panel space-y-3 p-4">
      {props.moveText && <p className="font-mono text-sm">{props.moveText}</p>}
      <p aria-live="polite">{props.status}</p>
      {props.hint && <p className="text-sm text-emerald-300">{props.hint}</p>}
      <div className="flex flex-wrap gap-2">
        <button className={button} onClick={props.onUndo}>Undo</button>
        <button className={`${button} disabled:opacity-40`} onClick={props.onReset} disabled={!props.canReset}>
          {props.resetLabel}
        </button>
        <button className={button} onClick={props.onBack}>Back to game</button>
      </div>
    </section>
  )
}
