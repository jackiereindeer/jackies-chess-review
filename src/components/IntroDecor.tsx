// Flat color for the intro screen: color stripes, a label banner and drifting shapes.
import type { Classification } from '../lib/types.ts'
import { Badge, STYLE } from './Badge.tsx'

/** Where each shape sits, its color and outline, and how late it starts drifting. */
const SHAPES = [
  'left-[4%] top-[9%] size-10 bg-amber-400 rotate-12',
  'left-[46%] top-[6%] size-6 rounded-full bg-pink-500 [animation-delay:-2s]',
  'right-[6%] top-[12%] size-12 rounded-full border-8 border-teal-400 [animation-delay:-4s]',
  'left-[7%] bottom-[11%] size-12 rounded-full border-8 border-blue-500 [animation-delay:-3s]',
  'left-[52%] bottom-[8%] size-8 bg-teal-400 rotate-45 [animation-delay:-5s]',
  'right-[5%] bottom-[14%] size-9 bg-pink-500 rotate-45 [animation-delay:-1s]',
]

export function Shapes() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 hidden md:block">
      {SHAPES.map((shape) => (
        <span key={shape} className={'drift absolute ' + shape} />
      ))}
    </div>
  )
}

export function Stripe() {
  return (
    <div aria-hidden className="flex h-3 w-full shrink-0">
      {['bg-blue-600', 'bg-teal-400', 'bg-amber-400', 'bg-pink-500'].map((color) => (
        <span key={color} className={'flex-1 ' + color} />
      ))}
    </div>
  )
}

/** The seven move labels as colored tags: a taste of what the review hands out. */
export function LabelBanner() {
  return (
    <ul aria-label="Move labels you can get" className="flex flex-wrap gap-2">
      {(Object.keys(STYLE) as Classification[]).map((type) => (
        <li
          key={type}
          className="flex items-center gap-1.5 rounded-full border-2 py-1 pr-3 pl-1 text-sm font-semibold"
          style={{ borderColor: STYLE[type].color }}
        >
          <Badge type={type} />
          {STYLE[type].label}
        </li>
      ))}
    </ul>
  )
}
