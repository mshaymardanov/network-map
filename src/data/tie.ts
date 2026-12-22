import { tieSides, type Person, type Rating, type TieSide } from './types'

/** The four tie ratings: the user's own, or starting values from strong / weak until they set them. */
export function tieRatings(p: Pick<Person, 'tie' | 'tieSides'>): Record<TieSide, Rating> {
  const start: Record<TieSide, Rating> = p.tie === 'strong' ? { time: 4, emotion: 4, trust: 3, help: 3 } : { time: 2, emotion: 2, trust: 2, help: 2 }
  return { ...start, ...p.tieSides }
}
/** Overall closeness 1 to 5: the average of the four ratings. */
export const closenessOf = (p: Pick<Person, 'tie' | 'tieSides'>) => Object.values(tieRatings(p)).reduce((a, b) => a + b, 0) / tieSides.length
/** Strong from 3.5 up, so the rest of the app keeps its strong / weak / dormant words. */
export const tieFrom = (closeness: number): Person['tie'] => (closeness >= 3.5 ? 'strong' : 'weak')
