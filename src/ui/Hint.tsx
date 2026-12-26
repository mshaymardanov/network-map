import { useEffect, useState } from 'preact/hooks'
import { getGuide, hintDone, type HintId } from '../data'
import { t } from './strings'

let claimed: HintId | null = null // at most one hint each time the app is opened

/** One short sentence, shown once, unless hints are off or another hint already showed since the app was opened. `float`: on the map, above the main buttons. */
export function Hint({ id, float }: { id: HintId; float?: boolean }) {
  const [show, setShow] = useState(() => {
    const g = getGuide()
    if (g.hintsOff || g.hints.includes(id) || (claimed && claimed !== id)) return false
    claimed = id
    return true
  })
  // It counts as seen once it has been on screen a moment; gone sooner (a card came up), it may show another time.
  useEffect(() => {
    if (!show) return
    const seen = setTimeout(() => hintDone(id), 1500)
    // On a phone the map may be at its smallest and cannot make room, so a map hint goes by itself.
    const away = float && innerWidth < 640 ? setTimeout(() => setShow(false), 8000) : 0
    return () => { clearTimeout(seen); clearTimeout(away); if (getGuide().hints.includes(id)) return; claimed = null }
  }, [show])
  if (!show) return null
  return (
    <p class={float ? 'tip float' : 'tip'} role="status">
      <span>{t.hints[id]}</span>
      <button type="button" class="round" aria-label={t.hints.close} onClick={() => { hintDone(id); setShow(false) }}>✕</button>
    </p>
  )
}
