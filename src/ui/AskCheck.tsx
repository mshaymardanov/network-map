import { deleteAsk, setSkillLevel, updateAsk, type PersonSkill, type TaskAsk } from '../data'
import { t } from './strings'

/** One ask you sent: how did it go? `run` saves a change and loads the page again. */
export function AskCheck({ item: { ask, person, skill, due, match }, run }: { item: TaskAsk; run: (what: () => Promise<unknown>) => void }) {
  return (
    <div class="ask" role="group" aria-label={t.check.label(person.name, skill)}>
      <p><strong>{person.name}</strong> <span class="soft">{[skill, t.ask.asked(t.date(ask.dateSent))].filter(Boolean).join(' · ')}</span></p>
      <details><summary>{t.check.message}</summary><p class="notes">{ask.message}</p></details>
      {ask.outcome === null ? <>
        <p>{t.check.question}</p>
        <div class="buttons">
          {(['helped', 'declined', 'no reply'] as const).filter((o) => due || o !== 'no reply').map((o) => <button type="button" class="pill" key={o} onClick={() => run(() => updateAsk(ask.id, { outcome: o }))}>{t.check.outcomes[o]}</button>)}
          <button type="button" class="quiet" onClick={() => { if (confirm(t.check.confirmNotSent)) run(() => deleteAsk(ask.id)) }}>{t.check.notSent}</button>
        </div>
      </> : <>
        <p>{t.check.outcomes[ask.outcome]}. {t.check.after[ask.outcome]}</p>
        {ask.outcome === 'helped' && <>
          <label class="tick"><input type="checkbox" checked={ask.thanked} onChange={(e) => { const thanked = e.currentTarget.checked; run(() => updateAsk(ask.id, { thanked })) }} />{t.check.thanked}</label>
          {match && <label class="field">{t.check.level(match.via ?? skill)}
            <select value={match.level} onChange={(e) => { const level = Number(e.currentTarget.value) as PersonSkill['level']; run(() => setSkillLevel(person.id, match.skillId, level)) }}>
              {([1, 2, 3, 4] as const).map((n) => <option key={n} value={n}>{t.levels[n]}</option>)}
            </select>
          </label>}
        </>}
        <button type="button" class="quiet" onClick={() => run(() => updateAsk(ask.id, { outcome: null }))}>{t.check.change}</button>
      </>}
    </div>
  )
}
