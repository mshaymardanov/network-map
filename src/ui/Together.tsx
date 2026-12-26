import { useEffect, useState } from 'preact/hooks'
import { getPerson, getProject, updateProject, type PersonDetails, type Project, type ProjectDetails } from '../data'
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

/** A project to read: what it was and who took part. It can be edited and shown on the map. */
export function ProjectPage({ id, openPerson, onShow, setDirty }: { id: number; openPerson: (id: number) => void; onShow: (people: number[], name: string) => void; setDirty: (dirty: boolean) => void }) {
  const [details, setDetails] = useState<ProjectDetails | 'gone' | 'failed'>()
  const [form, setForm] = useState<Pick<Project, 'name' | 'description' | 'start' | 'end'> | null>(null) // set while editing
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const load = () => getProject(id).then((d) => setDetails(d ?? 'gone'), () => setDetails('failed'))
  useEffect(() => { load() }, [id])
  useEffect(() => () => setDirty(false), [])
  if (details === undefined) return null
  if (details === 'gone') return <p role="alert">{t.together.gone}</p>
  if (details === 'failed') return <p role="alert">{t.loadFailed}</p>
  const { project: p, members } = details
  const change = (part: Partial<NonNullable<typeof form>>) => { setDirty(true); setProblem(''); setForm((was) => ({ ...was!, ...part })) }
  const save = async (e: Event) => {
    e.preventDefault()
    if (!form!.name.trim()) return setProblem(t.add.needsName)
    if (form!.start && form!.end && form!.end < form!.start) return setProblem(t.add.datesSwapped)
    setBusy(true)
    try { await updateProject(id, form!); setDirty(false); setForm(null); await load() } catch { setProblem(t.data.failed) } finally { setBusy(false) }
  }
  if (form) return (
    <form class="leaf" onSubmit={save}>
      <h1>{p.name}</h1>
      <label class="field">{t.add.projectName}<input value={form.name} onInput={(e) => change({ name: e.currentTarget.value })} /></label>
      <label class="field">{t.add.about}<textarea rows={3} value={form.description} onInput={(e) => change({ description: e.currentTarget.value })} /></label>
      <div class="pair">
        <label class="field">{t.add.start}<input type="date" value={form.start} onChange={(e) => change({ start: e.currentTarget.value })} /></label>
        <label class="field">{t.add.end}<input type="date" value={form.end} onChange={(e) => change({ end: e.currentTarget.value })} /></label>
      </div>
      {problem && <p role="alert">{problem}</p>}
      <div class="buttons">
        <button type="submit" class="pill main" disabled={busy}>{t.add.save}</button>
        <button type="button" class="pill" onClick={() => { setDirty(false); setForm(null); setProblem('') }}>{t.cancel}</button>
      </div>
    </form>
  )
  const when = t.person.period(p.start, p.end)
  return (
    <section class="leaf profile">
      <h1>{p.name}</h1>
      {when && <p class="soft">{when}</p>}
      {p.description && <p class="notes">{p.description}</p>}
      <div class="buttons">
        {!!members.length && <button type="button" class="pill main" onClick={() => onShow(members.map((m) => m.personId), p.name)}>{t.projects.show}</button>}
        <button type="button" class="pill" onClick={() => setForm({ name: p.name, description: p.description, start: p.start, end: p.end })}>{t.projects.edit}</button>
      </div>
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
