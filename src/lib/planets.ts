// Which planets show up in the review page's sky. Each one rolls its own dice.

export const PLANETS = [
  { name: 'earth', chance: 1, size: 14 },
  { name: 'mercury', chance: 0.5, size: 6 },
  { name: 'venus', chance: 0.45, size: 10 },
  { name: 'mars', chance: 0.4, size: 8 },
  { name: 'jupiter', chance: 0.35, size: 22 },
  { name: 'saturn', chance: 0.3, size: 15 },
  { name: 'uranus', chance: 0.25, size: 12 },
  { name: 'neptune', chance: 0.2, size: 11 },
]

/** Places near the screen edges, where the board and panels don't cover them. [left %, top %] */
const SPOTS: [number, number][] = [
  [2.5, 14], [2, 47], [3, 83], [97.5, 9], [97, 44], [97.5, 73], [91, 92], [71, 90], [59, 95],
]

/** Rolls for every planet and gives each winner its own spot. `random` can be swapped in tests. */
export function rollPlanets(random: () => number = Math.random) {
  const free = [...SPOTS]
  return PLANETS.filter((planet) => random() < planet.chance).map((planet) => {
    const [[left, top]] = free.splice(Math.floor(random() * free.length), 1)
    return { ...planet, left, top }
  })
}
