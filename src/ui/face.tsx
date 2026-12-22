import type { RelationshipType } from '../data'

export const initials = (name: string) => {
  const words = name.trim().split(/\s+/)
  return (words.length > 1 ? [words[0], words[words.length - 1]] : words).map((w) => [...w][0] ?? '').join('').toLocaleUpperCase()
}

/** White or dark letters, whichever reads better on the colour (the user can change colours). */
export function inkOn(type: RelationshipType) {
  const hex = getComputedStyle(document.documentElement).getPropertyValue(`--${type}`).trim()
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2)
  return .2126 * r + .7152 * g + .0722 * b > .3 ? '#0d1120' : '#fff'
}

export const Face = ({ name, type, photo }: { name: string; type: RelationshipType; photo?: string }) =>
  <span class="face" aria-hidden="true" style={{ '--c': `var(--${type})`, color: inkOn(type) }}>{photo ? <img src={photo} alt="" /> : initials(name)}</span>
