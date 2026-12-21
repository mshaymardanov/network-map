import { useEffect, useRef, useState } from 'preact/hooks'
import { countData } from '../data'
import { AddProject } from './AddProject'
import type { Selected } from './drawMap'
import { Home } from './Home'
import { People } from './People'
import { PersonForm } from './PersonForm'
import { Profile } from './Profile'
import { Settings } from './Settings'
import { t } from './strings'

export type Screen = keyof typeof t.screens
export type Counts = Awaited<ReturnType<typeof countData>>

export function App() {
  const [screen, setScreen] = useState<Screen>('map')
  const [selected, setSelected] = useState<Selected>(null)
  const [person, setPerson] = useState<{ id: number; from: 'map' | 'people' }>({ id: 0, from: 'map' })
  const [counts, setCounts] = useState<Counts>({ people: 0, projects: 0, skills: 0, empty: true })
  const [message, setMessage] = useState('')
  const refresh = async () => setCounts(await countData())
  useEffect(() => { refresh().catch(() => {}) }, []) // if it fails, the home screen says so

  const dirty = useRef(false)
  const setDirty = (d: boolean) => { dirty.current = d }
  // Asks first when something typed would be lost.
  const leave = () => !dirty.current || confirm(t.add.confirmLeave)
  const go = (next: Screen, note = '') => {
    if (!leave()) return
    dirty.current = false
    setMessage(note); setScreen(next)
  }
  const openPerson = (id: number, from: 'map' | 'people') => { setPerson({ id, from }); setSelected({ person: id }); go('person') }
  useEffect(() => { window.scrollTo(0, 0) }, [screen])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault() }
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [])

  if (screen === 'map') return <Home saved={counts.people} selected={selected} select={setSelected} go={go} openPerson={(id) => openPerson(id, 'map')} />
  const back = screen === 'person' ? person.from : screen === 'addPerson' ? 'people' : 'map'
  const saved = (id: number) => { dirty.current = false; openPerson(id, 'people') }
  return (
    <main class="page">
      <button type="button" class="pill" onClick={() => go(back)}><span aria-hidden="true">‹ </span>{t.screens[back]}</button>
      {screen !== 'person' && <h1>{t.screens[screen]}</h1>}
      {screen === 'settings' && <Settings counts={counts} refresh={refresh} />}
      {screen === 'people' && <People message={message} openPerson={(id) => openPerson(id, 'people')} onAdd={() => go('addPerson')} />}
      {screen === 'person' && <Profile id={person.id} setDirty={setDirty} openPerson={(id) => openPerson(id, person.from)}
        onDeleted={() => { dirty.current = false; setSelected(null); refresh().catch(() => {}); go(person.from, t.person.deleted) }} />}
      {screen === 'addPerson' && <PersonForm setDirty={setDirty} onSaved={(id) => { refresh().catch(() => {}); saved(id) }} onCancel={() => go('people')} />}
      {screen === 'tasks' && <p class="soft">{t.placeholder.tasks}</p>}
      {screen === 'add' && <AddProject setDirty={setDirty} onSettings={() => go('settings')}
        onSaved={(n) => { dirty.current = false; refresh().catch(() => {}); go('people', t.add.saved(n)) }} />}
    </main>
  )
}
