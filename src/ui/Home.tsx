import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { getTask, timeline, projectGroups, type Project, type TaskDetails, answerPair, listPairQuestions, type PairQuestion, getInsight, closeInsight, type Insight, startIntroduction, backupIsDue, getGuide, hintDone, saveGuide, triedOut, type HintId, type TryId, fillIfEmpty, removeSample, sampleData, sampleOpen, circlesOf, findBridges, whatIfLost, reviewIsDue, reviewList, reviewLater, getNudge, getPerson, getSettings, saveSettings, handleNudge, listDueAsks, listPeople, loadMap, nameKey, relationshipTypes, renameCircle, setCircle, setRelationship, type MapData, type Person, type PersonDetails, type RelationshipType, firstName } from '../data'
import type { Screen } from './App'
import { currentView, drawMap, groupCircles, type ByProject, type Circle, type Selected, type View } from './drawMap'
import { Face } from './face'
import { Hint } from './Hint'
import { Info } from './Info'
import { bridgeLines, ProfileCard } from './ProfileCard'
import { saveBackup } from './saveBackup'
import { t } from './strings'
import { TaskOnMap, taskLight } from './TaskOnMap'

let askLater = false
let nudgeLater = false // "Later" on the nudge lasts until the app is opened again
let later = false // after a backup, or if "Later" could not be saved: no reminder until the app is opened again

export function Home({ arrived, refresh, saved, selected, select, go, openPerson, askPerson, openTask, taskId = 0, askFor, closeTask, openIntro }: { openIntro: (id: number) => void; taskId?: number; askFor?: (personId: number, skillId: number) => void; closeTask?: () => void; arrived: { text: string; after: number } | null; refresh: () => void; saved: number; selected: Selected; select: (s: Selected) => void; go: (screen: Screen) => void; openPerson: (id: number, edit?: boolean) => void; askPerson: (id: number) => void; openTask: (id: number) => void }) {
  const [data, setData] = useState<MapData>()
  const [skills, setSkills] = useState(new Map<number, string[]>())
  const [asked, setAsked] = useState<Awaited<ReturnType<typeof listDueAsks>>>([])
  const [failed, setFailed] = useState(false)
  const [sample, setSample] = useState(false) // the made-up network is open
  const [tried, setTried] = useState(() => getGuide().tried) // the sample's three things to try
  const [listClosed, setListClosed] = useState(() => getGuide().checklistClosed)
  const [listOpen, setListOpen] = useState(false) // folded at first: open, it would cover part of the map
  const tryOut = (id: TryId) => { triedOut(id); setTried(getGuide().tried) }
  const [nudge, setNudge] = useState<Awaited<ReturnType<typeof getNudge>>>(null)
  const [groups, setGroups] = useState<Awaited<ReturnType<typeof projectGroups>>>()
  const [groupBy, setGroupBy] = useState(getSettings().mapGroup)
  const [reviewDue, setReviewDue] = useState(false)
  const [open, setOpen] = useState<'menu' | 'legend' | null>(null)
  const [, redraw] = useState(0)
  const [moved, setMoved] = useState<{ text: string; undo?: () => void } | null>(arrived && { text: arrived.text })
  const noted = useRef(false) // the map leaves room for the note
  noted.current = !!moved
  const [mapView, setMapView] = useState<View>(currentView())
  const svg = useRef<SVGSVGElement>(null), sheet = useRef<HTMLElement>(null), map = useRef<ReturnType<typeof drawMap> | null>(null)

  const load = async () => {
    const [m, people, s, pg] = await Promise.all([loadMap(), listPeople(), sampleOpen(), projectGroups()])
    setGroups(pg)
    setSample(s); setData(m); setSkills(new Map(people.map((p) => [p.id, p.skills])))
    setReviewDue(!s && reviewIsDue(m.people)) // not for the made-up sample
  }
  useEffect(() => { // the insight first, so the map is drawn once with room for it and does not jump
    (getSettings().insightsOff ? Promise.resolve(null) : getInsight().catch(() => null)).then((i) => { setInsight(i); return load() }).catch(() => setFailed(true))
    listDueAsks().then(setAsked, () => {}); getNudge().then(setNudge, () => {})
  }, [])
  const [insight, setInsight] = useState<Insight | null>(null)
  // "Do they know each other?", from the menu. Stage 2.3's insight line will offer it too.
  const [pairs, setPairs] = useState<{ list: PairQuestion[]; at: number; yes: number; why?: string } | null>(null) // why: from an introduction, the skill they share
  const [travel, setTravel] = useState<(Awaited<ReturnType<typeof timeline>> & { at: number }) | null>(null)
  const startTravel = () => timeline().then((tl) => tl.steps.length ? setTravel({ ...tl, at: tl.steps.length - 1 }) : setMoved({ text: t.travel.none }), () => setFailed(true))
  const askPairs = async () => { const list = await listPairQuestions().catch(() => []); if (list.length) setPairs({ list, at: 0, yes: 0 }); else setMoved({ text: t.pairs.none }) }

  const bridges = useMemo(() => findBridges(data ?? { people: [], links: [] }), [data])
  // Grouped by project: each person in the latest project you shared, with their other projects; nothing stored but the choice.
  const view = useMemo<{ data: MapData; byProject?: ByProject; projects?: Map<number, Project[]> } | undefined>(() => {
    if (!data || groupBy !== 'projects' || !groups) return data && { data }
    const names = new Map<number | 'earlier', string>([['earlier', t.map.earlier]])
    for (const p of groups.circles) { const year = (p.start || p.end).slice(0, 4); const same = [...names.values()].filter((n) => nameKey(n) === nameKey(p.name) || nameKey(n).startsWith(`${nameKey(p.name)} (`)).length; names.set(p.id, same ? `${p.name} (${year && ![...names.values()].includes(`${p.name} (${year})`) ? year : same + 1})` : p.name) } // undated or same year: a plain count, never an internal number
    const people = data.people.map((p) => { const g = groups.people.get(p.id); return { ...p, circle: g ? names.get(g.home)! : '', otherCircles: g ? g.others.map((o) => names.get(o)!) : [] } })
    return { data: { ...data, people }, projects: new Map([...groups.people].map(([id, g]) => [id, g.projects])),
      byProject: { count: new Map([...groups.people].map(([id, g]) => [id, g.count])), named: groups.named, bridges } }
  }, [data, groups, groupBy, bridges])
  const circles = useMemo(() => groupCircles(view?.data.people ?? [], !!view?.byProject), [view])
  const person = selected && 'person' in selected ? data?.people.find((p) => p.id === selected.person) : undefined
  const circle = selected && 'circle' in selected ? circles.get(selected.circle) : undefined
  const group = selected && 'people' in selected ? selected : undefined // a project shown on the map
  // A task on the map: its helpers light up whenever nothing else is chosen.
  const [task, setTask] = useState<TaskDetails>()
  const [only, setOnly] = useState<number | null>(null)
  const [folded, setFolded] = useState(false)
  useEffect(() => { if (taskId) getTask(taskId).then((d) => d ? setTask(d) : closeTask?.(), () => setFailed(true)); else setTask(undefined) }, [taskId, data])
  const taskSel = useMemo(() => (task && taskId ? taskLight(task, only) : null), [task, taskId, only])
  const base: Selected = person || circle || group ? selected : taskSel
  const [details, setDetails] = useState<PersonDetails>()
  const names = useMemo(() => new Map((data?.people ?? []).map((p) => [p.id, p.name])), [data])
  useEffect(() => { if (person) getPerson(person.id).then(setDetails, () => setFailed(true)) }, [person?.id, data])
  useEffect(() => {
    if (!person) return
    tryOut('profile')
    if (bridges.has(person.id)) { tryOut('bridge'); hintDone('bridge') } // a gold ring was tapped: no hint needed
  }, [person?.id])
  const members = circle ? view!.data.people.filter((p) => circlesOf(p).includes(circle.key)) : [] // also those whose home is another circle

  // Cards cover the bottom of a narrow screen and the right side of a wide one (see .sheet in styles.css).
  useLayoutEffect(() => { // the line goes under the counts and the sample bar, whatever their height (the checklist opens and closes)
    const place = () => { const el = document.querySelector<HTMLElement>('.home .insight'); if (el) el.style.top = `${Math.max(0, ...[...document.querySelectorAll('.home .panel, .home .samplebar')].map((e) => e.getBoundingClientRect().bottom)) + 8}px` }
    place()
    const seen = new ResizeObserver(place), bar = document.querySelector('.home .samplebar')
    if (bar) seen.observe(bar)
    addEventListener('resize', place)
    return () => { seen.disconnect(); removeEventListener('resize', place) }
  })
  const covered = () => ({ top: Math.max(56, ...[...document.querySelectorAll('.home .corner, .home .panel, .home .samplebar, .home .insight')].map((e) => e.getBoundingClientRect().bottom)) + 8, ...!sheet.current ? { bottom: (noted.current ? 66 : 0) + Math.max(84, innerHeight - Math.min(...[...document.querySelectorAll('.home .actions, .home .tip')].map((e) => e.getBoundingClientRect().top), innerHeight) + 8), right: 0 } : innerWidth < 700 ? { bottom: sheet.current.offsetHeight + 24, right: 0 } : { bottom: 24, right: sheet.current.offsetWidth + 24 } })
  const drop = useRef((_p: Person, _c: Circle) => {})
  drop.current = async (p, c) => {
    const from = p.circle, fromOthers = p.otherCircles ?? []
    tap.current(null) // an open card would cover the note with Undo
    hintDone('drag')
    if (!await change(() => setCircle(p.id, c.name))) return
    setMoved({ text: t.map.moved(p.name, c.name), undo: async () => { if (await change(() => setCircle(p.id, from, fromOthers))) { back.current = p.id; setMoved(null); setHold(false) } } }) // the note goes once the map shows them back
  }
  const [hold, setHold] = useState(false) // the note waits while Undo has focus or the pointer is on it
  useEffect(() => { if (!moved || hold) return; const hide = setTimeout(() => setMoved(null), 10_000); return () => clearTimeout(hide) }, [moved, hold])
  const welcomed = useRef(false)
  const back = useRef(0) // after Undo, focus goes to the person on the map
  const tap = useRef(select)
  tap.current = (s) => { setOpen(null); select(s) }
  useLayoutEffect(() => {
    map.current = drawMap(svg.current!, view?.data ?? { people: [], links: [] }, (s) => tap.current(s), chosen, covered(), setMapView, (p, c) => drop.current(p, c), view?.byProject)
    if (arrived && data && !welcomed.current) { // the people just added appear one by one
      welcomed.current = true
      data.people.filter((p) => p.id > arrived.after).forEach((p, i) => {
        const el = svg.current!.querySelector<SVGElement>(`[data-id="p${p.id}"]`)
        el?.classList.add('arrive'); el?.style.setProperty('--d', `${Math.min(i, 20) * 140}ms`)
      })
    }
    if (back.current) { svg.current!.querySelector<SVGElement>(`[data-id="p${back.current}"]`)?.focus(); back.current = 0 }
    return () => map.current?.stop()
  }, [view])

  const change = async (what: () => Promise<unknown>) => { try { await what(); await load(); return true } catch { alert(t.data.failed); return false } }
  const rename = () => {
    const name = prompt(t.map.renameTo, circle!.name)?.trim()
    if (!name || name === circle!.name) return
    const other = circles.get(nameKey(name))
    if (other && other !== circle && !confirm(t.map.confirmMerge(other.name))) return
    change(async () => { await renameCircle(circle!.name, name); select({ circle: nameKey(name) }) })
  }
  const switchTo = (v: View) => { setMapView(v); map.current?.setView(v) }
  const groupTo = (g: typeof groupBy) => { saveSettings({ mapGroup: g }); map.current?.setView('circles'); setGroupBy(g); setMapView('circles') } // the map is drawn again, zoomed out
  const backup = async () => { try { if (await saveBackup()) { later = true; redraw((n) => n + 1) } } catch { alert(t.data.failed) } }
  const remind = !!data && !open && !base && !moved && !later && !sample && backupIsDue(getSettings().lastBackup, saved, Date.now(), getSettings().backupLater)
  const checkBack = !open && !base && !moved && !remind && !askLater ? asked[0] : undefined
  const reconnect = !open && !base && !moved && !remind && !checkBack && !nudgeLater ? nudge : null
  // One map hint at a time, the first that fits and is not done, only when nothing else is on the map. None in the sample: it has its own checklist.
  const drawn = [...circles.values()].filter((c) => view?.byProject || c.people.length > 1).length
  const question = !open && !base && !remind && !checkBack && !reconnect && data ? pairs?.list[pairs.at] : undefined
  const step = !open && !base && !question && !remind && !checkBack && !reconnect && data ? travel?.steps[travel.at] : undefined
  const reviewCard = reviewDue && data && !open && !base && !question && !step && !moved && !remind && !checkBack && !reconnect ? reviewList(data.people, undefined, Infinity).length : 0 // every three months, after the other cards
  const chosen: Selected = base ?? (question ? { people: [question.a.id, question.b.id], label: t.pairs.title(question.a.name, question.b.name) } : step ? { people: step.people, label: t.travel.title, wide: true } : null)
  // They do not know each other: ask each of them first, on the introduction screen.
  const introduce = (a: number, b: number, why: string) => startIntroduction(a, b, why).then(openIntro, () => setFailed(true))
  const answer = async (a: 'yes' | 'no' | 'unsure') => {
    if (!await change(() => answerPair(question!.a.id, question!.b.id, a))) return
    const next = { ...pairs!, at: pairs!.at + 1, yes: pairs!.yes + (a === 'yes' ? 1 : 0) }
    setPairs(next.at < next.list.length ? next : null)
    if (next.at >= next.list.length) setMoved({ text: t.pairs.thanks(next.yes) })
  }
  const hint = !data?.people.length || open || chosen || remind || checkBack || reconnect || reviewCard || moved || sample ? undefined
    : ([['bridge', bridges.size > 0], ['drag', drawn >= 2 && !view?.byProject], ['knows', data.people.length >= 10 && !data.links.length], ['backup', !getSettings().lastBackup]] as [HintId, boolean][])
      .find(([id, fits]) => fits && !getGuide().hints.includes(id))?.[0]
  const handled = async (gotInTouch: boolean) => { if (await change(() => handleNudge(reconnect!.nudge.id, gotInTouch))) setNudge(null) }
  const shown = useRef(chosen); shown.current = chosen
  useEffect(() => { // a turned phone moves the cards (bottom ↔ right): measure again once they have moved
    let f = 0
    const again = () => { cancelAnimationFrame(f); f = requestAnimationFrame(() => map.current?.show(shown.current, covered())) }
    addEventListener('resize', again)
    return () => { removeEventListener('resize', again); cancelAnimationFrame(f) }
  }, [])
  useLayoutEffect(() => { map.current?.show(chosen, covered()) }, [person?.id, details?.person.id, circle?.key, group, taskSel, folded, question, step, !!insight, open, remind, checkBack, !!moved, !!reconnect, reviewCard, hint])

  useEffect(() => { if (group?.whatIf) (document.querySelector<HTMLElement>('.sheet .buttons button') ?? document.querySelector<HTMLElement>('.sheet .round'))?.focus() }, [group]) // the button pressed is gone: keep the place for keyboard users
  const whatIf = (id: number) => {
    const w = data && whatIfLost(data, id), p = data?.people.find((x) => x.id === id)
    if (!w || !p) return
    const first = firstName(p.name)
    tap.current({ people: w.people, label: t.whatIf.title(first), whatIf: { lines: [t.whatIf.apart(first, w.home, w.others.join(' or ')), ...w.step ? [t.whatIf.step(w.step.name, w.step.circle, first)] : []], open: w.step ?? undefined } })
  }
  const card = (title: string, content: ComponentChildren, face?: ComponentChildren) => (
    <section class="sheet" ref={sheet} aria-label={title}>
      <div class="head">{face}<h2>{title}</h2><button type="button" class="round" aria-label={t.close} onClick={() => tap.current(null)}>✕</button></div>
      {content}
    </section>
  )
  const key = <>
    <ul class="key small">
      {relationshipTypes.map((r) => <li key={r}><span class="dot" style={{ background: `var(--${r})` }} />{t.relationship[r]}</li>)}
      <li><span class="dot sleep" />{t.map.notInTouch}</li>
    </ul>
    <button type="button" class="soft small" aria-expanded={open === 'legend'} onClick={() => { select(null); setOpen('legend') }}>{t.map.legend}</button>
  </>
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
      {!!data?.people.length && !open && (
        <div class="corner middle switch" role="group" aria-label={t.map.viewLabel}>
          {(['circles', 'projects'] as const).map((g) => <button type="button" key={g} aria-pressed={mapView === 'circles' && groupBy === g} onClick={() => groupBy === g ? switchTo('circles') : groupTo(g)}>{t.map.views[g]}</button>)}
          <button type="button" aria-pressed={mapView === 'people'} onClick={() => switchTo('people')}>{t.map.views.people}</button>
        </div>
      )}
      {insight && data && !view?.byProject && !open && !chosen && !remind && !checkBack && !reconnect && !reviewCard && !moved && !(hint && !getGuide().hintsOff) && (() => { // one thing at a time, hints first; before the map so Tab reaches it early
        const i = insight, text = i.kind === 'link' ? t.insight.link(i.person.name, i.from, i.to) : i.kind === 'quiet' ? t.insight.quiet(i.circle, i.quiet, i.of) : i.kind === 'introduce' ? t.insight.introduce(i.a.name, i.b.name, i.skill) : t.insight.ask(i.unlinked, i.of)
        const show = () => {
          if (i.kind === 'ask') askPairs()
          else if (i.kind === 'introduce') setPairs({ list: [{ a: i.a, b: i.b, circles: [i.a.circle, i.b.circle] }], at: 0, yes: 0, why: i.skill })
          else tap.current({ people: i.people, label: text })
        }
        return <div class="insight" role="region" aria-label={t.insight.label}>
          <button type="button" class="line" onClick={show}>{text}</button>
          <button type="button" class="round" aria-label={t.insight.close} onClick={() => { closeInsight(); setInsight(null) }}>✕</button>
        </div>
      })()}
      <svg ref={svg} class="map" role="group" aria-label={t.map.label} />
      {!!data?.people.length && <>
        <p class="panel">
          <span><b>{data.people.length}</b> {t.map.count.people(data.people.length)}</span>
          {drawn > 0 && <span><b>{drawn}</b> {groupBy === 'projects' && view?.byProject ? t.map.count.projects(drawn) : t.map.count.circles(drawn)}</span>}
          <span class="gold"><b>{bridges.size}</b> {t.map.count.bridges(bridges.size)}<Info top terms={['bridge']} /></span>
        </p>
        {!open && !chosen && <div class="keycorner">{key}</div>}
      </>}
      {sample && !open && (
        <div class="samplebar" role="status">
          <span class="long">{t.first.banner}</span><span class="short">{t.first.bannerShort}</span>
          <button type="button" class="pill" onClick={() => { tap.current(null); setFailed(false); removeSample().then(load).then(refresh).catch(() => setFailed(true)) }}>{t.first.remove}</button>
          {!listClosed && (
          <div class="checklist">
            <button type="button" class="round" aria-label={t.tryOut.close} onClick={() => { saveGuide({ checklistClosed: true }); setListClosed(true) }}>✕</button>
            <details open={listOpen} onToggle={(e) => setListOpen(e.currentTarget.open)}>
              <summary>{t.tryOut.title(tried.length)}</summary>
              <ul>{(['bridge', 'task', 'profile'] as const).map((id) => <li key={id} class={tried.includes(id) ? 'done' : ''}>{t.tryOut[id]}{tried.includes(id) && <span class="hidden">: {t.tryOut.done}</span>}</li>)}</ul>
            </details>
          </div>
          )}
        </div>
      )}
      {hint && <Hint key={hint} id={hint} float />}
      {(data || failed) && <p class={failed || (!data?.people.length && !taskSel) ? 'soft hint' : 'hidden'} role="status">{failed ? t.loadFailed : data!.people.length ? t.map.saved(data!.people.length) : t.placeholder.map}</p>}
      <button type="button" class="pill round corner" aria-label={t.menu} aria-expanded={open === 'menu'} onClick={() => { select(null); setOpen(open === 'menu' ? null : 'menu') }}>
        <svg width="20" height="20" aria-hidden="true" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 5h14M3 10h14M3 15h14" /></svg>
      </button>

      <div role="status" class={moved ? 'toast' : 'hidden'} onFocusIn={() => setHold(true)} onFocusOut={() => setHold(false)} onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
        {moved && <><span>{moved.text}</span>{moved.undo && <button type="button" class="quiet" onClick={moved.undo}>{t.map.undo}</button>}</>}
      </div>
      {open === 'menu' && (
        <nav class="sheet menu" aria-label={t.menu} ref={sheet}>
          {(['projects', 'people', 'tasks', 'settings', 'help'] as const).map((id) => <button type="button" key={id} onClick={() => go(id)}>{t.screens[id]}</button>)}
          {(data?.people.length ?? 0) > 3 && <button type="button" onClick={() => { setOpen(null); askPairs() }}>{t.pairs.menu}</button>}
          {!!data?.people.length && <button type="button" onClick={() => { setOpen(null); tap.current(null); void startTravel() }}>{t.travel.menu}</button>}
          {!!data?.people.length && !sample && <button type="button" onClick={() => go('review')}>{t.review.menu}</button>}
          <div class="menukey">{key}</div>
          <button type="button" class="soft" onClick={() => setOpen(null)}>{t.close}</button>
        </nav>
      )}
      {open === 'legend' && card(t.map.legend, <>
        <ul class="key small">{relationshipTypes.map((r) => <li key={r}><span class="dot" style={{ background: `var(--${r})` }} />{t.relationship[r]}</li>)}</ul>
        <ul class="key wide">
          {(['know', 'bridge', 'shared'] as const).map((k) => <li key={k}><svg width="34" height="12" aria-hidden="true"><path class={`wire ${k}`} d="M2,6H32" /></svg>{k === 'shared' && view?.byProject ? t.map.sharedProjects : t.map.lines[k]}{k === 'bridge' && <Info top terms={[k]} />}</li>)}
        </ul>
        <p class="small">{t.map.closeness}<Info top terms={['strong', 'weak', 'dormant']} /> {t.map.yourLines}</p>
        <details class="more"><summary>{t.map.legendMore}</summary><p class="soft small">{t.map.sizes}</p></details>
      </>)}
      {!open && person && details?.person.id === person.id && (
        <section class="sheet profile" ref={sheet} aria-label={person.name}>
          <ProfileCard details={details} names={names} bridge={bridgeLines(data!, person.id, !!view?.byProject)} onPick={(id) => tap.current({ person: id })} onAsk={() => askPerson(person.id)} onEdit={() => openPerson(person.id, true)} onTogether={() => openPerson(person.id)} onIntro={openIntro} onWhatIf={() => whatIf(person.id)}
            head={<button type="button" class="round" aria-label={t.close} onClick={() => tap.current(null)}>✕</button>}
            extra={<>
              {view?.byProject && (() => { const list = view.projects?.get(person.id) ?? []; return <div class="together"><p><strong>{t.map.togetherCount(list.length)}</strong></p>{!!list.length && <ul class="small">{list.map((p) => <li key={p.id}>{p.name}{(p.start || p.end) && <span class="soft"> · {(p.start || p.end).slice(0, 4)}</span>}</li>)}</ul>}</div> })()}
              <label class="row plain">{t.add.relationship}
                <select value={person.relationshipType} onChange={async (e) => {
                  const list = e.currentTarget, type = list.value as RelationshipType
                  if (!await change(() => setRelationship(person.id, type))) list.value = person.relationshipType
                }}>
                  {relationshipTypes.map((r) => <option key={r} value={r}>{t.relationship[r]}</option>)}
                </select>
              </label>
              <button type="button" class="pill" onClick={() => openPerson(person.id)}>{t.map.openPerson}</button>
            </>} />
        </section>
      )}
      {!open && circle && card(circle.name, <>
        <p class="soft">{t.map.people(members.length)}</p>
        {topSkills() && <p>{t.map.goodAt(topSkills())}</p>}
        <div class="buttons">
          {!view?.byProject && <button type="button" class="pill" onClick={rename}>{t.map.rename}</button>}
        </div>
      </>)}
      {!open && group?.whatIf && card(group.label, <>{group.whatIf.lines.map((l) => <p key={l}>{l}</p>)}{group.whatIf.open && <div class="buttons"><button type="button" class="pill" onClick={() => tap.current({ person: group.whatIf!.open!.id })}>{t.whatIf.open(firstName(group.whatIf.open.name))}</button></div>}</>)}
      {!open && group && !group.whatIf && data && card(group.label, <><p class="soft">{t.map.people(data.people.filter((p) => group.people.includes(p.id)).length)}</p><p>{data.people.filter((p) => group.people.includes(p.id)).map((p) => p.name).join(', ')}</p></>)}
      {!open && !person && !circle && !group && task && taskSel && askFor && closeTask && (
        <TaskOnMap details={task} only={only} setOnly={setOnly} folded={folded} setFolded={setFolded} sheet={sheet} onPick={(id) => tap.current({ person: id })} onAsk={askFor} onFull={() => openTask(task.task.id)} onClose={closeTask} onChanged={() => getTask(task.task.id).then((d) => d ? setTask(d) : closeTask?.(), () => setFailed(true))} />
      )}
      {step && travel && (
        <section class="sheet travel" aria-label={t.travel.title} ref={sheet}>
          <div class="head"><h2>{t.travel.title}</h2><button type="button" class="round" aria-label={t.close} onClick={() => setTravel(null)}>✕</button></div>
          <p class="soft">{t.travel.note}{travel.undated > 0 && ` ${t.travel.undated(travel.undated)}`}</p>
          <input type="range" min={0} max={travel.steps.length - 1} step={1} value={travel.at} aria-label={t.travel.slider} aria-valuetext={t.travel.month(step.month)} disabled={travel.steps.length < 2} onInput={(e) => setTravel({ ...travel, at: +e.currentTarget.value })} />
          <p role="status">{t.travel.at(t.travel.month(step.month), step.people.length, step.projects)} <span class="soft">{t.travel.newIn(step.newest.join(', '))}</span></p>
        </section>
      )}
      {question && (
        <section class="sheet pairq" aria-label={t.pairs.title(question.a.name, question.b.name)} ref={sheet}>
          <div class="head"><Face name={question.a.name} type={question.a.relationshipType} photo={question.a.photo} /><Face name={question.b.name} type={question.b.relationshipType} photo={question.b.photo} /><h2>{t.pairs.title(question.a.name, question.b.name)}</h2></div>
          <p class="soft">{t.pairs.why(question.a.name, question.circles[0], question.b.name, question.circles[1])}</p>
          <div class="buttons">
            <button type="button" class="pill main" onClick={() => answer('yes')}>{t.pairs.yes}</button>
            <button type="button" class="pill" onClick={() => answer('no')}>{t.pairs.no}</button>
            <button type="button" class="pill" onClick={() => answer('unsure')}>{t.pairs.unsure}</button>
            {pairs!.why !== undefined && <button type="button" class="pill" onClick={() => answerPair(question.a.id, question.b.id, 'no').then(() => introduce(question.a.id, question.b.id, pairs!.why!), () => setFailed(true))}>{t.intro.noIntroduce}</button>}
            <button type="button" class="soft" onClick={() => setPairs(null)}>{t.pairs.stop}</button>
          </div>
          <p class="soft small">{t.pairs.count(pairs!.at + 1, pairs!.list.length)}</p>
        </section>
      )}
      {remind && (
        <section class="sheet" aria-label={t.reminder.title} ref={sheet}>
          <h2>{t.reminder.title}</h2>
          <p class="soft">{t.reminder.text}</p>
          <div class="buttons">
            <button type="button" class="pill main" onClick={backup}>{t.reminder.save}</button>
            <button type="button" class="pill" onClick={() => { later = true; try { saveSettings({ backupLater: { at: new Date().toISOString(), people: saved } }) } catch { /* the reminder still waits until the app is opened again */ } redraw((n) => n + 1) }}>{t.reminder.later}</button>
          </div>
          <div class="buttons also">{/* the reminder never hides the two main things to do */}
            <button type="button" class="quiet" onClick={() => go('add')}>{t.actions.addProject}</button>
            <button type="button" class="quiet" onClick={() => go('newTask')}>{t.actions.getHelp}</button>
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
      {reviewCard > 0 && (
        <section class="sheet" aria-label={t.review.menu} ref={sheet}>
          <div class="head"><h2>{t.review.menu}</h2></div>
          <p>{t.review.card(reviewCard)}</p>
          <div class="buttons">
            <button type="button" class="pill main" onClick={() => go('review')}>{t.review.start}</button>
            <button type="button" class="soft" onClick={() => { reviewLater(); setReviewDue(false) }}>{t.review.later}</button>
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
            {intro && <button type="button" class="pill" onClick={() => { void handled(false); void introduce(a.id, b.id, reconnect.detail.join(', ')) }}>{t.intro.help}</button>}
            <button type="button" class="soft" onClick={() => { nudgeLater = true; redraw((n) => n + 1) }}>{t.reminder.later}</button>
          </div>
        </section>
      })()}
      {(data || failed) && !open && !chosen && !remind && !checkBack && !reconnect && !reviewCard && ( // nothing until loaded, so the usual buttons never flash on an empty map
        <div class={data && !data.people.length ? 'actions first' : 'actions'}>
          <button type="button" class="pill main" onClick={() => go('add')}>{data && !data.people.length ? t.first.add : t.actions.addProject}</button>
          {data && !data.people.length
            ? <button type="button" class="pill" onClick={() => fillIfEmpty(sampleData()).then(load).then(refresh).catch(() => setFailed(true))}>{t.first.sample}</button>
            : <button type="button" class="pill" onClick={() => go('newTask')}>{t.actions.getHelp}</button>}
        </div>
      )}
    </main>
  )
}
