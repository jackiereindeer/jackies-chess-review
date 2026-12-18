// The backdrop of the review page: stars, two club spotlights and a shooting star.
// Everything is drawn by code (dots and gradients), with no picture files.

import { memo, useState } from 'react'
import { rollPlanets } from '../lib/planets.ts'

/** A repeatable "random" number from 0 to 1, so the stars stay put between redraws. */
const scatter = (n: number) => {
  const value = Math.sin(n * 127.1) * 43758.5453
  return value - Math.floor(value)
}

// Real stars are mostly white, some bluish, a few warm.
const COLORS = ['#ffffff', '#ffffff', '#ffffff', '#cfdcff', '#aac4ff', '#ffefd2', '#ffd9a8']

/** One star. Like a real sky: lots of faint ones, very few bright ones. */
function makeStar(seed: number, left: number, top: number) {
  const rank = scatter(seed + 7)
  const size = rank > 0.985 ? 3 : rank > 0.9 ? 2 : rank > 0.45 ? 1.4 : 1
  return {
    left: `${left}%`,
    top: `${top}%`,
    size,
    color: COLORS[Math.floor(scatter(seed + 13) * COLORS.length)],
    opacity: size >= 2 ? 0.95 : 0.25 + scatter(seed + 19) * 0.6,
    twinkles: size >= 2 || scatter(seed + 23) > 0.92,
    delay: `${-scatter(seed + 29) * 6}s`,
  }
}

// Stars spread over the whole sky.
const FIELD = Array.from({ length: 420 }, (_, i) =>
  makeStar(i * 31 + 1, scatter(i + 1) * 100, scatter(i + 1001) * 100),
)

// Extra faint ones crowded along the Milky Way, from bottom left to top right.
const MILKY_WAY = Array.from({ length: 260 }, (_, i) => {
  const along = scatter(i + 2001) * 100
  // Adding two random numbers bunches the stars toward the middle of the band.
  const across = (scatter(i + 3001) + scatter(i + 4001) - 1) * 16
  const star = makeStar(i * 37 + 5000, along, 100 - along + across)
  return { ...star, size: 1, opacity: 0.2 + scatter(i + 6001) * 0.45, twinkles: false }
})

const STARS = [...FIELD, ...MILKY_WAY]

/** "memo" keeps React from redrawing these 700 pieces every time you step through a move. */
export const NightSky = memo(function NightSky() {
  // Rolled once each time the review page opens, so planets don't jump around.
  const [planets] = useState(() => rollPlanets())

  return (
    <div aria-hidden className="sky">
      <span className="milky-way" />
      {STARS.map((star, i) => (
        <span
          key={i}
          className={star.twinkles ? 'star twinkle' : 'star'}
          style={{
            left: star.left,
            top: star.top,
            width: star.size,
            height: star.size,
            backgroundColor: star.color,
            opacity: star.opacity,
            boxShadow: star.size === 3 ? `0 0 8px 1px ${star.color}` : undefined,
            animationDelay: star.delay,
          }}
        />
      ))}
      {planets.map((planet) => (
        <span
          key={planet.name}
          className={`planet ${planet.name}`}
          style={{ left: `${planet.left}%`, top: `${planet.top}%`, width: planet.size, height: planet.size }}
        />
      ))}
      <span className="beam beam-left" />
      <span className="beam beam-right" />
      <span className="comet" />
    </div>
  )
})
