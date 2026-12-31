import { useEffect, useState } from 'preact/hooks'
import { deletePerson, getPerson, listPeople, loadMap, mergePeople, personKey, type PersonDetails } from '../data'
import { PersonForm } from './PersonForm'
import { Prepare } from './Prepare'
import { bridgeLines, ProfileCard } from './ProfileCard'
import { t } from './strings'

export function Profile({ id, edit, openPerson, openTogether, openIntro, onAsk, onDeleted, setDirty }: { id: number; edit?: boolean; openIntro: (id: number) => void; openPerson: (id: number) => void; openTogether: () => void; onAsk: () => void; onDeleted: () => void; setDirty: (dirty: boolean) => void }) {
  const [details, setDetails] = useState<PersonDetails | 'gone' | 'failed'>()
  const [names, setNames] = useState(new Map<number, string>())
  const [editing, setEditing] = useState(!!edit)
  const [bridge, setBridge] = useState<string[]>([])
  const [other, setOther] = useState('') // "This is the same person as…"
  const [merged, setMerged] = useState('')
  const load = async () => {
    const [d, people, map] = await Promise.all([getPerson(id), listPeople(), loadMap()])
    setDetails(d ?? 'gone'); setNames(new Map(people.map((p) => [p.id, p.name]))); setBridge(bridgeLines(map, id))
  }
  useEffect(() => { setEditing(!!edit); load().catch(() => setDetails('failed')) }, [id])
  useEffect(() => { window.scrollTo(0, 0) }, [editing, id])

  if (details === undefined) return null
  if (details === 'gone') return <p role="alert">{t.person.gone}</p>
  if (details === 'failed') return <p role="alert">{t.loadFailed}</p>
  const p = details.person

  if (editing) return (
    <>
      <h1>{t.person.edit(p.name)}</h1>
      <PersonForm details={details} setDirty={setDirty} onCancel={() => setEditing(false)} onSaved={async () => { await load().catch(() => setDetails('failed')); setEditing(false) }} />
      <button type="button" class="pill danger" onClick={async () => {
        if (!confirm(t.person.confirmDelete(p.name))) return
        try { await deletePerson(p.id); onDeleted() } catch { alert(t.data.failed) }
      }}>{t.person.delete}</button>
    </>
  )
  return (
    <section class="leaf profile">
      <ProfileCard heading="h1" details={details} names={names} bridge={bridge} onPick={openPerson} onAsk={onAsk} onEdit={() => setEditing(true)} onTogether={openTogether} onIntro={openIntro} prepare={<Prepare details={details} />} />
      {merged && <p role="status" class="message">{merged}</p>}
      {names.size > 1 && <details class="more same">
        <summary>{t.person.same}</summary>
        <p class="soft">{t.person.sameNote(p.name)}</p>
        <label class="field">{t.person.sameWho}
          <select value={other} onChange={(e) => setOther(e.currentTarget.value)}>
            <option value="">{t.task.pickNone}</option>
            {/* the same name first, such as with or without "Dr." */}
            {[...names].filter(([n]) => n !== p.id).sort(([, a], [, b]) => +(personKey(b) === personKey(p.name)) - +(personKey(a) === personKey(p.name)) || a.localeCompare(b)).map(([n, name]) => <option key={n} value={n}>{name}</option>)}
          </select>
        </label>
        <button type="button" class="pill" disabled={!other} onClick={async () => {
          const gone = Number(other), name = names.get(gone) ?? ''
          if (!confirm(t.person.confirmMerge(p.name, name))) return
          try { await mergePeople(p.id, gone); setOther(''); setMerged(t.person.mergedNote(name)); await load() } catch { alert(t.data.failed) }
        }}>{t.person.combine}</button>
      </details>}
    </section>
  )
}
