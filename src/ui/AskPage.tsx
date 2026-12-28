import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { AiError, ChatError, changeTone, readToneAnswer, tonePrompt, tones, type Tone } from '../ai'
import { askSizes, countHelped, getSettings, getTask, isDormant, saveAsk, type AskSize, type Match, type TaskDetails } from '../data'
import { ChatRoute } from './ChatRoute'
import { clearDraft, loadDraft, saveDraft } from './chatDraft'
import { Face } from './face'
import { Hint } from './Hint'
import { Info } from './Info'
import { t } from './strings'

export interface AskFor { taskId: number; skillId: number; personId: number }
const USED_TO_IT = 3 // good experiences before the app suggests more than advice

/** Works on http too (the preview on the phone), where browsers offer no clipboard. */
export async function copy(area: HTMLTextAreaElement) {
  try { await navigator.clipboard.writeText(area.value); return true } catch { area.focus(); area.setSelectionRange(0, area.value.length); return document.execCommand('copy') }
}

export function AskPage({ ask, onSettings, setDirty }: { ask: AskFor; onSettings: () => void; setDirty: (dirty: boolean) => void }) {
  const [found, setFound] = useState<{ match: Match; task: TaskDetails['task']; need: string; helped: number } | 'gone' | 'failed'>()
  const [size, setSize] = useState<AskSize>('advice')
  const [text, setText] = useState('')
  const [safe, setSafe] = useState('') // the last text that is not the user's own work, or is already logged
  const [before, setBefore] = useState<{ text: string; after: string } | null>(null) // Claude's last change
  const [note, setNote] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState<'' | 'ai' | 'save'>('')
  const [stored] = useState(() => loadDraft('ask'))
  const [tone, setTone] = useState<Tone>(tones.find((x) => x === stored.tone) ?? 'friendly')
  const [pasted, setPasted] = useState(typeof stored.pasted === 'string' ? stored.pasted : '')
  // What the marks in the copied prompt stand for; only on the device, needed to read the answer.
  const [marks, setMarks] = useState<{ kept: string[]; contacts: number } | null>(isMarks(stored.marks) ? stored.marks : null)
  const area = useRef<HTMLTextAreaElement>(null), writing = useRef<AbortController | null>(null)
  // The box grows with the message, so the whole draft can be read without scrolling inside it.
  useLayoutEffect(() => { const a = area.current; if (a) { a.style.height = 'auto'; a.style.height = `${a.scrollHeight + 4}px` } })
  const { apiKey, model } = getSettings()

  const draft = (match: Match, description: string, need: string, size: AskSize) => t.ask.draft({
    first: match.person.name.trim().split(/\s+/)[0], description, need, good: match.via ?? need, project: match.project, size, dormant: isDormant(match.person), learning: match.level === 1,
  })
  useEffect(() => {
    Promise.all([getTask(ask.taskId), countHelped()]).then(([details, helped]) => {
      const need = details?.needs.find((n) => n.skillId === ask.skillId)
      const match = need && [...need.matches, ...need.dormant].find((m) => m.person.id === ask.personId)
      if (!details || !need || !match) return setFound('gone')
      const open = details.asks.findLast((a) => a.ask.personId === ask.personId && a.ask.skillId === ask.skillId && !a.ask.outcome)
      const start = open?.ask.size ?? (helped < USED_TO_IT ? 'advice' : 'small'), message = open?.ask.message ?? draft(match, details.task.description, need.label, start)
      // Unfinished work on this same ask, kept over a reload, wins over a fresh draft.
      const mine = stored.taskId === ask.taskId && stored.skillId === ask.skillId && stored.personId === ask.personId && typeof stored.text === 'string'
      setSize(mine ? askSizes.find((s) => s === stored.size) ?? start : start); setText(mine ? stored.text as string : message); setSafe(message)
      setFound({ match, task: details.task, need: need.label, helped })
    }).catch(() => setFound('failed'))
    return () => writing.current?.abort()
  }, [])
  useEffect(() => { setDirty(text !== safe); return () => setDirty(false) }, [text, safe])
  useLayoutEffect(() => {
    if (typeof found !== 'object') return
    if (text !== safe || pasted.trim() || marks) saveDraft('ask', { ...ask, text, size, pasted, tone, marks }); else clearDraft()
  }, [found, text, safe, size, pasted, tone, marks])
  useLayoutEffect(() => clearDraft, []) // leaving the screen on purpose

  if (!found) return null
  if (found === 'gone' || found === 'failed') return <p role="alert">{found === 'gone' ? t.ask.gone : t.loadFailed}</p>
  const { match: m, task, need, helped } = found, p = m.person

  const change = (next: string) => { setText(next); setNote(''); setProblem('') }
  async function rewrite(tone: Tone) {
    const stop = writing.current = new AbortController()
    setBusy('ai'); setProblem(''); setNote('')
    try {
      const next = await changeTone({ apiKey, model }, { message: text, tone, name: p.name }, stop.signal)
      if (stop.signal.aborted) return
      setBefore({ text, after: next }); setText(next)
    } catch (e) {
      const why = e instanceof AiError ? e.problem : 'failed'
      if (stop.signal.aborted || why === 'cancelled') return
      setProblem(why === 'failed' || why === 'refused' ? t.ask.notChanged : t.add.ai[why])
    }
    setBusy('')
  }
  const chat = <>
    <label class="field">{t.ask.toneLabel}
      <select value={tone} onChange={(e) => setTone(e.currentTarget.value as Tone)}>{tones.map((x) => <option key={x} value={x}>{t.ask.tones[x]}</option>)}</select>
    </label>
    <ChatRoute main={false} pasted={pasted} setPasted={setPasted} disabled={busy !== '' || !text.trim()}
      prompt={() => { const { prompt, kept, contacts } = tonePrompt({ message: text, tone, name: p.name }); setMarks({ kept, contacts }); return prompt }}
      read={(answer) => {
        if (!marks) throw new ChatError('copy-first') // the marks come from copying
        const next = readToneAnswer(answer, marks.kept, marks.contacts)
        setBefore({ text, after: next }); change(next); setPasted(''); setMarks(null)
      }} />
  </>
  async function send() {
    setBusy('save'); setProblem(''); setNote('')
    const copied = await copy(area.current!)
    try { await saveAsk({ ...ask, size, message: text }); setSafe(text); setNote(copied ? t.ask.copied : t.ask.copyYourself) } catch { setProblem(copied ? t.ask.notLogged : t.data.failed) }
    setBusy('')
  }

  return (
    <>
      <Hint key="ask" id="ask" />
      <section class="leaf">
        <div class="head"><Face name={p.name} type={p.relationshipType} photo={p.photo} /><h2>{p.name}</h2></div>
        <ul class="chips">{[need, t.ask.time[size], p.lastContact ? t.person.last(p.lastContact) : t.person.lastUnknown].map((c) => <li key={c}>{c}</li>)}</ul>
        <p class="soft">{t.tie[p.tie]}<Info terms={[p.tie]} /></p>
        <h3>{t.ask.why}</h3>
        <p>{[m.project && t.ask.together(m.project), t.ask.level(m.via ?? need, t.levels[m.level])].filter(Boolean).join(' ')}</p>
        {m.example && <p class="soft">{m.example}</p>}
        {m.introducer && <p class="soft">{t.task.introduce(m.introducer.name)}</p>}
        {p.need && <><h3>{t.ask.theirNeed}</h3><p class="notes">{p.need}</p><p class="soft">{t.ask.theirNeedNote}</p></>}
      </section>
      <section class="leaf">
        <label class="field">{t.ask.size}
          <select value={size} disabled={busy !== ''} onChange={(e) => {
            const next = e.currentTarget.value as AskSize
            if (text !== draft(m, task.description, need, size) && !confirm(t.ask.confirmNew)) { e.currentTarget.value = size; return }
            const message = draft(m, task.description, need, next)
            setSize(next); change(message); setSafe(message); setBefore(null)
          }}>{askSizes.map((s) => <option key={s} value={s}>{t.ask.sizes[s]}</option>)}</select>
        </label>
        <p class="soft">{helped < USED_TO_IT ? t.ask.startSmall : t.ask.readyForMore(helped)}</p>
        <label class="field">{t.ask.message}<textarea ref={area} rows={4} value={text} disabled={busy === 'ai'} onInput={(e) => change(e.currentTarget.value)} /></label>
        <p class="soft">{t.ask.referral}<Info terms={['referral']} /></p>
        <h3>{t.ask.tone}</h3>
        {apiKey ? <>
          <div class="buttons">
            {busy === 'ai'
              ? <><span role="status" class="reading">{t.ask.writing}</span><button type="button" class="pill" onClick={() => { writing.current?.abort(); setBusy('') }}>{t.add.stop}</button></>
              : tones.map((x) => <button type="button" class="pill" key={x} disabled={busy !== '' || !text.trim()} onClick={() => rewrite(x)}>{t.ask.tones[x]}</button>)}
            {busy !== 'ai' && before !== null && <button type="button" class="quiet" onClick={() => { if (text === before.after || confirm(t.ask.confirmUndo)) { change(before.text); setBefore(null) } }}>{t.ask.undo}</button>}
          </div>
          <p class="soft">{t.ask.notice}</p>
          <details class="more"><summary>{t.chat.orChat}</summary>{chat}</details>
        </> : <>
          <p class="soft">{t.ask.noKeyChat}</p>
          {chat}
          {before !== null && <button type="button" class="quiet" onClick={() => { if (text === before.after || confirm(t.ask.confirmUndo)) { change(before.text); setBefore(null) } }}>{t.ask.undo}</button>}
          <button type="button" class="quiet" onClick={onSettings}>{t.add.useKey}</button>
        </>}
      </section>
      <p>{t.ask.encourage}</p>
      <p role="alert" class="message">{problem}</p>
      <button type="button" class="pill main" disabled={busy !== '' || !text.trim()} onClick={send}>{t.ask.copy}</button>
      <p role="status" class="message">{note}</p>
    </>
  )
}

const isMarks = (v: unknown): v is { kept: string[]; contacts: number } =>
  typeof v === 'object' && v !== null && Array.isArray((v as { kept?: unknown }).kept) && (v as { kept: unknown[] }).kept.every((k) => typeof k === 'string') && Number.isInteger((v as { contacts?: unknown }).contacts)
