import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { AiError, MAX_TEXT, readTaskAnswer, removeContacts, splitTask, taskPrompt } from '../ai'
import { getSettings, listUsedSkills, saveTask, taskKinds, type TaskKind } from '../data'
import { ChatRoute } from './ChatRoute'
import { clearDraft, listOf, loadDraft, saveDraft } from './chatDraft'
import { Hint } from './Hint'
import { DidYouMean, replace } from './SkillRow'
import { t } from './strings'

interface Need { on: boolean; label: string; similar: string[] }

/** Step 1: the task in plain words. Step 2: check the skills it needs. Then the task is saved. */
export function NewTask({ onSaved, onSettings, setDirty }: { onSaved: (id: number) => void; onSettings: () => void; setDirty: (dirty: boolean) => void }) {
  const [draft] = useState(() => loadDraft('newTask'))
  const [text, setText] = useState(typeof draft.text === 'string' ? draft.text : '')
  const [pasted, setPasted] = useState(typeof draft.pasted === 'string' ? draft.pasted : '')
  const [kind, setKind] = useState<TaskKind>(taskKinds.find((k) => k === draft.kind) ?? 'practical')
  const [needs, setNeeds] = useState<Need[] | null>(() => listOf<Need>(draft.needs, (n) => typeof n.label === 'string' && typeof n.on === 'boolean' && !!listOf(n.similar, () => true) && (n.similar as unknown[]).every((x) => typeof x === 'string')))
  const [known, setKnown] = useState<string[]>([])
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState<'' | 'ai' | 'save'>('')
  const reading = useRef<AbortController | null>(null)
  const { apiKey, model } = getSettings()

  useEffect(() => { listUsedSkills().then(setKnown, () => setProblem(t.loadFailed)); return () => reading.current?.abort() }, [])
  useEffect(() => { setDirty(!!needs || !!text.trim()); return () => setDirty(false) }, [needs, text])
  // Kept over a reload, such as when an iPhone reloads the page while the person is in their AI chat.
  useLayoutEffect(() => { if (needs || text.trim() || pasted.trim()) saveDraft('newTask', { text, pasted, kind, needs }); else clearDraft() }, [needs, text, pasted, kind])
  useLayoutEffect(() => clearDraft, []) // leaving the screen on purpose
  useEffect(() => { window.scrollTo(0, 0) }, [!needs])

  async function read() {
    const stop = reading.current = new AbortController()
    setBusy('ai'); setProblem('')
    try {
      const found = await splitTask({ apiKey, model }, { text, knownSkills: known }, stop.signal)
      if (stop.signal.aborted) return
      if (!found.needs.length) setProblem(t.task.nothingFound)
      else { setKind(found.kind); setNeeds(found.needs.map((n) => ({ ...n, on: true }))) }
    } catch (e) {
      const why = e instanceof AiError ? e.problem : 'failed'
      if (stop.signal.aborted || why === 'cancelled') return
      setProblem(t.add.ai[why])
    }
    setBusy('')
  }
  async function save() {
    const chosen = needs!.filter((n) => n.on && n.label.trim())
    if (!text.trim()) return setProblem(t.task.needsText)
    if (!chosen.length) return setProblem(t.task.needsSkill)
    setBusy('save'); setProblem('')
    try { onSaved(await saveTask({ description: text, kind, needs: chosen })) } catch { setProblem(t.data.failed); setBusy('') }
  }

  if (needs) return (
    <>
      <section class="leaf">
        <label class="field">{t.task.yourTask}<textarea rows={3} value={text} onInput={(e) => setText(e.currentTarget.value)} /></label>
        <KindSelect kind={kind} change={setKind} />
        <h3>{t.task.needsTitle}</h3>
        <p class="soft">{t.task.checkHint}</p>
        <datalist id="known-skills">{known.map((k) => <option key={k} value={k} />)}</datalist>
        {needs.map((n, i) => (
          <div class={n.on ? 'need' : 'need off'} key={i}>
            <label class="box"><input type="checkbox" aria-label={t.add.keepSkill(n.label)} checked={n.on} onChange={(e) => setNeeds(replace(needs, i, { on: e.currentTarget.checked }))} /></label>
            {/* A renamed skill is a different skill, so what was similar to the old one no longer counts. */}
            <input aria-label={t.add.skill} list="known-skills" placeholder={t.add.skillExample} value={n.label} onInput={(e) => { setProblem(''); setNeeds(replace(needs, i, { label: e.currentTarget.value, similar: [] })) }} />
            {n.on && <DidYouMean label={n.label} known={known} pick={(label) => setNeeds(replace(needs, i, { label, similar: [] }))} />}
          </div>
        ))}
        <button type="button" class="quiet" onClick={() => setNeeds([...needs, { on: true, label: '', similar: [] }])}>{t.add.addSkill}</button>
      </section>
      <p role="alert" class="message">{problem}</p>
      <div class="buttons">
        <button type="button" class="pill main" disabled={busy !== ''} onClick={save}>{t.task.seeWho}</button>
        <button type="button" class="pill" onClick={() => { if (confirm(t.add.confirmBack)) { setNeeds(null); setProblem('') } }}>{t.add.backToText}</button>
      </div>
    </>
  )

  const contacts = removeContacts(text).count, tooLong = text.length > MAX_TEXT
  const chat = <ChatRoute main={!apiKey} pasted={pasted} setPasted={setPasted} contacts={contacts} disabled={!text.trim() || busy !== '' || tooLong}
    prompt={() => taskPrompt(text, known)} read={(answer) => { const found = readTaskAnswer(answer, known); setProblem(''); setKind(found.kind); setNeeds(found.needs.map((n) => ({ ...n, on: true }))) }} />
  return (
    <>
    <Hint key="task" id="task" />
    <section class="leaf">
      <label class="field">{t.task.question}<textarea rows={5} value={text} disabled={busy !== ''} placeholder={t.task.example} onInput={(e) => setText(e.currentTarget.value)} /></label>
      <p role="alert" class="message">{tooLong ? t.add.ai['too-long'] : problem}</p>
      {apiKey ? <>
        {contacts > 0 && <p class="soft">{t.add.contactsRemoved(contacts)}</p>}
        <div class="buttons">
          {busy === 'ai'
            ? <><span role="status" class="reading">{t.add.reading}</span><button type="button" class="pill" onClick={() => { reading.current?.abort(); setBusy('') }}>{t.add.stop}</button></>
            : <button type="button" class="pill main" disabled={!text.trim() || tooLong} onClick={read}>{t.task.find}</button>}
        </div>
        <p class="soft">{t.task.notice}</p>
        <details class="more"><summary>{t.chat.orChat}</summary>{chat}</details>
      </> : <>
        <h3>{t.chat.title}</h3>
        {chat}
        <button type="button" class="quiet" onClick={onSettings}>{t.add.useKey}</button>
      </>}
      <h3>{t.add.orType}</h3>
      <button type="button" class="pill" disabled={busy !== ''} onClick={() => { setProblem(''); setNeeds([{ on: true, label: '', similar: [] }]) }}>{t.task.listMyself}</button>
    </section>
    </>
  )
}

export function KindSelect({ kind, change }: { kind: TaskKind; change: (kind: TaskKind) => void }) {
  return (
    <>
      <label class="field">{t.task.kind}
        <select value={kind} onChange={(e) => change(e.currentTarget.value as TaskKind)}>{taskKinds.map((k) => <option key={k} value={k}>{t.task.kinds[k]}</option>)}</select>
      </label>
      <p class="soft">{t.task.why[kind]}</p>
    </>
  )
}
