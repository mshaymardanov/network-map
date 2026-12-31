import { useEffect, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { deleteTask, getTask, listUsedSkills, listWhatEveryoneDid, sameName, setSkillPair, updateTask, type Did, type Match, type Person, type TaskDetails, firstName } from '../data'
import { useCanDo } from './CanDo'
import { AskCheck } from './AskCheck'
import { Info } from './Info'
import { Face } from './face'
import { KindSelect } from './NewTask'
import { t } from './strings'

const SHOWN = 4 // people per skill before "Show more"

export function TaskPage({ id, message, openPerson, addPerson, askPerson, onDeleted, showOnMap }: { showOnMap: () => void; id: number; message: string; openPerson: (id: number) => void; addPerson: (skill: string) => void; askPerson: (personId: number, skillId: number) => void; onDeleted: () => void }) {
  const [details, setDetails] = useState<TaskDetails | 'gone' | 'failed'>()
  const [all, setAll] = useState<number[]>([]) // skills whose whole list is open
  const [onMap, setOnMap] = useState<string[]>([])
  const load = () => getTask(id).then((d) => setDetails(d ?? 'gone'), () => setDetails('failed'))
  const canDo = useCanDo(load, id)
  const [look, setLook] = useState<{ skillId: number; list: Did[] } | null>(null) // "Look through what everyone did" for one skill
  useEffect(() => { load(); listUsedSkills().then(setOnMap, () => {}) }, [id])
  if (!details) return null
  if (details === 'gone' || details === 'failed') return <p role="alert">{details === 'gone' ? t.task.gone : t.loadFailed}</p>

  const { task, needs, asks } = details
  const run = async (what: () => Promise<unknown>) => { try { await what() } catch { alert(t.data.failed) } await load() }
  const update = (part: Parameters<typeof updateTask>[1]) => run(() => updateTask(id, part))
  const first = (p: Person) => firstName(p.name)
  const row = (p: Person, lines: (string | null | false)[], skillId?: number, extra?: ComponentChildren) => {
    const open = asks.findLast((a) => a.ask.personId === p.id && a.ask.skillId === skillId && !a.ask.outcome)
    return (
    <li key={p.id}>
      <button type="button" onClick={() => openPerson(p.id)}>
        <Face name={p.name} type={p.relationshipType} photo={p.photo} />
        <span><strong>{p.name}</strong>{lines.filter(Boolean).map((l, i) => <span class={i ? 'soft' : ''} key={i}>{l}</span>)}</span>
      </button>
      {skillId !== undefined && <button type="button" class="pill" onClick={() => askPerson(p.id, skillId)}>{(open ? t.ask.again : t.ask.ask)(first(p))}</button>}
      {extra}
    </li>
  )}
  const match = (skillId: number) => (m: Match) => row(m.person, [
    m.via ? t.task.similar(m.via, t.levels[m.level]) : t.levels[m.level],
    m.example,
    m.project && t.task.from(m.project),
    [t.tie[m.person.tie], m.person.lastContact ? t.person.last(m.person.lastContact) : t.person.lastUnknown].join(' · '),
    m.introducer && t.task.introduce(m.introducer.name),
  ], skillId)
  const none = (n: TaskDetails['needs'][number]) => !n.matches.length && !n.dormant.length && !n.close.length && !n.did.length
  const lastSeen = (p: Person) => [t.tie[p.tie], p.lastContact ? t.person.last(p.lastContact) : t.person.lastUnknown].join(' · ')
  const didRow = (n: TaskDetails['needs'][number], d: Did) => row(d.person, [t.task.did.row(d.words, d.project, d.year), lastSeen(d.person)], undefined, canDo.button(d.person, n.skillId, n.label, d.words))
  return (
    <>
      {message && <p role="status" class="message">{message}</p>}
      {canDo.note}
      <section class="leaf">
        <p class="tasktext">{task.description}</p>
        <KindSelect kind={task.kind} change={(kind) => update({ kind })} />
        <div class="buttons"><button type="button" class="pill" onClick={showOnMap}>{t.task.showMap}</button></div>
      </section>
      {!!asks.length && (
        <section class="leaf" aria-label={t.check.title}>
          <h2>{t.check.title}</h2>
          {asks.map((a) => <AskCheck key={a.ask.id} item={a} run={run} />)}
        </section>
      )}
      {needs.map((n) => {
        const open = all.includes(n.skillId), shown = (list: Match[]) => (open ? list : list.slice(0, SHOWN))
        // People not seen for a year come forward only when nobody else fits; otherwise they wait behind "Show more".
        const some = shown(n.matches), dormant = open || !n.matches.length ? shown(n.dormant) : []
        const hidden = n.matches.length + n.dormant.length - some.length - dormant.length
        return (
          <section class="leaf" key={n.skillId} aria-label={n.label}>
            <h2>{n.label}</h2>
            {!!n.matches.length && <ul class="people">{some.map(match(n.skillId))}</ul>}
            {!!dormant.length && <>
              <h3>{t.task.dormant}<Info terms={['dormant']} /></h3>
              {!n.matches.length && <p class="soft">{t.task.dormantNote}</p>}
              <ul class="people">{dormant.map(match(n.skillId))}</ul>
            </>}
            {hidden > 0 && <button type="button" class="quiet" onClick={() => setAll([...all, n.skillId])}>{t.task.more(hidden)}</button>}
            {n.close.map((c) => (
              <div key={c.skillId}>
                <h3>{t.task.closeMatch(c.label)}</h3>
                <p class="soft">{t.task.closeNote(n.label, c.label)}</p>
                <ul class="people">{c.people.map((p) => row(p, [[t.tie[p.tie], p.lastContact ? t.person.last(p.lastContact) : t.person.lastUnknown].join(' · ')]))}</ul>
                <div class="buttons">
                  <button type="button" class="pill main" onClick={() => run(() => setSkillPair(n.label, c.label, true))}>{t.task.counts}</button>
                  <button type="button" class="pill" onClick={() => run(() => setSkillPair(n.label, c.label, false))}>{t.task.notThis}</button>
                </div>
              </div>
            ))}
            {!!n.did.length && <>
              <h3>{t.task.did.title}</h3>
              <p class="soft">{t.task.did.note}</p>
              <ul class="people">{n.did.map((d) => didRow(n, d))}</ul>
            </>}
            {none(n) && <p>{t.task.nobody}</p>}
            {none(n) && (look?.skillId === n.skillId
              ? <><h3>{t.task.did.lookTitle}</h3>{look.list.length ? <ul class="people">{look.list.map((d) => didRow(n, d))}</ul> : <p class="soft">{t.task.did.lookNone}</p>}</>
              : <button type="button" class="pill" onClick={() => listWhatEveryoneDid().then((list) => setLook({ skillId: n.skillId, list }), () => alert(t.data.failed))}>{t.task.did.look}</button>)}
            {!!n.chosen.length && <p class="soft">{t.task.alsoCounts(n.chosen.join(', '))}{' '}
              <button type="button" class="quiet" onClick={() => run(() => Promise.all(n.chosen.map((c) => setSkillPair(n.label, c, false))))}>{t.task.undoCounts}</button></p>}
            <label class="field">{t.task.pick}
              <select value="" onChange={(e) => { const v = e.currentTarget.value; if (v) run(() => setSkillPair(n.label, v, true)) }}>
                <option value="">{t.task.pickNone}</option>
                {onMap.filter((s) => !sameName(s, n.label) && !n.chosen.includes(s)).sort().map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            {none(n) && (n.mayKnow.length
              ? <><h3>{t.task.mayKnow}<Info terms={['secondDegree']} /></h3><p class="soft">{t.task.mayKnowNote}</p><ul class="people">{n.mayKnow.map((m) => row(m.person, [t.task.because[m.by](m.what)]))}</ul></>
              : <p class="soft">{t.task.noRoute}</p>)}
            {!n.matches.length && <>
              <h3>{t.task.doYouKnow(n.label)}</h3>
              <button type="button" class="pill" onClick={() => addPerson(n.label)}>{t.task.yesAdd}</button>
            </>}
          </section>
        )
      })}
      <div class="buttons">
        <button type="button" class="pill" onClick={() => update({ status: task.status === 'open' ? 'done' : 'open' })}>{task.status === 'open' ? t.task.markDone : t.task.reopen}</button>
        <button type="button" class="pill danger" onClick={async () => {
          if (!confirm(t.task.confirmDelete)) return
          try { await deleteTask(id); onDeleted() } catch { alert(t.data.failed) }
        }}>{t.task.delete}</button>
      </div>
    </>
  )
}
