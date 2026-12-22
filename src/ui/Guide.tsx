import { useEffect, useState } from 'preact/hooks'
import { countData, getGuide, saveGuide } from '../data'
import { t } from './strings'

/** A card for one step of the main flow, shown until the user closes it. Only people with data in the app may skip the whole guide. */
export function Guide({ step }: { step: 1 | 2 | 3 | 4 }) {
  const [show, setShow] = useState(() => { const g = getGuide(); return !g.skipped && !g.steps.includes(step) })
  const [returning, setReturning] = useState(false)
  useEffect(() => { if (show) countData().then((c) => setReturning(!c.empty), () => {}) }, [])
  if (!show) return null
  const card = t.guide.steps[step - 1]
  return (
    <section class="leaf guide" aria-label={t.guide.label(step)}>
      <p class="soft">{t.guide.label(step)}</p>
      <h2>{card.title}</h2>
      <p>{card.what}</p>
      <p class="soft"><strong>{t.guide.why}</strong> {card.why}</p>
      <div class="buttons">
        <button type="button" class="pill main" onClick={() => { saveGuide({ steps: [...getGuide().steps, step] }); setShow(false) }}>{t.guide.gotIt}</button>
        {returning && <button type="button" class="pill" onClick={() => { saveGuide({ skipped: true }); setShow(false) }}>{t.guide.skip}</button>}
      </div>
    </section>
  )
}
