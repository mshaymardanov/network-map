import { useEffect, useRef, useState } from 'preact/hooks'
import { AiError, suggestSkills } from '../ai'
import { getSettings, listPeople, sampleOpen, listUsedSkills, localDay, relationshipTypes, sameName, savePerson, tieRatings, tieSides, type ContactDetail, type Person, type PersonDetails, type Rating, type RelationshipType } from '../data'
import { Face } from './face'
import { Info } from './Info'
import { shrinkPhoto } from './photo'
import { newSkill, replace, SkillRow } from './SkillRow'
import { t } from './strings'

/** Adds a person (with `skill` already filled in), or changes `details`. */
export function PersonForm({ details, skill, onSaved, onCancel, setDirty: tellDirty }: { details?: PersonDetails; skill?: string; onSaved: (id: number) => void; onCancel: () => void; setDirty: (dirty: boolean) => void }) {
  const [p, setP] = useState<Omit<Person, 'id' | 'supportTypes' | 'careerResources' | 'visibility'>>(() => {
    if (details) { const { id: _, supportTypes: _s, careerResources: _c, visibility: _v, ...rest } = details.person; return rest }
    return { name: '', circle: '', relationshipType: 'other', contactFrequency: 'rarely', lastContact: localDay(), tie: 'weak', contacts: [], notes: '' }
  })
  const [skills, setSkills] = useState(() => details ? details.skills.map((s) => ({ ...s, on: true })) : skill ? [{ ...newSkill(), label: skill }] : [])
  const [knows, setKnows] = useState(details?.knowsByHand ?? [])
  const [people, setPeople] = useState<Awaited<ReturnType<typeof listPeople>>>([])
  const [answer, setAnswer] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState<'' | 'ai' | 'save'>('')
  const [newCircle, setNewCircle] = useState('')
  const [reach, setReach] = useState(() => p.reach?.join(', ') ?? ''), [introduce, setIntroduce] = useState(() => p.introduce?.join(', ') ?? '')
  const tags = (text: string) => text.split(',').map((x) => x.trim()).filter(Boolean)
  const [photoProblem, setPhotoProblem] = useState('')
  const photoInput = useRef<HTMLInputElement>(null)
  const tieChosen = useRef(!!details), reading = useRef<AbortController | null>(null)
  const { apiKey, model } = getSettings()
  const dirty = useRef(false)
  const setDirty = (d: boolean) => { dirty.current = d; tellDirty(d) }
  const cancel = () => { if (dirty.current && !confirm(t.add.confirmLeave)) return; setDirty(false); onCancel() }

  const [sample, setSample] = useState(false)
  useEffect(() => { listPeople().then(setPeople, () => setProblem(t.loadFailed)); if (!details) sampleOpen().then(setSample, () => {}); return () => { reading.current?.abort(); setDirty(false) } }, [])
  const change = (part: Partial<typeof p>) => { setDirty(true); setProblem(''); setP((was) => ({ ...was, ...part })) }
  const changeSkills = (next: typeof skills) => { setDirty(true); setSkills(next) }
  const setContact = (i: number, part: Partial<ContactDetail>) => change({ contacts: replace(p.contacts, i, part) })

  async function suggest() {
    const stop = reading.current = new AbortController()
    setBusy('ai'); setProblem('')
    try {
      const found = await suggestSkills({ apiKey, model }, { text: answer, knownSkills: await listUsedSkills() }, stop.signal)
      if (stop.signal.aborted) return
      if (!found.length) setProblem(t.person.noSkillsFound)
      setSkills((was) => [...was.filter((s) => s.label.trim()), ...found.filter((f) => !was.some((s) => sameName(s.label, f.label))).map((f) => ({ ...f, on: true }))])
    } catch (e) {
      const why = e instanceof AiError ? e.problem : 'failed'
      if (stop.signal.aborted || why === 'cancelled') return
      setProblem(t.add.ai[why])
    }
    setBusy('')
  }
  async function save() {
    if (!p.name.trim()) return setProblem(t.person.needsName)
    if (p.lastContact > localDay()) return setProblem(t.person.future)
    if (skills.some((s) => s.on && !s.label.trim() && s.example.trim())) return setProblem(t.person.needsSkill)
    const same = people.find((o) => o.id !== details?.person.id && sameName(o.name, p.name))
    if (same && !(details && sameName(details.person.name, p.name)) && !confirm(t.person.confirmSame(same.name, same.circle))) return
    setBusy('save'); setProblem('')
    try { onSaved(await savePerson(details?.person.id ?? null, { ...p, tieSides: tieRatings(p), reach: tags(reach), introduce: tags(introduce), skills: skills.filter((s) => s.on), knowsByHand: knows })) } catch { setProblem(t.data.failed); setBusy('') }
  }

  const others = people.filter((o) => o.id !== details?.person.id)
  return (
    <>
      {sample && <p class="soft">{t.first.note}</p>}
      <section class="leaf">
        <datalist id="circles">{[...new Set(people.map((k) => k.circle).filter(Boolean))].map((c) => <option key={c} value={c} />)}</datalist>
        <label class="field">{t.add.name}<input value={p.name} autocomplete="off" onInput={(e) => change({ name: e.currentTarget.value })} /></label>
        <div class="photo-row" role="group" aria-label={t.person.photo}>
          <Face name={p.name} type={p.relationshipType} photo={p.photo} />
          <label class="pill file">{p.photo ? t.person.changePhoto : t.person.addPhoto}
            <input ref={photoInput} type="file" accept="image/*" onChange={async (e) => {
              const input = e.currentTarget, file = input.files?.[0]
              input.value = '' // the same picture can be picked again
              if (!file) return
              setPhotoProblem('')
              try { change({ photo: await shrinkPhoto(file) }) } catch { setPhotoProblem(t.person.photoFailed) }
            }} />
          </label>
          {p.photo && <button type="button" class="pill" onClick={() => { change({ photo: '' }); setPhotoProblem(''); photoInput.current?.focus() }}>{t.person.removePhoto}</button>}
        </div>
        {photoProblem && <p role="alert">{photoProblem}</p>}
        <p class="soft">{t.person.photoNote}</p>
        <div class="pair">
          <label class="field">{t.person.homeCircle}<input value={p.circle} list="circles" onInput={(e) => change({ circle: e.currentTarget.value })} /></label>
          <label class="field">{t.add.relationship}
            <select value={p.relationshipType} onChange={(e) => { const main = e.currentTarget.value as RelationshipType; change({ relationshipType: main, otherTypes: (p.otherTypes ?? []).filter((x) => x !== main) }) }}>
              {relationshipTypes.map((r) => <option key={r} value={r}>{t.relationship[r]}</option>)}
            </select>
          </label>
        </div>
        <div class="tags" role="group" aria-label={t.person.otherTypes}>
          <span>{t.person.otherTypes}</span>
          {relationshipTypes.filter((r) => r !== p.relationshipType).map((r) => {
            const on = !!p.otherTypes?.includes(r)
            return <button type="button" key={r} class="pill tag" aria-pressed={on} onClick={() => change({ otherTypes: on ? p.otherTypes!.filter((x) => x !== r) : [...p.otherTypes ?? [], r] })}><span class="dot" style={{ background: `var(--${r})` }} />{t.relationship[r]}</button>
          })}
        </div>
        <h3>{t.person.otherCircles}</h3>
        <ul class="chips">
          {(p.otherCircles ?? []).map((c) => (
            <li key={c} class="tagged">{c}
              <button type="button" class="quiet" aria-label={t.person.makeHome(c)} onClick={() => change({ circle: c, otherCircles: [...(p.otherCircles ?? []).filter((o) => o !== c), ...p.circle.trim() ? [p.circle.trim()] : []] })}>{t.person.home}</button>
              <button type="button" class="round" aria-label={t.person.remove(c)} onClick={() => change({ otherCircles: p.otherCircles!.filter((o) => o !== c) })}>✕</button>
            </li>
          ))}
        </ul>
        <div class="need">
          <input aria-label={t.person.newCircle} placeholder={t.person.newCircle} list="circles" value={newCircle} onInput={(e) => setNewCircle(e.currentTarget.value)} style={{ gridColumn: '1 / 3' }} />
        </div>
        <button type="button" class="quiet" disabled={!newCircle.trim()} onClick={() => {
          const c = newCircle.trim()
          if (!sameName(c, p.circle) && !(p.otherCircles ?? []).some((o) => sameName(o, c))) change({ otherCircles: [...p.otherCircles ?? [], c] })
          setNewCircle('')
        }}>{t.person.addCircle}</button>

        <h3>{t.add.skills}</h3>
        {apiKey ? <>
          <label class="field">{t.person.question}<textarea rows={3} value={answer} disabled={busy === 'ai'} placeholder={t.person.answerExample} onInput={(e) => { setDirty(true); setAnswer(e.currentTarget.value) }} /></label>
          <div class="buttons">
            {busy === 'ai'
              ? <><span role="status" class="reading">{t.add.reading}</span><button type="button" class="pill" onClick={() => { reading.current?.abort(); setBusy('') }}>{t.add.stop}</button></>
              : <button type="button" class="pill" disabled={!answer.trim() || busy !== ''} onClick={suggest}>{t.person.suggest}</button>}
          </div>
          <p class="soft">{t.person.notice}</p>
        </> : <><p>{t.person.question}</p><p class="soft">{t.person.noKey}</p></>}
        {skills.map((s, i) => <SkillRow key={i} skill={s} known={[...new Set(people.flatMap((k) => k.skills))]} change={(part) => changeSkills(replace(skills, i, part))} editExample />)}
        <button type="button" class="quiet" disabled={busy === 'ai'} onClick={() => changeSkills([...skills, newSkill()])}>{t.add.addSkill}</button>

        <h3>{t.person.contactTitle}</h3>
        <div class="pair">
          <label class="field">{t.person.often}
            <select value={p.contactFrequency} onChange={(e) => {
              const contactFrequency = e.currentTarget.value as Person['contactFrequency']
              // How often you talk suggests the time score, until the user sets it.
              change(tieChosen.current ? { contactFrequency } : { contactFrequency, tieSides: { ...tieRatings(p), time: ({ weekly: 5, monthly: 4, yearly: 2, rarely: 1 } as const)[contactFrequency] } })
            }}>
              {(['weekly', 'monthly', 'yearly', 'rarely'] as const).map((f) => <option key={f} value={f}>{t.often[f]}</option>)}
            </select>
          </label>
          <label class="field">{t.person.lastContact}<input type="date" max={localDay()} value={p.lastContact} onChange={(e) => change({ lastContact: e.currentTarget.value })} /></label>
        </div>

        <h3>{t.person.sidesTitle}</h3>
        <p class="soft">{t.person.sidesNote}</p>
        {tieSides.map((side) => <Scale key={side} label={t.person.sides[side]} info={side} value={tieRatings(p)[side]} set={(n) => { if (side === 'time') tieChosen.current = true; change({ tieSides: { ...tieRatings(p), [side]: n } }) }} />)}

        <details class="more">
          <summary>{t.person.more}</summary>
          <label class="field">{t.person.reach}<input value={reach} onInput={(e) => { setDirty(true); setReach(e.currentTarget.value) }} /></label>
          <p class="soft">{t.person.reachNote}</p>
          <Scale label={t.person.influence} info="influence" value={p.influence} set={(n) => change({ influence: n })} />
          <label class="field">{t.person.introduce}<input value={introduce} onInput={(e) => { setDirty(true); setIntroduce(e.currentTarget.value) }} /></label>
          <p class="soft">{t.person.introduceNote}</p>
          <label class="field">{t.person.need}<textarea rows={3} value={p.need ?? ''} placeholder={t.person.needHint} onInput={(e) => change({ need: e.currentTarget.value })} /></label>
          {p.needDate && <p class="soft">{t.person.needSince(t.date(p.needDate))}</p>}
        </details>

        <h3>{t.person.details}</h3>
        <p class="soft">{t.person.detailsNote}</p>
        {p.contacts.map((c, i) => (
          <div class="contact" key={i}>
            <select aria-label={t.person.kind} value={c.kind} onChange={(e) => setContact(i, { kind: e.currentTarget.value as ContactDetail['kind'], label: undefined })}>
              {(['phone', 'email', 'link'] as const).map((k) => <option key={k} value={k}>{t.contact[k]}</option>)}
            </select>
            <input aria-label={t.contact[c.kind]} inputMode={c.kind === 'phone' ? 'tel' : c.kind === 'email' ? 'email' : 'url'} autocapitalize="off" value={c.value} onInput={(e) => setContact(i, { value: e.currentTarget.value })} />
            <button type="button" class="round" aria-label={t.person.remove(c.value || t.contact[c.kind])} onClick={() => change({ contacts: p.contacts.filter((_, n) => n !== i) })}>✕</button>
          </div>
        ))}
        <button type="button" class="quiet" onClick={() => change({ contacts: [...p.contacts, { kind: 'phone', value: '' }] })}>{t.person.addContact}</button>

        {!!others.length && <>
          <h3>{t.person.knows}</h3>
          {knows.map((id) => {
            const name = people.find((o) => o.id === id)?.name ?? ''
            return <div class="row" key={id}>{name}<button type="button" class="round" aria-label={t.person.remove(name)} onClick={() => { setDirty(true); setKnows(knows.filter((k) => k !== id)) }}>✕</button></div>
          })}
          <label class="field">{t.person.addKnows}
            <select value="" onChange={(e) => { const id = Number(e.currentTarget.value); e.currentTarget.value = ''; if (id) { setDirty(true); setKnows([...knows, id]) } }}>
              <option value="">{t.person.choose}</option>
              {others.filter((o) => !knows.includes(o.id)).map((o) => <option key={o.id} value={o.id}>{o.circle ? `${o.name} (${o.circle})` : o.name}</option>)}
            </select>
          </label>
        </>}
        <label class="field">{t.person.notes}<textarea rows={3} value={p.notes} onInput={(e) => change({ notes: e.currentTarget.value })} /></label>
      </section>
      <p role="alert" class="message">{problem}</p>
      <div class="buttons">
        <button type="button" class="pill main" disabled={busy !== ''} onClick={save}>{t.add.save}</button>
        <button type="button" class="pill" onClick={cancel}>{t.cancel}</button>
      </div>
    </>
  )
}

/** A row of five buttons, 1 to 5, for one rating. */
function Scale({ label, info, value, set }: { label: string; info: 'time' | 'emotion' | 'trust' | 'help' | 'influence'; value?: Rating; set: (n: Rating) => void }) {
  return (
    <div class="scale">
      <span class="named">{label}<Info quiet terms={[info]} /></span>
      {/* Radio pattern: one Tab stop per row, arrow keys move and choose. */}
      <div role="radiogroup" aria-label={label} onKeyDown={(e) => {
        const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key]
        if (!step) return
        e.preventDefault()
        const n = Math.min(5, Math.max(1, (value ?? 0) + step)) as Rating
        set(n); (e.currentTarget.children[n - 1] as HTMLElement).focus()
      }}>
        {([1, 2, 3, 4, 5] as const).map((n) => <button type="button" key={n} role="radio" aria-checked={value === n} tabindex={value === n || (!value && n === 1) ? 0 : -1} aria-label={t.person.rate(label, n)} onClick={() => set(n)}>{n}</button>)}
      </div>
    </div>
  )
}
