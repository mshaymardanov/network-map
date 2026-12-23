import { useEffect, useState } from 'preact/hooks'
import { BackupError, saveGuide, emptyData, fillIfEmpty, getSettings, localDay, parseBackup, relationshipTypes, replaceAll, sampleData, saveSettings, type RelationshipType, type Settings as SettingsData } from '../data'
import type { Counts } from './App'
import { saveBackup } from './saveBackup'
import { t } from './strings'
import { applyTheme, device } from './theme'

export function Settings({ counts, refresh }: { counts: Counts; refresh: () => Promise<void> }) {
  const [settings, setSettings] = useState(getSettings)
  const [message, setMessage] = useState('')
  const [mode, setMode] = useState(applyTheme)

  const [notSaved, setNotSaved] = useState(false)
  useEffect(() => {
    const update = () => setMode(applyTheme())
    device.addEventListener('change', update)
    return () => device.removeEventListener('change', update)
  }, [])

  const change = (part: Partial<SettingsData>) => {
    try { setSettings(saveSettings(part)); setMode(applyTheme()); setNotSaved(false) } catch { setNotSaved(true) }
  }
  const colourOf = (type: RelationshipType) =>
    settings.colours[mode][type] ?? getComputedStyle(document.documentElement).getPropertyValue(`--${type}`).trim()

  // Runs a data action, then shows what happened.
  async function run(action: () => Promise<string | undefined>) {
    setMessage('')
    try {
      const done = await action()
      setSettings(getSettings())
      await refresh()
      if (done) setMessage(done)
    } catch (e) {
      setMessage(e instanceof BackupError ? t.data.problems[e.problem] : t.data.failed)
    }
  }
  const backup = () => run(async () => (await saveBackup()) ? t.data.saved : undefined)
  const restore = (file: File) => run(async () => {
    const data = parseBackup(await file.text())
    if (!confirm(t.data.confirmRestore(data.people.length, data.projects.length))) return
    await replaceAll(data)
    return t.data.restored
  })
  const clear = () => run(async () => {
    if (!confirm(t.data.confirmClear)) return
    await replaceAll(emptyData())
    saveSettings({ lastBackup: '' }) // so the reminder starts fresh
    return t.data.cleared
  })
  const sample = () => run(async () => { return (await fillIfEmpty(sampleData())) ? t.data.sampleLoaded : t.data.notEmpty })
  const { empty } = counts

  return (
    <>
      {notSaved && <p role="alert" class="sheet">{t.settingsNotSaved}</p>}
      <section class="leaf">
        <h2>{t.data.title}</h2>
        <p>{t.data.counts(counts.people, counts.projects, counts.skills)}</p>
        <p class="soft">{settings.lastBackup ? t.data.lastBackup(t.date(localDay(new Date(settings.lastBackup)))) : t.data.never}</p>
        <div class="buttons">
          <button type="button" class="pill main" disabled={empty} onClick={backup}>{t.data.backup}</button>
          <label class="pill file">{t.data.restore}
            <input type="file" accept=".json,application/json" onChange={(e) => {
              const input = e.currentTarget, file = input.files?.[0]
              if (file) restore(file)
              input.value = '' // so the same file can be picked again
            }} />
          </label>
          {empty
            ? <button type="button" class="pill" onClick={sample}>{t.data.sample}</button>
            : <button type="button" class="pill danger" onClick={clear}>{t.data.clear}</button>}
        </div>
        <p role="status" class="message">{message}</p>
        <p class="soft">{t.data.fileNote}</p>
      </section>

      <section class="leaf">
        <h2>{t.guide.settings}</h2>
        <button type="button" class="pill" onClick={() => { saveGuide({ skipped: false, steps: [], terms: [] }); setMessage(t.guide.shown) }}>{t.guide.show}</button>
      </section>

      <section class="leaf">
        <h2>{t.look.title}</h2>
        <label class="row">{t.look.theme}
          <select value={settings.theme} onChange={(e) => change({ theme: e.currentTarget.value as SettingsData['theme'] })}>
            <option value="auto">{t.look.auto}</option>
            <option value="light">{t.look.light}</option>
            <option value="dark">{t.look.dark}</option>
          </select>
        </label>
        <label class="tick"><input type="checkbox" checked={settings.simpleMap} onChange={(e) => change({ simpleMap: e.currentTarget.checked })} />{t.look.simpleMap}</label>
        <h3>{t.look.colours}</h3>
        {relationshipTypes.map((type) => (
          <label class="row" key={type}>{t.relationship[type]}
            <input type="color" value={colourOf(type)} onInput={(e) => {
              const now = applyTheme() // the mode on screen right now; the device may have just switched
              change({ colours: { ...settings.colours, [now]: { ...settings.colours[now], [type]: e.currentTarget.value } } })
            }} />
          </label>
        ))}
        <p class="soft">{t.look.coloursNote}</p>
        <button type="button" class="pill" onClick={() => change({ colours: { light: {}, dark: {} } })}>{t.look.reset}</button>
      </section>

      <section class="leaf">
        <h2>{t.ai.title}</h2>
        <label class="field">{t.ai.key}
          <input type="password" autocomplete="off" spellcheck={false} value={settings.apiKey} onInput={(e) => change({ apiKey: e.currentTarget.value.trim() })} />
        </label>
        <p class="soft">{t.ai.keyNote}</p>
        <label class="field">{t.ai.model}
          <select value={settings.model} onChange={(e) => change({ model: e.currentTarget.value as SettingsData['model'] })}>
            <option value="claude-sonnet-5-5">{t.ai.sonnet}</option>
            <option value="claude-opus-5-5">{t.ai.opus}</option>
          </select>
        </label>
      </section>
    </>
  )
}
