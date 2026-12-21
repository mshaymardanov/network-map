import { useEffect, useState } from 'preact/hooks'
import { listPeople } from '../data'
import { t } from './strings'

export function People({ message, openPerson, onAdd }: { message: string; openPerson: (id: number) => void; onAdd: () => void }) {
  const [people, setPeople] = useState<Awaited<ReturnType<typeof listPeople>>>()
  const [failed, setFailed] = useState(false)
  useEffect(() => { listPeople().then(setPeople, () => setFailed(true)) }, [])
  return (
    <>
      {message && <p role="status" class="message">{message}</p>}
      {failed && <p role="alert">{t.loadFailed}</p>}
      <button type="button" class="pill" onClick={onAdd}>{t.screens.addPerson}</button>
      {people && !people.length && <p class="soft">{t.placeholder.people}</p>}
      {!!people?.length && (
        <ul class="leaf people">
          {people.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => openPerson(p.id)}>
                <span class="dot" style={{ background: `var(--${p.relationshipType})` }} aria-hidden="true" />
                <span>
                  <strong>{p.name}</strong>
                  <span class="soft">{[t.relationship[p.relationshipType], p.circle].filter(Boolean).join(' · ')}</span>
                  {!!p.skills.length && <span>{p.skills.join(', ')}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
