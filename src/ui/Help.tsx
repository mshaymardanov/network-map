import { useState } from 'preact/hooks'
import { nameKey } from '../data'
import { t } from './strings'

/** Short how-tos, each in a few steps, with a search over their words. */
export function Help() {
  const [text, setText] = useState('')
  const words = nameKey(text).split(' ').filter(Boolean)
  const topics = t.help.topics.filter((x) => { const all = nameKey([x.title, ...x.steps].join(' ')); return words.every((w) => all.includes(w)) })
  return (
    <>
      <label class="field">{t.help.search}<input type="search" value={text} onInput={(e) => setText(e.currentTarget.value)} /></label>
      {!topics.length && <p class="soft" role="status">{t.help.none}</p>}
      {topics.map((x) => (
        <details class="leaf" key={x.title} open={!!words.length}>
          <summary><h2>{x.title}</h2></summary>
          <ol>{x.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        </details>
      ))}
    </>
  )
}
