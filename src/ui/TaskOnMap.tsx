import type { Ref } from 'preact'
import type { Match, TaskDetails } from '../data'
import type { Selected } from './drawMap'
import { Face } from './face'
import { Info } from './Info'
import { t } from './strings'

type Need = TaskDetails['needs'][number]
const helpers = (n: Need) => [...n.matches, ...n.dormant]
const gap = (n: Need) => !helpers(n).length && !n.close.length
/** A strong match: experienced or better, with the skill itself, and in touch. The rest light up half as bright. */
const strong = (n: Need, m: Match) => m.level >= 3 && !m.via && n.matches.includes(m)

/** What the map lights up for a task: everyone who can help, or only those for one skill, and the first route for a gap. */
export function taskLight(details: TaskDetails, only: number | null): Selected {
  const needs = details.needs.filter((n) => only === null || n.skillId === only)
  const full = new Set(needs.flatMap((n) => helpers(n).filter((m) => strong(n, m)).map((m) => m.person.id)))
  const all = new Set([...full, ...needs.flatMap((n) => [...helpers(n).map((m) => m.person.id), ...n.close.flatMap((c) => c.people.map((p) => p.id)), ...n.mayKnow.slice(0, 1).map((m) => m.person.id)])])
  return { people: [...all], label: details.task.description, half: [...all].filter((id) => !full.has(id)) }
}

const SHOWN = 3

export function TaskOnMap({ details, only, setOnly, folded, setFolded, sheet, onPick, onAsk, onFull, onClose }: { details: TaskDetails; only: number | null; folded: boolean; setFolded: (f: boolean) => void; setOnly: (id: number | null) => void; sheet: Ref<HTMLElement>; onPick: (id: number) => void; onAsk: (personId: number, skillId: number) => void; onFull: () => void; onClose: () => void }) {
  const { task, needs } = details
  const shown = needs.filter((n) => only === null || n.skillId === only)
  const reason = (m: Match) => t.task.reason(m.via ? t.task.similar(m.via, t.levels[m.level]) : m.example || t.levels[m.level], m.project, m.person.lastContact)
  const first = (name: string) => name.trim().split(/\s+/)[0]
  return (
    <section class={folded ? 'sheet taskmap folded' : 'sheet taskmap'} ref={sheet} aria-label={t.task.onMap.label}>
      <div class="head"><h2>{task.description}</h2><button type="button" class="round" aria-label={t.task.onMap.close} onClick={onClose}>✕</button></div>
      <button type="button" class="quiet fold" aria-expanded={!folded} onClick={() => setFolded(!folded)}>{folded ? t.task.onMap.unfold : t.task.onMap.fold}</button>
      {!folded && <>
      {needs.length > 1 && (
        <div class="chips" role="group" aria-label={t.task.needsTitle}>
          <button type="button" class="chip" aria-pressed={only === null} onClick={() => setOnly(null)}>{t.task.onMap.all}</button>
          {needs.map((n) => <button type="button" class={gap(n) ? 'chip soft' : 'chip'} key={n.skillId} aria-pressed={only === n.skillId} onClick={() => setOnly(only === n.skillId ? null : n.skillId)}>{t.task.onMap.skill(n.label, helpers(n).length)}</button>)}
        </div>
      )}
      {shown.filter((n) => !gap(n)).map((n) => (
        <div key={n.skillId}>
          <h3>{n.label}</h3>
          <ul class="people">
            {helpers(n).slice(0, only === null ? SHOWN : undefined).map((m) => (
              <li key={m.person.id}>
                <button type="button" onClick={() => onPick(m.person.id)}>
                  <Face name={m.person.name} type={m.person.relationshipType} photo={m.person.photo} />
                  <span><strong>{m.person.name}</strong><span class="soft">{reason(m)}</span>{m.introducer && <span class="soft">{t.task.introduce(m.introducer.name)}</span>}</span>
                </button>
                <button type="button" class="pill" onClick={() => onAsk(m.person.id, n.skillId)}>{t.ask.ask(first(m.person.name))}</button>
              </li>
            ))}
          </ul>
          {!helpers(n).length && <p class="soft">{t.task.closeMatch(n.close.map((c) => c.label).join(', '))}</p>}
        </div>
      ))}
      {shown.some(gap) && <>
        <h3>{t.task.onMap.gaps}<Info terms={['secondDegree']} /></h3>
        {shown.filter(gap).map((n) => {
          const route = n.mayKnow[0]
          return (
            <div key={n.skillId} class="gap">
              <p><strong>{t.task.onMap.gap(n.label)}</strong></p>
              {route
                ? <ul class="people"><li>
                    <button type="button" onClick={() => onPick(route.person.id)}>
                      <Face name={route.person.name} type={route.person.relationshipType} photo={route.person.photo} />
                      <span><strong>{t.task.onMap.route(first(route.person.name))}</strong><span class="soft">{t.task.because[route.by](route.what)}</span></span>
                    </button>
                  </li></ul>
                : <p class="soft">{t.task.noRoute}</p>}
            </div>
          )
        })}
      </>}
      <div class="buttons"><button type="button" class="pill" onClick={onFull}>{t.task.onMap.full}</button></div>
      </>}
    </section>
  )
}
