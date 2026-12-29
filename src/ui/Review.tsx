import { useEffect, useState } from 'preact/hooks'
import { deletePerson, loadMap, reviewList, reviewStarted, stillInTouch, type Person } from '../data'
import { Face } from './face'
import { t } from './strings'

/** Who has been dealt with, and the people of this review in order: kept only for Update and back, so the count stays the same. Any other way in starts again. */
const seen = new Set<number>()
let order: number[] = []

/** Stage 3.4: a short run through people who may be out of date, one at a time. */
export function Review({ resume, message, openPerson, onDone }: { resume: boolean; message: string; openPerson: (id: number) => void; onDone: () => void }) {
  const [list, setList] = useState<Person[] | 'failed'>()
  const [note, setNote] = useState(message) // e.g. deleted from the edit form
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!resume) { seen.clear(); order = []; reviewStarted() } loadMap().then((m) => {
    if (!order.length) order = reviewList(m.people).map((p) => p.id)
    setList(order.map((id) => m.people.find((p) => p.id === id)).filter((p) => p !== undefined))
  }, () => setList('failed')) }, [])
  if (list === undefined) return null
  if (list === 'failed') return <p role="alert">{t.loadFailed}</p>
  const left = list.filter((p) => !seen.has(p.id)), p = left[0]
  const next = async (act?: () => Promise<unknown>, says = '') => {
    if (busy) return
    setBusy(true)
    try { await act?.(); seen.add(p.id); setNote(says) } catch { alert(t.data.failed) } finally { setTimeout(() => setBusy(false), 400) } // a quick second tap must not land on the next person
  }
  if (!list.length) return <section class="leaf"><p>{t.review.none}</p><button type="button" class="pill" onClick={onDone}>{t.review.back}</button></section>
  if (!p) return <section class="leaf"><p role="status">{note}</p><p>{t.review.done}</p><button type="button" class="pill main" ref={(b) => b?.focus()} onClick={onDone}>{t.review.back}</button></section>
  const first = p.name.trim().split(/\s+/)[0]
  return (
    <>
      <p class="soft">{t.review.intro}</p>
      <p role="status" class="soft">{note}</p>
      <section class="leaf review" aria-label={p.name}>
        <p class="soft small">{t.review.of(list.length - left.length + 1, list.length)}</p>
        <div class="head"><Face name={p.name} type={p.relationshipType} photo={p.photo} /><div><h2>{p.name}</h2>{p.circle && <p class="soft">{p.circle}</p>}</div></div>
        <p>{p.lastContact ? t.person.last(p.lastContact) : t.person.lastUnknown}</p>
        {p.need?.trim() && p.needDate && <p class="soft">{t.review.working(t.date(p.needDate), p.need.trim())}</p>}
        <div class="buttons">
          <button type="button" class="pill main" disabled={busy} onClick={() => next(() => stillInTouch(p.id), t.review.inTouchDone(first))}>{t.review.inTouch}</button>
          <button type="button" class="pill" disabled={busy} onClick={() => { seen.add(p.id); openPerson(p.id) }}>{t.review.update}</button>
          <button type="button" class="pill danger" disabled={busy} onClick={() => confirm(t.person.confirmDelete(p.name)) && next(() => deletePerson(p.id))}>{t.review.remove}</button>
          <button type="button" class="soft" disabled={busy} onClick={() => next()}>{t.review.skip}</button>
        </div>
      </section>
    </>
  )
}
