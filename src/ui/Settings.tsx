import { useEffect, useRef, useState } from 'preact/hooks'
import { BackupError, getGuide, resetGuide, saveGuide, emptyData, fillIfEmpty, getSettings, isLocked, localDay, parseBackup, unlockBackup, relationshipTypes, replaceAll, sampleData, saveSettings, type RelationshipType, storageKept, type Settings as SettingsData } from '../data'
import type { Counts } from './App'
import { clearDraft } from './chatDraft'
import { saveBackup } from './saveBackup'
import { t } from './strings'
import { applyTheme, device } from './theme'

export function Settings({ counts, refresh }: { counts: Counts; refresh: () => Promise<void> }) {
  const [settings, setSettings] = useState(getSettings)
  const [message, setMessage] = useState('')
  const [mode, setMode] = useState(applyTheme)

  const [notSaved, setNotSaved] = useState(false)
  const [advanced] = useState(() => !!getSettings().apiKey) // open at first when a key is set; then the person decides
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [locked, setLocked] = useState('') // the text of a locked backup waiting for its password
  const [unlock, setUnlock] = useState('')
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState(false) // asking before everything is deleted
  const [hintsOn, setHintsOn] = useState(() => !getGuide().hintsOff)
  const [kept, setKept] = useState<boolean | null>(null) // has the browser agreed to keep the data?
  useEffect(() => { storageKept().then(setKept) }, [counts.people])
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (deleting) first.current?.focus() }, [deleting])
  const unlocking = useRef(false) // a ref too, so two taps before the next render can't both start
  const canLock = !!globalThis.crypto?.subtle // missing on plain http, such as the phone preview over Wi-Fi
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
  const backup = () => run(async () => {
    if (password && password.length < 8) return t.data.tooShort
    if (password !== again && password) return t.data.notSame
    if (!(await saveBackup(password))) return
    const done = password ? t.data.savedLocked : t.data.saved
    setPassword(''); setAgain('')
    return done
  })
  const restoreText = async (text: string) => {
    const data = parseBackup(text)
    if (!confirm(t.data.confirmRestore(data.people.length, data.projects.length))) return
    await replaceAll(data)
    return t.data.restored
  }
  const restore = (file: File) => run(async () => {
    const text = await file.text()
    if (isLocked(text) && !canLock) return t.data.needsHttps
    if (isLocked(text)) { setLocked(text); setUnlock(''); return }
    setLocked('')
    return restoreText(text)
  })
  const open = () => {
    if (unlocking.current) return
    unlocking.current = true; setBusy(true)
    return run(async () => {
      const done = await restoreText(await unlockBackup(locked, unlock))
      setLocked(''); setUnlock('')
      return done
    }).finally(() => { unlocking.current = false; setBusy(false) })
  }
  const clear = () => run(async () => {
    setDeleting(false)
    await replaceAll(emptyData())
    clearDraft() // unfinished text from the AI steps goes too
    saveSettings({ lastBackup: '', backupLater: { at: '', people: 0 } }) // so the reminder starts fresh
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
        {!empty && kept !== null && <p class="soft">{kept ? t.data.kept : t.data.notKept}</p>}
        <p class="soft">{settings.lastBackup ? t.data.lastBackup(t.date(localDay(new Date(settings.lastBackup)))) : t.data.never}</p>
        {canLock && !empty && <>
          <label class="field">{t.data.password}
            <input type="password" autocomplete="new-password" value={password} onInput={(e) => setPassword(e.currentTarget.value)} />
          </label>
          {password && <label class="field">{t.data.passwordAgain}
            <input type="password" autocomplete="new-password" value={again} onInput={(e) => setAgain(e.currentTarget.value)} />
          </label>}
          <p class="soft">{t.data.passwordNote}</p>
        </>}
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
            : <button type="button" class="pill danger" aria-expanded={deleting} onClick={() => { setMessage(''); setDeleting(true) }}>{t.data.clear}</button>}
        </div>
        {deleting && !empty && (
          <div class="confirm" role="group" aria-label={t.data.clear}>
            <p>{t.data.confirmClear}</p>
            <div class="buttons">
              <button type="button" class="pill main" ref={first} onClick={backup}>{t.data.backupFirst}</button>
              <button type="button" class="pill danger" onClick={clear}>{t.data.deleteAll}</button>
              <button type="button" class="pill" onClick={() => setDeleting(false)}>{t.cancel}</button>
            </div>
          </div>
        )}
        {locked && <form onSubmit={(e) => { e.preventDefault(); open() }}>
          <p>{t.data.lockedFile}</p>
          <label class="field">{t.data.unlockPassword}
            <input type="password" autocomplete="current-password" value={unlock} onInput={(e) => setUnlock(e.currentTarget.value)} />
          </label>
          <div class="buttons">
            <button type="submit" class="pill main" disabled={!unlock || busy}>{t.data.open}</button>
            <button type="button" class="pill" disabled={busy} onClick={() => { setLocked(''); setUnlock('') }}>{t.cancel}</button>
          </div>
        </form>}
        <p role="status" class="message">{message}</p>
        <p class="soft">{t.data.fileNote}</p>
      </section>

      <section class="leaf">
        <h2>{t.guide.settings}</h2>
        <label class="tick"><input type="checkbox" checked={hintsOn} onChange={(e) => { const on = e.currentTarget.checked; saveGuide({ hintsOff: !on }); setHintsOn(on) }} />{t.guide.hintsOn}</label>
        <button type="button" class="pill" onClick={() => { resetGuide(); setMessage(t.guide.shown) }}>{t.guide.again}</button>
        <label class="tick"><input type="checkbox" checked={!settings.insightsOff} onChange={(e) => change({ insightsOff: !e.currentTarget.checked })} />{t.insight.setting}</label>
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
        <p>{t.ai.chatFirst}</p>
        <details class="more" open={advanced}><summary>{t.ai.advanced}</summary>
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
        </details>
      </section>
    </>
  )
}
