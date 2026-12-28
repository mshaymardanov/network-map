import { useEffect, useRef, useState } from 'preact/hooks'
import { answerIntroduction, finishIntroduction, getIntroduction, type Person } from '../data'
import { copy } from './ChatRoute'
import { Face } from './face'
import { t } from './strings'

type Found = NonNullable<Awaited<ReturnType<typeof getIntroduction>>>

/** One message to copy, in a box that can be changed first. */
function Message({ label, text }: { label: string; text: string }) {
  const area = useRef<HTMLTextAreaElement>(null), [note, setNote] = useState('')
  return <>
    <label class="field">{label}<textarea ref={area} rows={5} defaultValue={text} /></label>
    <button type="button" class="pill" onClick={async () => setNote(await copy(area.current!) ? t.intro.copied : t.intro.copyFailed)}>{t.intro.copy}</button>
    <p role="status" class="soft">{note}</p>
  </>
}

export function IntroducePage({ id, onDone }: { id: number; onDone: (text: string, people: number[]) => void }) {
  const [found, setFound] = useState<Found | null | 'failed'>()
  const load = () => getIntroduction(id).then(setFound, () => setFound('failed'))
  useEffect(() => { load() }, [id])
  if (found === undefined) return null
  if (found === 'failed') return <p class="soft">{t.loadFailed}</p>
  if (!found) return <p class="soft">{t.intro.gone}</p>
  const { intro, a, b } = found
  const answer = (side: 'a' | 'b', value: 'yes' | 'no' | null) => answerIntroduction(id, side, value).then(load, () => setFound('failed'))
  const side = (who: Person, other: Person, key: 'a' | 'b') => {
    const said = key === 'a' ? intro.answerA : intro.answerB
    return <section class="leaf" key={key}>
      <div class="head"><Face name={who.name} type={who.relationshipType} photo={who.photo} /><h2>{t.intro.to(who.name)}</h2></div>
      <Message label={t.intro.messageTo(who.name)} text={t.intro.ask(who.name, other.name, intro.why)} />
      <h3 id={`said-${key}`}>{t.intro.said(who.name)}</h3>
      <div class="buttons" role="group" aria-labelledby={`said-${key}`}>
        {([['yes', t.intro.yes], ['no', t.intro.no], [null, t.intro.none]] as const).map(([v, label]) => (
          <button type="button" class="pill chip" key={label} aria-pressed={said === v} onClick={() => answer(key, v)}>{label}</button>
        ))}
      </div>
    </section>
  }
  const no = intro.answerA === 'no' ? a : intro.answerB === 'no' ? b : null
  return <>
    <h1>{t.intro.title(a.name, b.name)}</h1>
    <p class="soft">{t.intro.note}</p>
    <p>{t.intro.step1}</p>
    {side(a, b, 'a')}
    {side(b, a, 'b')}
    {no && <p role="status">{t.intro.declined(no.name)}</p>}
    {intro.answerA === 'yes' && intro.answerB === 'yes' && <section class="leaf">
      <h2>{t.intro.step2}</h2>
      <Message label={t.intro.messageBoth} text={t.intro.message(a.name, b.name, intro.why)} />
      <button type="button" class="pill main" onClick={() => finishIntroduction(id).then((ok) => (ok ? onDone(t.intro.finished(a.name, b.name), [a.id, b.id]) : load()), () => setFound('failed'))}>{t.intro.done}</button>
    </section>}
  </>
}
