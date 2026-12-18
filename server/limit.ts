// Keeps strangers from using up the Gemini quota once the site is public.
// Counts live in memory, so they start over whenever the server restarts.

export interface Limits {
  perMinute: number // per visitor
  perVisitorDay: number // per visitor, so that one person can't use up everyone's day
  perDay: number // everyone together
}

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

/** Returns a function that says whether this visitor may ask the coach again. */
export function createLimiter({ perMinute, perVisitorDay, perDay }: Limits, now: () => number = Date.now) {
  let dayStart = now()
  let today = 0
  let minuteStart = dayStart
  const recent = new Map<string, number>() // visitor -> questions this minute
  const daily = new Map<string, number>() // visitor -> questions today

  return (visitor: string): boolean => {
    const time = now()
    if (time - dayStart >= DAY) {
      dayStart = time
      today = 0
      daily.clear()
    }
    if (time - minuteStart >= MINUTE) {
      minuteStart = time
      recent.clear()
    }
    const asked = recent.get(visitor) ?? 0
    const askedToday = daily.get(visitor) ?? 0
    if (today >= perDay || asked >= perMinute || askedToday >= perVisitorDay) return false
    recent.set(visitor, asked + 1)
    daily.set(visitor, askedToday + 1)
    today++
    return true
  }
}
