import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { backupIsDue, circlesOf, findBridges, getNudge, getSettings, handleNudge, isDormant, listDueAsks, listPeople, loadMap, nameKey, relationshipTypes, renameCircle, setCircle, setRelationship, type MapData, type Person, type RelationshipType } from '../data'
import type { Screen } from './App'
import { drawMap, groupCircles, type Circle, type Selected } from './drawMap'
import { Face } from './face'
import { Info } from './Info'
import { saveBackup } from './saveBackup'
import { t } from './strings'

let askLater = false
let nudgeLater = false // "Later" on the nudge lasts until the app is opened again
let later = false // "Later" on the backup reminder lasts until the app is opened again

export function Home({ saved, selected, select, go, openPerson, openTask }: { saved: number; selected: Selected; select: (s: Selected) => void; go: (screen: Screen) => void; openPerson: (id: number) => void; openTask: (id: number) => void }) {
  const [data, setData] = useState<MapData>()
  const [skills, setSkills] = useState(new Map<number, string[]>())
  const [asked, setAsked] = useState<Awaited<ReturnType<typeof listDueAsks>>>([])
  const [failed, setFailed] = useState(false)
  const [nudge, setNudge] = useState<Awaited<ReturnType<typeof getNudge>>>(null)
  const [open, setOpen] = useState<'menu' | 'legend' | null>(null)
  const [, redraw] = useState(0)
  const [moved, setMoved] = useState<{ text: string; undo: () => void } | null>(null)
  const noted = useRef(false) // the map leaves room for the note
  noted.current = !!moved
  const [circlesOpen, setCirclesOpen] = useState({ open: 0, all: 0 }) // all stays 0 when the map is small enough to show everyone
  const refocus = useRef(false), middle = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), sheet = useRef<HTMLElement>(null), map = useRef<ReturnType<typeof drawMap> | null>(null)

  const load = async () => {
    const [m, people] = await Promise.all([loadMap(), listPeople()])
    setData(m); setSkills(new Map(people.map((p) => [p.id, p.skills])))
  }
  useEffect(() => { load().catch(() => setFailed(true)); listDueAsks().then(setAsked, () => {}); getNudge().then(setNudge, () => {}) }, [])

  const circles = useMemo(() => groupCircles(data?.people ?? []), [data])
  const bridges = useMemo(() => findBridges(data ?? { people: [], links: [] }), [data])
  const person = selected && 'person' in selected ? data?.people.find((p) => p.id === selected.person) : undefined
  const circle = selected && 'circle' in selected ? circles.get(selected.circle) : undefined
  const chosen: Selected = person || circle ? selected : null
  const members = circle ? data!.people.filter((p) => circlesOf(p).includes(circle.key)) : [] // also those whose home is another circle

  // Cards cover the bottom of a narrow screen and the right side of a wide one (see .sheet in styles.css).
  const covered = () => !sheet.current ? { bottom: noted.current ? 150 : 84, right: 0 } : innerWidth < 700 ? { bottom: sheet.current.offsetHeight + 24, right: 0 } : { bottom: 24, right: sheet.current.offsetWidth + 24 }
  const drop = useRef((_p: Person, _c: Circle) => {})
  drop.current = async (p, c) => {
    const from = p.circle, fromOthers = p.otherCircles ?? []
    tap.current(null) // an open card would cover the note with Undo
    if (!await change(() => setCircle(p.id, c.name))) return
    setMoved({ text: t.map.moved(p.name, c.name), undo: async () => { if (await change(() => setCircle(p.id, from, fromOthers))) { back.current = p.id; setMoved(null); setHold(false) } } }) // the note goes once the map shows them back
  }
  const [hold, setHold] = useState(false) // the note waits while Undo has focus or the pointer is on it
  useEffect(() => { if (!moved || hold) return; const hide = setTimeout(() => setMoved(null), 10_000); return () => clearTimeout(hide) }, [moved, hold])
  const back = useRef(0) // after Undo, focus goes to the person on the map
  const tap = useRef(select)
  tap.current = (s) => { setOpen(null); select(s) }
  useLayoutEffect(() => {
    setCirclesOpen({ open: 0, all: 0 })
    map.current = drawMap(svg.current!, data ?? { people: [], links: [] }, (s) => tap.current(s), chosen, covered(), (open, all) => setCirclesOpen({ open, all }), (p, c) => drop.current(p, c))
    if (back.current) { svg.current!.querySelector<SVGElement>(`[data-id="p${back.current}"]`)?.focus(); back.current = 0 }
    return () => map.current?.stop()
  }, [data])

  const change = async (what: () => Promise<unknown>) => { try { await what(); await load(); return true } catch { alert(t.data.failed); return false } }
  const rename = () => {
    const name = prompt(t.map.renameTo, circle!.name)?.trim()
    if (!name || name === circle!.name) return
    const other = circles.get(nameKey(name))
    if (other && other !== circle && !confirm(t.map.confirmMerge(other.name))) return
    change(async () => { await renameCircle(circle!.name, name); select({ circle: nameKey(name) }) })
  }
  const all = (on: boolean) => {
    if (chosen) tap.current(null) // nobody chosen stays hidden inside a closed circle
    map.current?.openAll(on)
    refocus.current = true // the pressed button may be gone
  }
  useLayoutEffect(() => { if (refocus.current) { refocus.current = false; middle.current?.querySelector('button')?.focus() } }, [circlesOpen])
  const backup = async () => { try { if (await saveBackup()) { later = true; redraw((n) => n + 1) } } catch { alert(t.data.failed) } }
  const remind = !open && !chosen && !moved && !later && backupIsDue(getSettings().lastBackup, saved)
  const checkBack = !open && !chosen && !moved && !remind && !askLater ? asked[0] : undefined
  const reconnect = !open && !chosen && !moved && !remind && !checkBack && !nudgeLater ? nudge : null
  const handled = async (gotInTouch: boolean) => { if (await change(() => handleNudge(reconnect!.nudge.id, gotInTouch))) setNudge(null) }
  useLayoutEffect(() => { map.current?.show(chosen, covered()) }, [person?.id, circle?.key, open, remind, checkBack, !!moved, !!reconnect])

  const card = (title: string, content: ComponentChildren, face?: ComponentChildren) => (
    <section class="sheet" ref={sheet} aria-label={title}>
      <div class="head">{face}<h2>{title}</h2><button type="button" class="round" aria-label={t.close} onClick={() => tap.current(null)}>✕</button></div>
      {content}
    </section>
  )
  const knows = person ? data!.links.filter((l) => l.includes(person.id)).length : 0
  const topSkills = () => {
    const count = new Map<string, number>()
    members.forEach((p) => skills.get(p.id)?.forEach((s) => count.set(s, (count.get(s) ?? 0) + 1)))
    return [...count].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([s]) => s).join(', ')
  }

  return (
    <main class="home">
      <div class="sky" aria-hidden="true" />
      <h1 class="hidden">{t.appName}</h1>
      {!!circlesOpen.all && !open && (
        <div class="corner middle" ref={middle}>
          {circlesOpen.open < circlesOpen.all && <button type="button" class="pill" onClick={() => all(true)}>{t.map.openAll}</button>}
          {!!circlesOpen.open && <button type="button" class="pill" onClick={() => all(false)}>{t.map.closeAll}</button>}
        </div>
      )}
      <svg ref={svg} class="map" role="group" aria-label={t.map.label} />
      {!!data?.people.length && <>
        <dl class="panel">
          <div><dt>{t.map.count.people}</dt><dd>{data.people.length}</dd></div>
          <div><dt>{t.map.count.circles}</dt><dd>{[...circles.values()].filter((c) => c.people.length > 1).length}</dd></div>
        </dl>
        <dl class="panel right">
          <div><dt>{t.map.count.bridges}<Info top quiet terms={['bridge']} /></dt><dd>{bridges.size}</dd></div>
        </dl>
      </>}
      {(data || failed) && <p class={failed || !data?.people.length ? 'soft hint' : 'hidden'} role="status">{failed ? t.loadFailed : data!.people.length ? t.map.saved(data!.people.length) : t.placeholder.map}</p>}
      <button type="button" class="pill round corner left" aria-label={t.map.legend} aria-expanded={open === 'legend'} onClick={() => { select(null); setOpen(open === 'legend' ? null : 'legend') }}>
        <svg width="20" height="20" aria-hidden="true"><circle cx="6" cy="6" r="4" fill="var(--work)" /><circle cx="15" cy="7" r="3.5" fill="var(--friends)" /><circle cx="10" cy="15" r="4" fill="var(--family)" /></svg>
      </button>
      <button type="button" class="pill round corner" aria-label={t.menu} aria-expanded={open === 'menu'} onClick={() => { select(null); setOpen(open === 'menu' ? null : 'menu') }}>
        <svg width="20" height="20" aria-hidden="true" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 5h14M3 10h14M3 15h14" /></svg>
      </button>

      <div role="status" class={moved ? 'toast' : 'hidden'} onFocusIn={() => setHold(true)} onFocusOut={() => setHold(false)} onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
        {moved && <><span>{moved.text}</span><button type="button" class="quiet" onClick={moved.undo}>{t.map.undo}</button></>}
      </div>
      {open === 'menu' && (
        <nav class="sheet menu" aria-label={t.menu} ref={sheet}>
          {(['tasks', 'people', 'settings'] as const).map((id) => <button type="button" key={id} onClick={() => go(id)}>{t.screens[id]}</button>)}
          <button type="button" class="soft" onClick={() => setOpen(null)}>{t.close}</button>
        </nav>
      )}
      {open === 'legend' && card(t.map.legend, <>
        <ul class="key small">{relationshipTypes.map((r) => <li key={r}><span class="dot" style={{ background: `var(--${r})` }} />{t.relationship[r]}</li>)}</ul>
        <ul class="key wide">
          {(['know', 'bridge'] as const).map((k) => <li key={k}><svg width="34" height="12" aria-hidden="true"><path class={`wire ${k}`} d="M2,6H32" /></svg>{t.map.lines[k]}{k === 'bridge' && <Info top terms={[k]} />}</li>)}
        </ul>
        <p class="small">{t.map.closeness}<Info top terms={['strong', 'weak', 'dormant']} /> {t.map.yourLines}</p>
        <p class="soft small">{t.map.sizes}</p>
      </>)}
      {!open && person && card(person.name, <>
        {bridges.has(person.id) && <p>{t.map.bridge(person.name, [person.circle, ...bridges.get(person.id)!.map((k) => circles.get(k)?.name ?? person.otherCircles?.find((c) => nameKey(c) === k) ?? k)])}<Info top terms={['bridge']} /></p>}
        <p class="soft">{[[person.circle, ...person.otherCircles ?? []].filter(Boolean).join(', '), t.tie[person.tie], t.map.knows(knows)].filter(Boolean).join(' · ')}<Info top terms={[person.tie]} /></p>
        {isDormant(person) && <p>{t.person.dormant}<Info top terms={['dormant']} /></p>}
        {!!skills.get(person.id)?.length && <p>{skills.get(person.id)!.slice(0, 4).join(', ')}</p>}
        <label class="row plain">{t.add.relationship}
          <select value={person.relationshipType} onChange={async (e) => {
            const list = e.currentTarget, type = list.value as RelationshipType
            if (!await change(() => setRelationship(person.id, type))) list.value = person.relationshipType
          }}>
            {relationshipTypes.map((r) => <option key={r} value={r}>{t.relationship[r]}</option>)}
          </select>
        </label>
        <button type="button" class="pill main full" onClick={() => openPerson(person.id)}>{t.map.openPerson}</button>
      </>, <Face name={person.name} type={person.relationshipType} photo={person.photo} />)}
      {!open && circle && card(circle.name, <>
        <p class="soft">{t.map.people(members.length)}</p>
        {topSkills() && <p>{t.map.goodAt(topSkills())}</p>}
        <div class="buttons">
          <button type="button" class="pill" onClick={rename}>{t.map.rename}</button>
          {!!circlesOpen.all && <button type="button" class="pill" onClick={() => { tap.current(null); map.current?.close(circle.key) }}>{t.map.closeCircle}</button>}
        </div>
      </>)}
      {remind && (
        <section class="sheet" aria-label={t.reminder.title} ref={sheet}>
          <h2>{t.reminder.title}</h2>
          <p class="soft">{t.reminder.text}</p>
          <div class="buttons">
            <button type="button" class="pill main" onClick={backup}>{t.reminder.save}</button>
            <button type="button" class="pill" onClick={() => { later = true; redraw((n) => n + 1) }}>{t.reminder.later}</button>
          </div>
        </section>
      )}
      {checkBack && (
        <section class="sheet" aria-label={t.check.due(checkBack.name)} ref={sheet}>
          <h2>{t.check.due(checkBack.name)}</h2>
          <p class="soft">{t.check.dueText}</p>
          <div class="buttons">
            <button type="button" class="pill main" onClick={() => openTask(checkBack.taskId)}>{t.check.tell}</button>
            <button type="button" class="pill" onClick={() => { askLater = true; redraw((n) => n + 1) }}>{t.reminder.later}</button>
          </div>
        </section>
      )}
      {reconnect && (() => {
        const [a, b] = reconnect.people, intro = reconnect.nudge.type === 'introduce', title = intro ? t.nudge.introTitle(a.name, b.name) : t.nudge.title(a.name)
        const r = reconnect.reason
        return <section class="sheet" aria-label={title} ref={sheet}>
          <div class="head"><Face name={a.name} type={a.relationshipType} photo={a.photo} />{intro && <Face name={b.name} type={b.relationshipType} photo={b.photo} />}<h2>{title}</h2></div>
          <p class="soft">{intro ? t.nudge.introNote : t.person.last(a.lastContact)}</p>
          <p>{r === 'helps' || r === 'field' ? t.nudge.reason[r](reconnect.people, reconnect.detail) : r === 'need' || r === 'reach' || r === 'introduce' ? t.nudge.reason[r](a) : t.nudge.reason.time()}</p>
          <div class="buttons">
            <button type="button" class="pill main" onClick={() => handled(true)}>{intro ? t.nudge.introduced : t.nudge.done}</button>
            <button type="button" class="pill" onClick={() => handled(false)}>{t.nudge.notNow}</button>
            {!intro && <button type="button" class="pill" onClick={() => openPerson(a.id)}>{t.nudge.open}</button>}
            <button type="button" class="soft" onClick={() => { nudgeLater = true; redraw((n) => n + 1) }}>{t.reminder.later}</button>
          </div>
        </section>
      })()}
      {!open && !chosen && !remind && !checkBack && !reconnect && (
        <div class="actions">
          <button type="button" class="pill main" onClick={() => go('add')}>{t.actions.addProject}</button>
          <button type="button" class="pill" onClick={() => go('newTask')}>{t.actions.getHelp}</button>
        </div>
      )}
    </main>
  )
}
