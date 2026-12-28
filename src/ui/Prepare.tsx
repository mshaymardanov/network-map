import { useEffect, useState } from 'preact/hooks'
import { asksTo, offerIdea, updateAsk, type AskTo, type PersonDetails } from '../data'
import { t } from './strings'

/** Stage 3.1: what to remember before seeing someone, from recorded facts only. No AI. */
export function Prepare({ details }: { details: PersonDetails }) {
  const { person: p, projects } = details
  const [asks, setAsks] = useState<AskTo[] | 'failed'>()
  const load = () => asksTo(p.id).then(setAsks, () => setAsks('failed'))
  useEffect(() => { void load() }, [p.id])
  const owed = (a: AskTo['ask']) => a.outcome === 'helped' && !a.thanked
  const first = p.name.trim().split(/\s+/)[0]
  const idea = asks && asks !== 'failed' ? offerIdea(p, asks, projects) : undefined
  return (
    <details class="more prepare">
      <summary>{t.prepare.title}</summary>
      <p class="soft">{t.prepare.note}</p>
      <h3>{t.prepare.last}</h3>
      <p>{p.lastContact ? t.date(p.lastContact) : t.person.lastUnknown}</p>
      <h3>{t.prepare.projects}</h3>
      {!projects.length && <p class="soft">{t.prepare.noProjects}</p>}
      {projects.slice(0, 3).map((x) => <p key={x.id}>{x.name}{x.role && <span class="soft"> · {x.role}</span>}</p>)}
      <h3>{t.prepare.working}</h3>
      <p class={p.need?.trim() ? 'notes' : 'soft'}>{p.need?.trim() || t.prepare.noNeed}</p>
      <h3>{t.prepare.asked}</h3>
      {asks === 'failed' && <p role="alert">{t.loadFailed}</p>}
      {asks && asks !== 'failed' && !asks.length && <p class="soft">{t.prepare.noAsks}</p>}
      {asks && asks !== 'failed' && asks.filter(({ ask }, i) => i < 3 || owed(ask)).map(({ ask, task, skill }) => ( // an owed thank-you always shows, so it can be marked
        <div class="entry" key={ask.id}>
          <p>{t.prepare.askLine(skill, task, t.date(ask.dateSent))}</p>
          <p class="soft">{ask.outcome ? t.check.outcomes[ask.outcome] : t.prepare.waiting}{ask.outcome === 'helped' && ` · ${ask.thanked ? t.prepare.thanked : t.prepare.notThanked}`}</p>
          {owed(ask) && <button type="button" class="pill" aria-label={t.prepare.markThankedFor(skill, t.date(ask.dateSent))} onClick={() => updateAsk(ask.id, { thanked: true }).then(load, () => alert(t.data.failed))}>{t.prepare.markThanked}</button>}
        </div>
      ))}
      {idea && <>
        <h3>{t.prepare.offer}</h3>
        <p>{idea.kind === 'thank' ? t.prepare.idea.thank(first, idea.skill) : idea.kind === 'need' ? t.prepare.idea.need(first, idea.need) : idea.kind === 'project' ? t.prepare.idea.project(idea.name) : t.prepare.idea.ask(first)}</p>
      </>}
    </details>
  )
}
