import { createPortal } from 'preact/compat'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { getGuide, saveGuide, type Term } from '../data'
import { t } from './strings'

let showing = false // only one explanation opens by itself at a time
let closeOpen: (() => void) | null = null // the explanation on screen, if any

/** An "i" button that explains one or more terms. The first time a term is on screen, it opens by itself. */
/** `top`: the card goes to the top of the screen, so it does not hide a card at the bottom. `quiet`: never opens by itself (always on screen, like the corner panel). */
export function Info({ terms, top, quiet }: { terms: Term[]; top?: boolean; quiet?: boolean }) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null), close = useRef<HTMLButtonElement>(null)
  const seen = () => { const g = getGuide(); saveGuide({ terms: [...new Set([...g.terms, ...terms])] }) }
  useEffect(() => {
    // Never two explanations at once: with a guide card on screen it waits for another visit.
    if (quiet || showing || document.querySelector('.guide') || terms.every((x) => getGuide().terms.includes(x))) return
    showing = true; seen(); show()
    return () => { showing = false }
  }, [])
  // Before the screen is drawn, so Escape works from the first moment.
  useLayoutEffect(() => {
    if (!open) return
    close.current?.focus()
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') shut() }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [open])
  // Only one at a time: opening one closes the other.
  const show = () => { closeOpen?.(); closeOpen = () => { setOpen(false); showing = false }; setOpen(true) }
  const shut = () => { setOpen(false); showing = false; closeOpen = null; button.current?.focus() }
  const titles = terms.map((x) => t.glossary[x].title), title = titles.join(', ')
  return (
    <>
      <button type="button" ref={button} class="info" aria-label={titles.length > 1 ? t.glossary.whatMany(titles) : t.glossary.what(title)} aria-expanded={open} onClick={(e) => { e.preventDefault(); if (open) shut(); else { seen(); show() } }}><span aria-hidden="true">i</span></button>
      {open && createPortal(
        <section class={top ? 'sheet explain top' : 'sheet explain'} role="dialog" aria-label={title}>
          {terms.map((x) => <div key={x}><h2>{t.glossary[x].title}</h2><p>{t.glossary[x].text}</p></div>)}
          <div class="buttons"><button type="button" ref={close} class="pill main" onClick={shut}>{t.guide.gotIt}</button></div>
        </section>, document.body)}
    </>
  )
}
