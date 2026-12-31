import { useState } from 'preact/hooks'
import { canDoFromWhatTheyDid, undoCanDo, type Person, firstName } from '../data'
import { t } from './strings'

const first = (name: string) => firstName(name)

type Done = { taskId: number; id: number; text: string }
let last: Done | null = null // kept when leaving the page, so Undo is still there on coming back to the task

/** "Yes, they can do this" for someone found in what they did, with a message and Undo. */
export function useCanDo(reload: () => unknown, taskId: number) {
  const [, redraw] = useState(0)
  const done = last?.taskId === taskId ? last : null
  const set = (d: Done | null) => { last = d; redraw((n) => n + 1) }
  const yes = async (p: Person, skillId: number, skill: string, words: string) => {
    try { const id = await canDoFromWhatTheyDid(p.id, skillId, words); if (id !== null) set({ taskId, id, text: t.task.did.done(first(p.name), skill) }) } catch { alert(t.data.failed) }
    await reload()
  }
  const undo = async () => { try { if (done) await undoCanDo(done.id) } catch { alert(t.data.failed) } set(null); await reload() }
  const note = done && <p role="status" class="message">{done.text} <button type="button" class="quiet" onClick={undo}>{t.task.did.undo}</button></p>
  const button = (p: Person, skillId: number, skill: string, words: string) =>
    <button type="button" class="pill" aria-label={t.task.did.yesFor(p.name)} onClick={() => yes(p, skillId, skill, words)}>{t.task.did.yes}</button>
  return { note, button }
}
