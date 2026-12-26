import { useEffect, useState } from 'preact/hooks'
import { listProjects } from '../data'
import { t } from './strings'

/** Every project, newest first, with its dates and how many people took part. */
export function Projects({ message, openProject, onAdd }: { message: string; openProject: (id: number) => void; onAdd: () => void }) {
  const [projects, setProjects] = useState<Awaited<ReturnType<typeof listProjects>>>()
  const [failed, setFailed] = useState(false)
  useEffect(() => { listProjects().then(setProjects, () => setFailed(true)) }, [])
  return (
    <>
      {message && <p role="status" class="message">{message}</p>}
      {failed && <p role="alert">{t.loadFailed}</p>}
      {projects && !projects.length && <p class="soft">{t.placeholder.projects}</p>}
      <button type="button" class="pill" onClick={onAdd}>{t.actions.addProject}</button>
      {!!projects?.length && (
        <ul class="leaf people">
          {projects.map((x) => (
            <li key={x.id}>
              <button type="button" onClick={() => openProject(x.id)}>
                <span><strong class="short">{x.name}</strong><span class="soft">{[t.person.period(x.start, x.end), t.map.people(x.people.length)].filter(Boolean).join(' · ')}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
