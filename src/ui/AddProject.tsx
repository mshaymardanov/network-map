import { useEffect, useRef, useState } from 'preact/hooks'
import { AiError, MAX_TEXT, PdfError, readPdf, readProject, removeContacts } from '../ai'
import { getSettings, listPeople, listSkillLabels, relationshipTypes, sameName, saveProjects, type PersonDraft, type ProjectDraft, type RelationshipType, type SkillDraft } from '../data'
import { t } from './strings'

// Drafts on the confirm step: every item has a tick, and only ticked items are saved.
type Ticked<T> = T & { on: boolean }
type PersonRow = Ticked<Omit<PersonDraft, 'skills'> & { skills: Ticked<SkillDraft>[] }>
type ProjectRow = Ticked<Omit<ProjectDraft, 'people'> & { people: PersonRow[] }>
type People = Awaited<ReturnType<typeof listPeople>>

const newSkill = (): Ticked<SkillDraft> => ({ on: true, label: '', level: 2, example: '' })
const newPerson = (): PersonRow => ({ on: true, existingId: null, name: '', circle: '', relationshipType: 'work', role: '', example: '', skills: [newSkill()], contacts: [] })
const replace = <T,>(list: T[], i: number, part: Partial<T>) => list.map((x, n) => (n === i ? { ...x, ...part } : x))

// A skill the person already has starts at the saved level, so saving never changes it by accident.
const savedLevel = (s: Ticked<SkillDraft>, person?: People[number]) => {
  const i = person?.skills.findIndex((label) => sameName(label, s.label)) ?? -1
  return i < 0 ? s : { ...s, level: person!.levels[i] }
}

export function AddProject({ onSaved, onSettings, setDirty }: { onSaved: (people: number) => void; onSettings: () => void; setDirty: (dirty: boolean) => void }) {
  const [text, setText] = useState('')
  const [source, setSource] = useState<ProjectDraft['source']>('pasted')
  const [sendContacts, setSendContacts] = useState(false)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState<'' | 'pdf' | 'ai' | 'save'>('')
  const [rows, setRows] = useState<ProjectRow[] | null>(null)
  const [known, setKnown] = useState<People>([])
  const reading = useRef<AbortController | null>(null)
  const { apiKey, model } = getSettings()

  useEffect(() => { listPeople().then(setKnown, () => setProblem(t.loadFailed)); return () => reading.current?.abort() }, [])
  useEffect(() => { setDirty(!!rows || !!text.trim()); return () => setDirty(false) }, [rows, text])
  useEffect(() => { window.scrollTo(0, 0) }, [!rows])


  async function openPdf(file: File) {
    setBusy('pdf'); setProblem('')
    try { setText(await readPdf(file)); setSource('uploaded'); setSendContacts(false) } catch (e) { setProblem(t.add.pdf[e instanceof PdfError ? e.problem : 'unreadable']) }
    setBusy('')
  }
  async function read() {
    const stop = reading.current = new AbortController()
    setBusy('ai'); setProblem('')
    try {
      const found = await readProject({ apiKey, model }, { text, knownSkills: await listSkillLabels(), sendContacts }, stop.signal)
      if (stop.signal.aborted) return
      if (!found.length) setProblem(t.add.nothingFound)
      else setRows(found.map((p) => ({ ...p, on: true, source, rawText: text, people: p.people.map((x, n) => {
        // The same name twice in one project is two people, so only the first is matched to someone in the app.
        const same = p.people.findIndex((o) => sameName(o.name, x.name)) === n ? guessKnown(known, x.name, x.circle) : undefined
        return { ...x, on: true, existingId: same?.id ?? null, skills: x.skills.map((s) => savedLevel({ ...s, on: true }, same)) }
      }) })))
    } catch (e) {
      const why = e instanceof AiError ? e.problem : 'failed'
      if (why !== 'cancelled') setProblem(t.add.ai[why])
    }
    setBusy('')
  }
  const typeIt = () => { setProblem(''); setRows([{ on: true, name: '', description: '', start: '', end: '', source: 'typed', rawText: text, people: [newPerson()] }]) }

  async function save() {
    const ticked = rows!.filter((p) => p.on).flatMap((p) => p.people.filter((x) => x.on))
    if (ticked.some((x) => !x.name.trim() && (x.role.trim() || x.circle.trim() || x.contacts.length || x.skills.some((s) => s.on && s.label.trim())))) return setProblem(t.add.needsPersonName)
    const chosen = rows!.filter((p) => p.on).map(({ on: _, ...p }) => ({
      ...p, people: p.people.filter((x) => x.on && x.name.trim()).map(({ on: _, ...x }) => ({ ...x, skills: x.skills.filter((s) => s.on && s.label.trim()) })),
    }))
    if (!chosen.length || chosen.some((p) => !p.name.trim())) return setProblem(t.add.needsName)
    if (chosen.some((p) => p.start && p.end && p.end < p.start)) return setProblem(t.add.datesSwapped)
    setBusy('save'); setProblem('')
    try { onSaved(await saveProjects(chosen)) } catch { setProblem(t.data.failed); setBusy('') }
  }

  if (rows) {
    const setProject = (i: number, part: Partial<ProjectRow>) => setRows(replace(rows, i, part))
    return (
      <>
        <p class="soft">{t.add.checkHint}</p>
        <datalist id="circles">{[...new Set(known.map((k) => k.circle).filter(Boolean))].map((c) => <option key={c} value={c} />)}</datalist>
        {rows.map((p, i) => (
          <section class={p.on ? 'leaf' : 'leaf off'} key={i}>
            {rows.length > 1 && <label class="tick strong"><input type="checkbox" checked={p.on} onChange={(e) => setProject(i, { on: e.currentTarget.checked })} />{t.add.saveProject}</label>}
            {p.on && <>
              <label class="field">{t.add.projectName}<input value={p.name} onInput={(e) => setProject(i, { name: e.currentTarget.value })} /></label>
              <div class="pair">
                <label class="field">{t.add.start}<input type="date" value={p.start} onChange={(e) => setProject(i, { start: e.currentTarget.value })} /></label>
                <label class="field">{t.add.end}<input type="date" value={p.end} onChange={(e) => setProject(i, { end: e.currentTarget.value })} /></label>
              </div>
              <label class="field">{t.add.about}<textarea rows={2} value={p.description} onInput={(e) => setProject(i, { description: e.currentTarget.value })} /></label>
              <h3>{t.add.people}</h3>
              {!p.people.length && <p class="soft">{t.add.noPeople}</p>}
              {p.people.map((x, n) => <PersonFields key={n} row={x} known={known} change={(part) => setProject(i, { people: replace(p.people, n, part) })} />)}
              <button type="button" class="pill" onClick={() => setProject(i, { people: [...p.people, newPerson()] })}>{t.add.addPerson}</button>
            </>}
          </section>
        ))}
        <p role="alert" class="message">{problem}</p>
        <div class="buttons">
          <button type="button" class="pill main" disabled={busy === 'save'} onClick={save}>{t.add.save}</button>
          <button type="button" class="pill" onClick={() => { if (confirm(t.add.confirmBack)) { setRows(null); setProblem('') } }}>{t.add.backToText}</button>
        </div>
      </>
    )
  }

  const contacts = removeContacts(text).count
  return (
    <section class="leaf">
      <label class="field">{t.add.textLabel}
        <textarea rows={9} value={text} disabled={busy !== ''} placeholder={t.add.example} onInput={(e) => { setText(e.currentTarget.value); if (!e.currentTarget.value) { setSource('pasted'); setSendContacts(false) } }} />
      </label>
      <p class="soft">{t.add.speakHint}</p>
      <label class="pill file">{busy === 'pdf' ? t.add.openingPdf : t.add.openPdf}
        <input type="file" accept=".pdf,application/pdf" disabled={busy !== ''} onChange={(e) => {
          const input = e.currentTarget, file = input.files?.[0]
          if (file && (!text.trim() || confirm(t.add.confirmReplace))) openPdf(file)
          input.value = ''
        }} />
      </label>
      <p role="alert" class="message">{text.length > MAX_TEXT ? t.add.ai['too-long'] : problem}</p>

      {apiKey ? <>
        {contacts > 0 && <>
          <label class="tick"><input type="checkbox" checked={sendContacts} disabled={busy !== ''} onChange={(e) => setSendContacts(e.currentTarget.checked)} />{t.add.sendContacts}</label>
          <p class="soft">{sendContacts ? t.add.contactsSent(contacts) : t.add.contactsRemoved(contacts)}</p>
        </>}
        <div class="buttons">
          {busy === 'ai'
            ? <><span role="status" class="reading">{t.add.reading}</span><button type="button" class="pill" onClick={() => { reading.current?.abort(); setBusy('') }}>{t.add.stop}</button></>
            : <button type="button" class="pill main" disabled={!text.trim() || busy !== '' || text.length > MAX_TEXT} onClick={read}>{t.add.read}</button>}
        </div>
        <p class="soft">{t.add.notice}</p>
      </> : <>
        <p>{t.add.noKey}</p>
        <button type="button" class="pill" onClick={onSettings}>{t.add.openSettings}</button>
      </>}
      <h3>{t.add.orType}</h3>
      <button type="button" class="pill" disabled={busy !== ''} onClick={typeIt}>{t.add.typeIt}</button>
    </section>
  )
}

// Several people with this name: only the one from the same circle is a safe guess.
function guessKnown(known: People, name: string, circle: string) {
  const same = known.filter((k) => sameName(k.name, name))
  return same.length === 1 ? same[0] : same.find((k) => circle.trim() && sameName(k.circle, circle))
}

function PersonFields({ row, known, change }: { row: PersonRow; known: People; change: (part: Partial<PersonRow>) => void }) {
  const linked = known.find((k) => k.id === row.existingId)
  const link = (person?: People[number]) => ({ existingId: person?.id ?? null, skills: row.skills.map((s) => savedLevel(s, person)) })
  return (
    <fieldset class={row.on ? 'person' : 'person off'}>
      <legend class="hidden">{row.name || t.add.addPerson}</legend>
      <label class="tick strong"><input type="checkbox" checked={row.on} onChange={(e) => change({ on: e.currentTarget.checked })} />{row.name || t.add.newPerson}</label>
      {row.on && <>
        <label class="field">{t.add.name}<input value={row.name} autocomplete="off" onInput={(e) => {
          const name = e.currentTarget.value
          change(sameName(name, row.name) ? { name } : { name, ...link(guessKnown(known, name, row.circle)) })
        }} /></label>
        {known.filter((k) => sameName(k.name, row.name)).map((k) => (
          <label class="tick" key={k.id}><input type="checkbox" checked={row.existingId === k.id} onChange={(e) => change(link(e.currentTarget.checked ? k : undefined))} />{t.add.samePerson(k.name, k.circle)}</label>
        ))}
        <label class="field">{t.add.role}<input value={row.role} onInput={(e) => change({ role: e.currentTarget.value })} /></label>
        {row.existingId === null && <div class="pair">
          <label class="field">{t.add.circle}<input value={row.circle} list="circles" onInput={(e) => change({ circle: e.currentTarget.value })} /></label>
          <label class="field">{t.add.relationship}
            <select value={row.relationshipType} onChange={(e) => change({ relationshipType: e.currentTarget.value as RelationshipType })}>
              {relationshipTypes.map((r) => <option key={r} value={r}>{t.relationship[r]}</option>)}
            </select>
          </label>
        </div>}
        <p class="label">{t.add.skills}</p>
        {row.skills.map((s, i) => {
          const set = (part: Partial<Ticked<SkillDraft>>) => change({ skills: replace(row.skills, i, part) })
          return (
            <div class={s.on ? 'skill' : 'skill off'} key={i}>
              <label class="box"><input type="checkbox" aria-label={t.add.keepSkill(s.label)} checked={s.on} onChange={(e) => set({ on: e.currentTarget.checked })} /></label>
              <input aria-label={t.add.skill} placeholder={t.add.skillExample} value={s.label} onInput={(e) => set(savedLevel({ ...s, label: e.currentTarget.value }, linked))} />
              <select aria-label={t.add.level(s.label)} value={s.level} onChange={(e) => set({ level: Number(e.currentTarget.value) as SkillDraft['level'] })}>
                {([1, 2, 3, 4] as const).map((n) => <option key={n} value={n}>{t.levels[n]}</option>)}
              </select>
              {s.example && <p class="soft">{s.example}</p>}
            </div>
          )
        })}
        <button type="button" class="quiet" onClick={() => change({ skills: [...row.skills, newSkill()] })}>{t.add.addSkill}</button>
        {row.contacts.map((c, i) => (
          <label class="tick" key={c.value}><input type="checkbox" checked onChange={() => change({ contacts: row.contacts.filter((_, n) => n !== i) })} />{t.contact[c.kind]}: {c.value}</label>
        ))}
      </>}
    </fieldset>
  )
}
