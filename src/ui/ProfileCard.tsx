import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { circlesOf, closenessOf, contactHref, findBridges, isDormant, listIntroductions, localDay, nameKey, tieRatings, tieSides, typesOf, type MapData, type PersonDetails, firstName } from '../data'
import { Face } from './face'
import { Info } from './Info'
import { t } from './strings'

/** The gold sentence for a bridge, only as far as the recorded links support it. */
export function bridgeLines(data: MapData, id: number, projectsShown = false) {
  const p = data.people.find((x) => x.id === id), keys = findBridges(data).get(id)
  if (!p || !keys) return []
  const name = (k: string) => data.people.find((x) => nameKey(x.circle) === k)?.circle ?? k
  return keys.map((k) => (projectsShown ? t.profile.bridgeCircles : t.profile.bridgeOnly)(p.circle, name(k)))
}

const KNOWS_SHOWN = 6

/** One person: the map's side panel and the full profile page show the same thing in the same order. */
export function ProfileCard({ details, names, bridge, heading: Heading = 'h2', head, extra, prepare, onPick, onAsk, onEdit, onTogether, onIntro, onWhatIf }: {
  details: PersonDetails; names: Map<number, string>; bridge: string[]; heading?: 'h1' | 'h2'; head?: ComponentChildren; extra?: ComponentChildren; prepare?: ComponentChildren
  onPick: (id: number) => void; onAsk: () => void; onEdit: () => void; onTogether: () => void; onIntro?: (id: number) => void; onWhatIf?: () => void
}) {
  const { person: p, skills, projects, knows } = details
  const [allKnows, setAllKnows] = useState(false)
  const [intros, setIntros] = useState<Awaited<ReturnType<typeof listIntroductions>>>([])
  useEffect(() => { listIntroductions(p.id).then(setIntros, () => setIntros([])) }, [p.id])
  const first = firstName(p.name)
  const phone = p.contacts.find((c) => c.kind === 'phone' && contactHref(c)), email = p.contacts.find((c) => c.kind === 'email' && contactHref(c))
  const ratings = tieRatings(p)
  const known = knows.filter((k) => names.has(k))
  return (
    <div class="profilecard" style={{ '--c': `var(--${p.relationshipType})` }}>
      <div class="head">
        <Face name={p.name} type={p.relationshipType} photo={p.photo} />
        <div class="who"><Heading>{p.name}</Heading><p class="soft">{typesOf(p).map((r) => t.relationship[r]).join(', ')}</p>{circlesOf(p).length > 0 && <p class="soft">{t.profile.circles(circlesOf(p).length, [p.circle, ...p.otherCircles ?? []].filter((c) => c.trim()).join(', '))}</p>}</div>
        {head}
      </div>
      {bridge.map((line) => <p class="goldline" key={line}>{line}<Info top terms={['bridge']} /></p>)}
      {onWhatIf && bridge.length > 0 && <button type="button" class="pill" onClick={onWhatIf}>{t.whatIf.button}</button>}

      <div class="buttons">
        <button type="button" class="pill main" onClick={onAsk}>{t.profile.ask(first)}</button>
        {phone && <a class="pill" href={contactHref(phone)!}>{t.profile.call}</a>}
        {email && <a class="pill" href={contactHref(email)!}>{t.profile.email}</a>}
      </div>
      {onIntro && intros.map(({ intro, other }) => <p class="introline" key={intro.id}>{t.intro.under(p.name, other.name)} <button type="button" class="pill" aria-label={t.intro.title(p.name, other.name)} onClick={() => onIntro(intro.id)}>{t.intro.open}</button></p>)}
      {prepare}

      <div class="bars" role="img" aria-label={[...tieSides.map((s) => t.person.rate(t.person.sides[s], ratings[s])), t.person.shape(closenessOf(p).toFixed(1))].join('. ')}>
        {tieSides.map((s) => <div key={s}><span>{t.person.sides[s]}</span><span class="bar" aria-hidden="true">{[1, 2, 3, 4, 5].map((n) => <i key={n} class={n <= ratings[s] ? 'on' : ''} />)}</span><span class="soft">{t.profile.of5(ratings[s])}</span></div>)}
      </div>
      <p class="soft small">{t.tie[p.tie]}<Info terms={[p.tie]} /> · {p.lastContact ? t.person.last(p.lastContact) : t.person.lastUnknown}</p>
      {isDormant(p) && <p class="flag">{t.person.dormant}<Info terms={['dormant']} /></p>}

      <h3>{t.profile.goodAt}</h3>
      {!skills.length && <p class="soft">{t.person.noSkills}</p>}
      {skills.map((s) => <div class="entry" key={s.label}><p>{s.label}<span class="soft">{t.levels[s.level]}</span></p>{s.example && <p class="soft">{s.example}</p>}</div>)}

      <h3>{t.person.projects}</h3>
      {!projects.length && <p class="soft">{t.person.noProjects}</p>}
      {projects.slice(0, 3).map((x) => <div class="entry" key={x.id}><p>{x.name}<span class="soft">{t.person.period(x.start, x.end)}</span></p></div>)}
      {!!projects.length && <button type="button" class="pill" onClick={onTogether}>{t.person.seeAll}</button>}

      {!!known.length && <>
        <h3>{t.profile.knows(known.length)}</h3>
        <p class="chips">
          {(allKnows ? known : known.slice(0, KNOWS_SHOWN)).map((k) => <button type="button" class="chip" key={k} onClick={() => onPick(k)}>{names.get(k)}</button>)}
          {!allKnows && known.length > KNOWS_SHOWN && <button type="button" class="chip soft" onClick={() => setAllKnows(true)}>{t.profile.more(known.length - KNOWS_SHOWN)}</button>}
        </p>
      </>}

      <details class="more">
        <summary>{t.profile.about(first)}</summary>
        <p class="soft">{[typesOf(p).map((r) => t.relationship[r]).join(', '), t.tie[p.tie], t.person.shape(closenessOf(p).toFixed(1))].join(' · ')}</p>
        <p class="soft">{t.often[p.contactFrequency]}.</p>
        {!!p.contacts.length && <ul class="contacts">{p.contacts.map((c, i) => {
          const href = contactHref(c), says = `${c.label || t.contact[c.kind]}: ${c.value}`
          return <li key={i}>{href ? <a href={href} {...(c.kind === 'link' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{says}</a> : says}</li>
        })}</ul>}
        {p.notes && <><h3>{t.person.notes}</h3><p class="notes">{p.notes}</p></>}
        {!!p.reach?.length && <><h3>{t.person.reach}</h3><ul class="tagline">{p.reach.map((x) => <li key={x}>{x}</li>)}</ul></>}
        {!!p.influence && <p>{t.person.rate(t.person.influence, p.influence)}<Info terms={['influence']} /></p>}
        {!!p.introduce?.length && <><h3>{t.person.introduce}</h3><ul class="tagline">{p.introduce.map((x) => <li key={x}>{x}</li>)}</ul></>}
        {p.need && <>
          <h3>{t.person.need}</h3>
          <p class="notes">{p.need}</p>
          {p.needDate && <p class="soft">{t.person.needSince(t.date(p.needDate))}</p>}
          {p.needDate && p.needDate <= sixMonthsAgo() && <p class="flag">{t.person.needOld} <button type="button" class="quiet" onClick={onEdit}>{t.person.needUpdate}</button></p>}
        </>}
        {extra}
        <p class="soft private">{t.person.visibility[p.visibility]}</p>
        <button type="button" class="pill" onClick={onEdit}>{t.person.editButton}</button>
      </details>
    </div>
  )
}

/** About 6 months back: an older "working on" note may be out of date. */
const sixMonthsAgo = () => { const d = new Date(); d.setDate(d.getDate() - 182); return localDay(d) }
