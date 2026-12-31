import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { AiError, MAX_TEXT, PdfError, projectPrompt, readList, readPdf, readProject, readProjectAnswer, removeContacts } from '../ai'
import { getSettings, listPeople, personKey, sampleOpen, listUsedSkills, relationshipTypes, sameName, saveProjects, type PersonDraft, type ProjectDraft, type RelationshipType, type SkillDraft } from '../data'
import { newSkill, replace, SkillRow, type Ticked } from './SkillRow'
import { ChatRoute } from './ChatRoute'
import { clearDraft, listOf, loadDraft, saveDraft } from './chatDraft'
import { Hint } from './Hint'
import { t } from './strings'

// Drafts on the confirm step: every item has a tick, and only ticked items are saved.
type PersonRow = Ticked<Omit<PersonDraft, 'skills'> & { skills: Ticked<SkillDraft>[]; open?: boolean /* folded to one line when read in */ }>
type ProjectRow = Ticked<Omit<ProjectDraft, 'people'> & { people: PersonRow[] }>
type People = Awaited<ReturnType<typeof listPeople>>

const newPerson = (): PersonRow => ({ on: true, open: true, existingId: null, name: '', circle: '', relationshipType: 'work', role: '', example: '', skills: [newSkill()], contacts: [] })

// A skill the person already has starts at the saved level, so saving never changes it by accident.
const savedLevel = (s: Ticked<SkillDraft>, person?: People[number]) => {
  const i = person?.skills.findIndex((label) => sameName(label, s.label)) ?? -1
  return i < 0 ? s : { ...s, level: person!.levels[i] }
}

export function AddProject({ onSaved, onSettings, setDirty }: { onSaved: (people: number, projects: string[], after: number) => void; onSettings: () => void; setDirty: (dirty: boolean) => void }) {
  const [draft] = useState(() => loadDraft('add'))
  const [sample, setSample] = useState(false)
  const [text, setText] = useState(typeof draft.text === 'string' ? draft.text : '')
  const [pasted, setPasted] = useState(typeof draft.pasted === 'string' ? draft.pasted : '')
  const [source, setSource] = useState<ProjectDraft['source']>(draft.source === 'uploaded' ? 'uploaded' : 'pasted')
  const [sendContacts, setSendContacts] = useState(false)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState<'' | 'pdf' | 'ai' | 'save'>('')
  const [rows, setRows] = useState<ProjectRow[] | null>(() => listOf<ProjectRow>(draft.rows, (p) => typeof p.name === 'string' && typeof p.start === 'string' && typeof p.end === 'string' && typeof p.description === 'string' &&
    !!listOf(p.people, (x) => typeof x.name === 'string' && typeof x.role === 'string' && typeof x.circle === 'string' && Array.isArray(x.contacts) && !!listOf(x.skills, (s) => typeof s.label === 'string' && [1, 2, 3, 4].includes(s.level as number)))))
  const [known, setKnown] = useState<People>([])
  const reading = useRef<AbortController | null>(null)
  const { apiKey, model } = getSettings()

  useEffect(() => { Promise.all([listPeople(), sampleOpen()]).then(([k, s]) => { setSample(s); setKnown(s ? [] : k) }, () => setProblem(t.loadFailed)); return () => reading.current?.abort() }, [])
  useEffect(() => { setDirty(!!rows || !!text.trim()); return () => setDirty(false) }, [rows, text])
  // Kept over a reload, such as when an iPhone reloads the page while the person is in their AI chat.
  useLayoutEffect(() => { if (rows || text.trim() || pasted.trim()) saveDraft('add', { text, pasted, source, rows }); else clearDraft() }, [rows, text, pasted, source])
  useLayoutEffect(() => clearDraft, []) // leaving the screen on purpose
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
      const found = await readProject({ apiKey, model }, { text, knownSkills: await listUsedSkills(), sendContacts }, stop.signal)
      if (stop.signal.aborted) return
      if (!found.length) setProblem(t.add.nothingFound)
      else show(found)
    } catch (e) {
      const why = e instanceof AiError ? e.problem : 'failed'
      if (why !== 'cancelled') setProblem(t.add.ai[why])
    }
    setBusy('')
  }
  function show(found: Awaited<ReturnType<typeof readProject>>, from = source, raw = text) {
    setRows(found.map((p) => ({ ...p, on: true, source: from, rawText: raw, people: p.people.map((x, n) => {
      // The same name twice in one project is two people, so only the first is matched to someone in the app.
      const same = p.people.findIndex((o) => personKey(o.name) === personKey(x.name)) === n ? guessKnown(known, x.name, x.circle) : undefined
      // Folded to one line, unless you must say whether it is someone already in the app.
      return { ...x, on: true, open: known.some((k) => personKey(k.name) === personKey(x.name)), existingId: same?.id ?? null, skills: x.skills.map((s) => savedLevel({ ...s, on: true }, same)) }
    }) })))
  }
  const asList = () => { const found = readList(text); if (!found) return setProblem(t.add.listFailed); setProblem(''); show([found], 'pasted', found.rawText) } // contacts are already out of rawText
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
    const after = Math.max(0, ...known.map((k) => k.id)) // people with a higher id are new on the map
    try { onSaved(await saveProjects(chosen), chosen.map((p) => p.name.trim()), after) } catch { setProblem(t.data.failed); setBusy('') }
  }

  if (rows) {
    const setProject = (i: number, part: Partial<ProjectRow>) => setRows(replace(rows, i, part))
    const typed = rows.every((r) => r.source === 'typed') // filled in by hand: nothing was found to check
    return (
      <>
        {!typed && <Hint key="check" id="check" />}
        {sample && <p class="soft">{t.first.note}</p>}
        <p class="soft">{typed ? t.add.fillHint : t.add.checkHint}</p>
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
  const chat = <ChatRoute main={!apiKey} pasted={pasted} setPasted={setPasted} contacts={contacts} disabled={!text.trim() || busy !== '' || text.length > MAX_TEXT}
    prompt={() => projectPrompt(text, [...new Set(known.flatMap((k) => k.skills))])} read={(answer) => { show(readProjectAnswer(answer)); setProblem('') }} />
  return (
    <>
    <Hint key="addProject" id="addProject" />
    {sample && <p class="soft">{t.first.note}</p>}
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
        <details class="more"><summary>{t.chat.orChat}</summary>{chat}</details>
      </> : <>
        <h3>{t.chat.title}</h3>
        {chat}
        <button type="button" class="quiet" onClick={onSettings}>{t.add.useKey}</button>
      </>}
      <h3>{t.add.orType}</h3>
      <p class="soft">{t.add.listHint}</p>
      <pre class="example">{t.add.listExample}</pre>
      <div class="buttons">
        <button type="button" class="pill" disabled={!text.trim() || busy !== ''} onClick={asList}>{t.add.readList}</button>
        <button type="button" class="pill" disabled={busy !== ''} onClick={typeIt}>{t.add.typeIt}</button>
      </div>
    </section>
    </>
  )
}

// Several people with this name: only the one from the same circle is a safe guess.
function guessKnown(known: People, name: string, circle: string) {
  const same = known.filter((k) => personKey(k.name) === personKey(name))
  return same.length === 1 ? same[0] : same.find((k) => circle.trim() && sameName(k.circle, circle))
}

function PersonFields({ row, known, change }: { row: PersonRow; known: People; change: (part: Partial<PersonRow>) => void }) {
  const linked = known.find((k) => k.id === row.existingId)
  const link = (person?: People[number]) => ({ existingId: person?.id ?? null, skills: row.skills.map((s) => savedLevel(s, person)) })
  if (!row.open) return ( // read in: one line, opened with Change
    <div class={row.on ? 'person folded' : 'person folded off'}>
      <label class="tick strong"><input type="checkbox" checked={row.on} onChange={(e) => change({ on: e.currentTarget.checked })} /><span>{row.name || t.add.newPerson}<span class="soft">{[row.circle, row.role].filter((x) => x.trim()).join(' · ')}</span></span></label>
      <button type="button" class="quiet" aria-label={t.add.changeFor(row.name)} onClick={() => change({ open: true })}>{t.add.change}</button>
    </div>
  )
  return (
    <fieldset class={row.on ? 'person' : 'person off'}>
      <legend class="hidden">{row.name || t.add.addPerson}</legend>
      <label class="tick strong"><input type="checkbox" checked={row.on} onChange={(e) => change({ on: e.currentTarget.checked })} />{row.name || t.add.newPerson}</label>
      {row.on && <>
        <label class="field">{t.add.name}<input value={row.name} autocomplete="off" onInput={(e) => {
          const name = e.currentTarget.value
          change(personKey(name) === personKey(row.name) ? { name } : { name, ...link(guessKnown(known, name, row.circle)) })
        }} /></label>
        {known.filter((k) => personKey(k.name) === personKey(row.name)).map((k) => (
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
        {row.existingId === null && !!Object.keys(row.tieSides ?? {}).length && <label class="tick"><input type="checkbox" checked={!!row.useSides} onChange={(e) => change({ useSides: e.currentTarget.checked })} />{t.add.useSides(Object.entries(row.tieSides!).map(([k, n]) => `${t.person.sides[k as 'time']} ${n}`).join(', '))}</label>}
        <p class="label">{t.add.skills}</p>
        {row.skills.map((s, i) => <SkillRow key={i} skill={s} known={[...new Set(known.flatMap((k) => k.skills))]} change={(part) => change({ skills: replace(row.skills, i, 'label' in part ? savedLevel({ ...s, ...part }, linked) : part) })} />)}
        <button type="button" class="quiet" onClick={() => change({ skills: [...row.skills, newSkill()] })}>{t.add.addSkill}</button>
        {row.contacts.map((c, i) => (
          <label class="tick" key={c.value}><input type="checkbox" checked onChange={() => change({ contacts: row.contacts.filter((_, n) => n !== i) })} />{t.contact[c.kind]}: {c.value}</label>
        ))}
      </>}
    </fieldset>
  )
}
