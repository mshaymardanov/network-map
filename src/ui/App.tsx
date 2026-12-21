import { useState } from 'preact/hooks'
import { t } from './strings'

type Tab = 'map' | 'tasks' | 'people'
const tabs: Tab[] = ['map', 'tasks', 'people']

export function App() {
  const [tab, setTab] = useState<Tab>('map')
  return (
    <div class="app">
      <main class="screen">
        <h1>{t.tabs[tab]}</h1>
        <p class="muted">{t.placeholder[tab]}</p>
        {tab === 'map' && (
          <div class="actions">
            <button type="button" onClick={() => alert(t.comingSoon)}>{t.actions.addProject}</button>
            <button type="button" onClick={() => alert(t.comingSoon)}>{t.actions.getHelp}</button>
          </div>
        )}
      </main>
      <nav class="tabbar" aria-label={t.nav.main}>
        {tabs.map((id) => (
          <button type="button" key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
            {t.tabs[id]}
          </button>
        ))}
      </nav>
    </div>
  )
}
