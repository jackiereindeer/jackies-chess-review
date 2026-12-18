// The colored dot that marks each move's quality.
import type { Classification } from '../lib/types.ts'

export const STYLE: Record<Classification, { label: string; icon: string; color: string }> = {
  brilliant: { label: 'Brilliant', icon: '!!', color: '#14b8a6' },
  great: { label: 'Great', icon: '!', color: '#3b82f6' },
  best: { label: 'Best', icon: '★', color: '#22c55e' },
  good: { label: 'Good', icon: '✓', color: '#64748b' },
  inaccuracy: { label: 'Inaccuracy', icon: '?!', color: '#eab308' },
  mistake: { label: 'Mistake', icon: '?', color: '#f97316' },
  blunder: { label: 'Blunder', icon: '??', color: '#ef4444' },
}

export function Badge({ type }: { type: Classification }) {
  const { label, icon, color } = STYLE[type]
  return (
    <span
      title={label}
      aria-label={label}
      className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
      style={{ backgroundColor: color }}
    >
      {icon}
    </span>
  )
}
