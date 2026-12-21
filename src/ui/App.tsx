import { useEffect, useRef, useState } from 'preact/hooks'
import { backupIsDue, countData, getSettings } from '../data'
import { AddProject } from './AddProject'
import { People } from './People'
import { saveBackup } from './saveBackup'
import { Settings } from './Settings'
import { t } from './strings'

type Screen = keyof typeof t.screens
export type Counts = Awaited<ReturnType<typeof countData>>

export function App() {
  const [screen, setScreen] = useState<Screen>('map')
  const [menu, setMenu] = useState(false)
  const [counts, setCounts] = useState<Counts>({ people: 0, projects: 0, skills: 0, empty: true })
  const [failed, setFailed] = useState(false)
  const [later, setLater] = useState(false)
  const refresh = async () => setCounts(await countData())
  useEffect(() => { refresh().catch(() => setFailed(true)) }, [])

  const [message, setMessage] = useState('')
  const dirty = useRef(false)
  // Asks first when something typed would be lost.
  const go = (next: Screen, note = '') => {
    if (dirty.current && !confirm(t.add.confirmLeave)) return
    dirty.current = false
    setMessage(note); setScreen(next)
  }
  useEffect(() => { window.scrollTo(0, 0) }, [screen])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault() }
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [])

  const soon = () => alert(t.comingSoon)
  const remind = screen === 'map' && !menu && !later && backupIsDue(getSettings().lastBackup, counts.people)
  const backup = async () => {
    try { if (await saveBackup()) setLater(true) } catch { alert(t.data.failed) }
  }

  if (screen !== 'map') return (
    <main class="page">
      <button type="button" class="pill" onClick={() => go('map')}><span aria-hidden="true">‹ </span>{t.back}</button>
      <h1>{t.screens[screen]}</h1>
      {screen === 'settings' && <Settings counts={counts} refresh={refresh} />}
      {screen === 'people' && <People message={message} />}
      {screen === 'tasks' && <p class="soft">{t.placeholder.tasks}</p>}
      {screen === 'add' && <AddProject setDirty={(d) => { dirty.current = d }} onSettings={() => go('settings')}
        onSaved={(n) => { dirty.current = false; refresh().catch(() => setFailed(true)); go('people', t.add.saved(n)) }} />}
    </main>
  )
  return (
    <main class="home">
      <div class="sky" aria-hidden="true"><i /><i /><i /></div>
      <h1 class="hidden">{t.appName}</h1>
      <div class="you">{t.you}</div>
      <p class="soft hint" role="status">{failed ? t.loadFailed : counts.people ? t.placeholder.mapWithPeople(counts.people) : t.placeholder.map}</p>
      <button type="button" class="pill round corner" aria-label={t.menu} aria-expanded={menu} onClick={() => setMenu(!menu)}>
        <svg width="20" height="20" aria-hidden="true" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 5h14M3 10h14M3 15h14" /></svg>
      </button>
      {menu && (
        <nav class="sheet menu" aria-label={t.menu}>
          {(['tasks', 'people', 'settings'] as const).map((id) => (
            <button type="button" key={id} onClick={() => { setMenu(false); go(id) }}>{t.screens[id]}</button>
          ))}
          <button type="button" class="soft" onClick={() => setMenu(false)}>{t.close}</button>
        </nav>
      )}
      {remind && (
        <section class="sheet" aria-label={t.reminder.title}>
          <h2>{t.reminder.title}</h2>
          <p class="soft">{t.reminder.text}</p>
          <div class="buttons">
            <button type="button" class="pill main" onClick={backup}>{t.reminder.save}</button>
            <button type="button" class="pill" onClick={() => setLater(true)}>{t.reminder.later}</button>
          </div>
        </section>
      )}
      {!menu && !remind && (
        <div class="actions">
          <button type="button" class="pill main" onClick={() => go('add')}>{t.actions.addProject}</button>
          <button type="button" class="pill" onClick={soon}>{t.actions.getHelp}</button>
        </div>
      )}
    </main>
  )
}
