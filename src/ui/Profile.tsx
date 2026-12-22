import { useEffect, useState } from 'preact/hooks'
import { closenessOf, contactHref, deletePerson, getPerson, isDormant, listPeople, localDay, tieRatings, tieSides, typesOf, type PersonDetails } from '../data'
import { Face } from './face'
import { Info } from './Info'
import { PersonForm } from './PersonForm'
import { t } from './strings'

export function Profile({ id, openPerson, openTogether, onDeleted, setDirty }: { id: number; openPerson: (id: number) => void; openTogether: () => void; onDeleted: () => void; setDirty: (dirty: boolean) => void }) {
  const [details, setDetails] = useState<PersonDetails | 'gone' | 'failed'>()
  const [names, setNames] = useState(new Map<number, string>())
  const [editing, setEditing] = useState(false)
  const load = async () => {
    const [d, people] = await Promise.all([getPerson(id), listPeople()])
    setDetails(d ?? 'gone'); setNames(new Map(people.map((p) => [p.id, p.name])))
  }
  useEffect(() => { setEditing(false); load().catch(() => setDetails('failed')) }, [id])
  useEffect(() => { window.scrollTo(0, 0) }, [editing, id])

  if (details === undefined) return null
  if (details === 'gone') return <p role="alert">{t.person.gone}</p>
  if (details === 'failed') return <p role="alert">{t.loadFailed}</p>
  const { person: p, skills, projects, knows } = details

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
    <section class="leaf profile" style={{ '--c': `var(--${p.relationshipType})` }}>
      <Face name={p.name} type={p.relationshipType} photo={p.photo} />
      <h1>{p.name}</h1>
      <p class="soft">{[p.circle, ...p.otherCircles ?? []].filter(Boolean).join(', ')}</p>
      <div class="shape" role="img" aria-label={[...tieSides.map((s) => t.person.rate(t.person.sides[s], tieRatings(p)[s])), t.person.shape(closenessOf(p).toFixed(1))].join('. ')}>
        {tieSides.map((s) => <div key={s}><span>{t.person.sides[s]}</span><i style={{ '--n': tieRatings(p)[s] }} /></div>)}
      </div>
      <p class="soft">{[typesOf(p).map((r) => t.relationship[r]).join(', '), t.tie[p.tie], t.person.shape(closenessOf(p).toFixed(1))].join(' · ')}<Info terms={[p.tie]} /></p>
      <p class="soft">{t.often[p.contactFrequency]}. {p.lastContact ? t.person.last(p.lastContact) : t.person.lastUnknown}</p>
      {isDormant(p) && <p class="flag">{t.person.dormant}<Info terms={['dormant']} /></p>}

      {!!p.contacts.length && <ul class="contacts">{p.contacts.map((c, i) => {
        const href = contactHref(c), says = `${c.label || t.contact[c.kind]}: ${c.value}`
        return <li key={i}>{href ? <a href={href} {...(c.kind === 'link' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{says}</a> : says}</li>
      })}</ul>}

      <h3>{t.add.skills}</h3>
      {!skills.length && <p class="soft">{t.person.noSkills}</p>}
      {skills.map((s) => (
        <div class="entry" key={s.label}>
          <p>{s.label}<span class="level" role="img" aria-label={t.levels[s.level]} title={t.levels[s.level]}>{'●'.repeat(s.level)}{'○'.repeat(4 - s.level)}</span></p>
          {s.example && <p class="soft">{s.example}</p>}
        </div>
      ))}

      <h3>{t.person.projects}</h3>
      {!projects.length && <p class="soft">{t.person.noProjects}</p>}
      {!!projects.length && <>
        <p class="soft">{t.person.projectCount(projects.length, projects[0].name)}</p>
        <button type="button" class="pill" onClick={openTogether}>{t.person.seeAll}</button>
      </>}

      {!!knows.length && <>
        <h3>{t.person.knows}</h3>
        <p class="names">{knows.map((k) => <button type="button" class="quiet" key={k} onClick={() => openPerson(k)}>{names.get(k)}</button>)}</p>
      </>}
      {p.notes && <><h3>{t.person.notes}</h3><p class="notes">{p.notes}</p></>}
      {(!!p.reach?.length || !!p.influence || !!p.introduce?.length || !!p.need) && (
        <details class="more">
          <summary>{t.person.more}</summary>
          {!!p.reach?.length && <><h3>{t.person.reach}</h3><ul class="tagline">{p.reach.map((x) => <li key={x}>{x}</li>)}</ul></>}
          {!!p.influence && <p>{t.person.rate(t.person.influence, p.influence)}<Info quiet terms={['influence']} /></p>}
          {!!p.introduce?.length && <><h3>{t.person.introduce}</h3><ul class="tagline">{p.introduce.map((x) => <li key={x}>{x}</li>)}</ul></>}
          {p.need && <>
            <h3>{t.person.need}</h3>
            <p class="notes">{p.need}</p>
            {p.needDate && <p class="soft">{t.person.needSince(t.date(p.needDate))}</p>}
            {p.needDate && p.needDate <= sixMonthsAgo() && <p class="flag">{t.person.needOld} <button type="button" class="quiet" onClick={() => setEditing(true)}>{t.person.needUpdate}</button></p>}
          </>}
        </details>
      )}
      <p class="soft private">{t.person.visibility[p.visibility]}</p>
      <button type="button" class="pill" onClick={() => setEditing(true)}>{t.person.editButton}</button>
    </section>
  )
}

/** About 6 months back: an older "working on" note may be out of date. */
const sixMonthsAgo = () => { const d = new Date(); d.setDate(d.getDate() - 182); return localDay(d) }
