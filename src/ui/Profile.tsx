import { useEffect, useState } from 'preact/hooks'
import { deletePerson, getPerson, listPeople, loadMap, type PersonDetails } from '../data'
import { PersonForm } from './PersonForm'
import { Prepare } from './Prepare'
import { bridgeLines, ProfileCard } from './ProfileCard'
import { t } from './strings'

export function Profile({ id, edit, openPerson, openTogether, openIntro, onAsk, onDeleted, setDirty }: { id: number; edit?: boolean; openIntro: (id: number) => void; openPerson: (id: number) => void; openTogether: () => void; onAsk: () => void; onDeleted: () => void; setDirty: (dirty: boolean) => void }) {
  const [details, setDetails] = useState<PersonDetails | 'gone' | 'failed'>()
  const [names, setNames] = useState(new Map<number, string>())
  const [editing, setEditing] = useState(!!edit)
  const [bridge, setBridge] = useState<string[]>([])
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
    </section>
  )
}
