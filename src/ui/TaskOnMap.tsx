import type { ComponentChildren, Ref } from 'preact'
import { setSkillPair, type Did, type Match, type Person, type TaskDetails, firstName } from '../data'
import { useCanDo } from './CanDo'
import type { Selected } from './drawMap'
import { Face } from './face'
import { Info } from './Info'
import { t } from './strings'

type Need = TaskDetails['needs'][number]
const helpers = (n: Need) => [...n.matches, ...n.dormant]
const gap = (n: Need) => !helpers(n).length && !n.close.length && !n.did.length
/** Everyone the map lights for a need: helpers, close matches and people found in what they did. */
const lit = (n: Need) => [...new Map([...helpers(n).map((m) => m.person), ...n.close.flatMap((c) => c.people), ...n.did.map((d) => d.person)].map((p) => [p.id, p])).values()] // once each, also with two close skills
/** A strong match: experienced or better, with the skill itself, and in touch. The rest light up half as bright. */
const strong = (n: Need, m: Match) => m.level >= 3 && !m.via && n.matches.includes(m)

/** What the map lights up for a task: everyone who can help, or only those for one skill, and the first route for a gap. */
export function taskLight(details: TaskDetails, only: number | null): Selected {
  const needs = details.needs.filter((n) => only === null || n.skillId === only)
  const full = new Set(needs.flatMap((n) => helpers(n).filter((m) => strong(n, m)).map((m) => m.person.id)))
  const all = new Set([...full, ...needs.flatMap((n) => [...helpers(n).map((m) => m.person.id), ...lit(n).map((p) => p.id), ...n.mayKnow.slice(0, 1).map((m) => m.person.id)])])
  return { people: [...all], label: details.task.description, half: [...all].filter((id) => !full.has(id)) }
}

const SHOWN = 3

export function TaskOnMap({ details, only, setOnly, folded, setFolded, sheet, onPick, onAsk, onFull, onClose, onChanged }: { onChanged: () => unknown; details: TaskDetails; only: number | null; folded: boolean; setFolded: (f: boolean) => void; setOnly: (id: number | null) => void; sheet: Ref<HTMLElement>; onPick: (id: number) => void; onAsk: (personId: number, skillId: number) => void; onFull: () => void; onClose: () => void }) {
  const { task, needs } = details
  const shown = needs.filter((n) => only === null || n.skillId === only)
  const reason = (m: Match) => t.task.reason(m.via ? t.task.similar(m.via, t.levels[m.level]) : m.example || t.levels[m.level], m.project, m.person.lastContact)
  const first = (name: string) => firstName(name)
  const canDo = useCanDo(onChanged, details.task.id)
  const pair = async (need: string, skill: string, same: boolean) => { try { await setSkillPair(need, skill, same) } catch { alert(t.data.failed) } await onChanged() }
  const person = (p: Person, line: string, extra?: ComponentChildren) => (
    <li key={p.id}>
      <button type="button" onClick={() => onPick(p.id)}>
        <Face name={p.name} type={p.relationshipType} photo={p.photo} />
        <span><strong>{p.name}</strong><span class="soft">{line}</span></span>
      </button>
      {extra}
    </li>
  )
  return (
    <section class={folded ? 'sheet taskmap folded' : 'sheet taskmap'} ref={sheet} aria-label={t.task.onMap.label}>
      <div class="head"><h2>{task.description}</h2><button type="button" class="round" aria-label={t.task.onMap.close} onClick={onClose}>✕</button></div>
      <button type="button" class="quiet fold" aria-expanded={!folded} onClick={() => setFolded(!folded)}>{folded ? t.task.onMap.unfold : t.task.onMap.fold}</button>
      {!folded && <>
      {needs.length > 1 && (
        <div class="chips" role="group" aria-label={t.task.needsTitle}>
          <button type="button" class="chip" aria-pressed={only === null} onClick={() => setOnly(null)}>{t.task.onMap.all}</button>
          {needs.map((n) => <button type="button" class={gap(n) ? 'chip soft' : 'chip'} key={n.skillId} aria-pressed={only === n.skillId} onClick={() => setOnly(only === n.skillId ? null : n.skillId)}>{t.task.onMap.skill(n.label, lit(n).length)}</button>)}
        </div>
      )}
      {canDo.note}
      {shown.filter((n) => !gap(n)).map((n) => {
        // Before "Show N more": the first few helpers, then close matches and what people did, as room allows.
        let room = only === null ? SHOWN : Infinity
        const take = <T,>(list: T[]) => { const some = list.slice(0, Math.max(0, room)); room -= some.length; return some }
        const some = take(helpers(n)), close = n.close.map((c) => ({ c, people: take(c.people) })).filter((x) => x.people.length), did = take(n.did)
        const hidden = lit(n).length - some.length - close.reduce((k, x) => k + x.people.length, 0) - did.length
        return (
        <div key={n.skillId}>
          <h3>{n.label}</h3>
          <ul class="people">
            {some.map((m) => (
              <li key={m.person.id}>
                <button type="button" onClick={() => onPick(m.person.id)}>
                  <Face name={m.person.name} type={m.person.relationshipType} photo={m.person.photo} />
                  <span><strong>{m.person.name}</strong><span class="soft">{reason(m)}</span>{m.introducer && <span class="soft">{t.task.introduce(m.introducer.name)}</span>}</span>
                </button>
                <button type="button" class="pill" onClick={() => onAsk(m.person.id, n.skillId)}>{t.ask.ask(first(m.person.name))}</button>
              </li>
            ))}
          </ul>
          {close.map(({ c, people }) => <div key={c.skillId}>
            <p class="soft">{t.task.closeNote(n.label, c.label)}</p>
            <ul class="people">{people.map((p) => person(p, t.task.closeMatch(c.label)))}</ul>
            <div class="buttons">
              <button type="button" class="pill main" onClick={() => pair(n.label, c.label, true)}>{t.task.counts}</button>
              <button type="button" class="pill" onClick={() => pair(n.label, c.label, false)}>{t.task.notThis}</button>
            </div>
          </div>)}
          {!!did.length && <>
            <p class="soft"><strong>{t.task.did.title}</strong></p>
            <ul class="people">{did.map((d: Did) => person(d.person, t.task.did.row(d.words, d.project, d.year), canDo.button(d.person, n.skillId, n.label, d.words)))}</ul>
          </>}
          {hidden > 0 && <button type="button" class="quiet" onClick={() => setOnly(n.skillId)}>{t.task.more(hidden)}</button>}
        </div>
      )})}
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
