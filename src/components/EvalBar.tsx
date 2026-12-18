// The vertical bar: how much of it is light shows White's winning chances.
import type { Score } from '../lib/types.ts'
import { formatScore, winPercent } from '../lib/winProb.ts'

export function EvalBar({ score, flipped }: { score: Score; flipped: boolean }) {
  const white = winPercent(score, 'w')
  return (
    <div className="flex w-10 shrink-0 flex-col items-center gap-1">
      <div
        className={`flex w-4 flex-1 overflow-hidden rounded-full border border-cyan-300/40 bg-indigo-950 shadow-[0_0_14px_rgb(34_227_255/0.45)] ${flipped ? 'flex-col' : 'flex-col-reverse'}`}
      >
        <div className="bg-linear-to-t from-fuchsia-500 via-violet-300 to-cyan-200 transition-all duration-300" style={{ height: `${white}%` }} />
      </div>
      <span className="text-xs font-semibold text-cyan-200 tabular-nums">{formatScore(score)}</span>
    </div>
  )
}
