import { useEffect, useState } from 'preact/hooks'
import { listPeople } from '../data'
import { t } from './strings'

export function People({ message }: { message: string }) {
  const [people, setPeople] = useState<Awaited<ReturnType<typeof listPeople>>>()
  const [failed, setFailed] = useState(false)
  useEffect(() => { listPeople().then(setPeople, () => setFailed(true)) }, [])
  return (
    <>
      {message && <p role="status" class="message">{message}</p>}
      {failed && <p role="alert">{t.loadFailed}</p>}
      {people && !people.length && <p class="soft">{t.placeholder.people}</p>}
      {!!people?.length && (
        <ul class="leaf people">
          {people.map((p) => (
            <li key={p.id}>
              <span class="dot" style={{ background: `var(--${p.relationshipType})` }} aria-hidden="true" />
              <div>
                <strong>{p.name}</strong>
                <p class="soft">{[t.relationship[p.relationshipType], p.circle].filter(Boolean).join(' · ')}</p>
                {!!p.skills.length && <p>{p.skills.join(', ')}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
