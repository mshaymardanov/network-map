import { useState } from 'preact/hooks'
import { ChatError } from '../ai'
import { t } from './strings'

/** Works on http too (the preview on the phone), where browsers offer no clipboard. */
export async function copy(area: HTMLTextAreaElement) {
  try { await navigator.clipboard.writeText(area.value); return true } catch { area.focus(); area.setSelectionRange(0, area.value.length); return document.execCommand('copy') }
}

/** "Use my own AI chat": copy a ready-made prompt, paste the answer back. `read` throws a ChatError when the answer can't be used. */
export function ChatRoute({ prompt, read, pasted, setPasted, disabled, contacts = 0, main = true }: {
  prompt: () => string; read: (pasted: string) => void; pasted: string; setPasted: (text: string) => void; disabled?: boolean; contacts?: number; main?: boolean
}) {
  const [note, setNote] = useState('')
  const [shown, setShown] = useState('')
  const [problem, setProblem] = useState('')
  async function copyPrompt() {
    const text = prompt()
    setProblem('')
    const area = document.body.appendChild(document.createElement('textarea'))
    area.value = text
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px' // 16px: iOS zooms in on smaller text when focused
    const copied = await copy(area).catch(() => false)
    area.remove()
    if (copied) { setShown(''); setNote(t.chat.copied) } else { setShown(text); setNote(t.chat.copyByHand) }
  }
  function readIt() {
    try { setProblem(''); read(pasted) } catch (e) { setProblem(`${e instanceof ChatError ? t.chat.problems[e.problem] : t.data.failed} ${t.chat.kept}`) }
  }
  return (
    <div class="chat">
      <ol class="soft">{t.chat.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      <p class="soft">{t.chat.notice}{contacts > 0 && ` ${t.chat.contactsOut(contacts)}`}</p>
      <button type="button" class={main ? 'pill main' : 'pill'} disabled={disabled} onClick={copyPrompt}>{t.chat.copy}</button>
      <p role="status" class="message">{note}</p>
      {shown && <label class="field">{t.chat.promptLabel}<textarea rows={6} readOnly value={shown} onFocus={(e) => e.currentTarget.select()} /></label>}
      <label class="field">{t.chat.paste}<textarea rows={5} value={pasted} onInput={(e) => { setPasted(e.currentTarget.value); setProblem('') }} /></label>
      <p role="alert" class="message">{problem}</p>
      <button type="button" class="pill" disabled={!pasted.trim()} onClick={readIt}>{t.chat.read}</button>
    </div>
  )
}
