import { useEffect, useState } from 'preact/hooks'
import { getPerson, getProject, type PersonDetails, type ProjectDetails } from '../data'
import { t } from './strings'

/** Every project done with one person, newest first. */
export function Together({ id, openProject }: { id: number; openProject: (id: number) => void }) {
  const [details, setDetails] = useState<PersonDetails | 'gone' | 'failed'>()
  useEffect(() => { getPerson(id).then((d) => setDetails(d ?? 'gone'), () => setDetails('failed')) }, [id])
  if (details === undefined) return null
  if (details === 'gone') return <p role="alert">{t.person.gone}</p>
  if (details === 'failed') return <p role="alert">{t.loadFailed}</p>
  return (
    <>
      <h1>{t.together.title(details.person.name)}</h1>
      {!details.projects.length && <p class="soft">{t.person.noProjects}</p>}
      {!!details.projects.length && (
        <ul class="leaf people">
          {details.projects.map((x) => (
            <li key={x.id}>
              <button type="button" onClick={() => openProject(x.id)}>
                <span>
                  <strong class="short">{x.name}</strong>
                  <span class="soft">{[t.person.period(x.start, x.end), x.role].filter(Boolean).join(' · ')}</span>
                  {!!x.used.length && <span class="soft">{t.together.used(x.used)}</span>}
                  {x.did && <span class="soft">{x.did}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** A project to read: what it was and who took part. */
export function ProjectPage({ id, openPerson }: { id: number; openPerson: (id: number) => void }) {
  const [details, setDetails] = useState<ProjectDetails | 'gone' | 'failed'>()
  useEffect(() => { getProject(id).then((d) => setDetails(d ?? 'gone'), () => setDetails('failed')) }, [id])
  if (details === undefined) return null
  if (details === 'gone') return <p role="alert">{t.together.gone}</p>
  if (details === 'failed') return <p role="alert">{t.loadFailed}</p>
  const { project: p, members } = details
  const when = t.person.period(p.start, p.end)
  return (
    <section class="leaf profile">
      <h1>{p.name}</h1>
      {when && <p class="soft">{when}</p>}
      {p.description && <p class="notes">{p.description}</p>}
      <h3>{t.together.who}</h3>
      {members.map((m) => (
        <div class="entry" key={m.personId}>
          <p><button type="button" class="quiet" onClick={() => openPerson(m.personId)}>{m.name}</button></p>
          {m.role && <p class="soft">{m.role}</p>}
          {!!m.used.length && <p class="soft">{t.together.used(m.used)}</p>}
        </div>
      ))}
    </section>
  )
}
