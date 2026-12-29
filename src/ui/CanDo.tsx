import { useState } from 'preact/hooks'
import { canDoFromWhatTheyDid, undoCanDo, type Person } from '../data'
import { t } from './strings'

const first = (name: string) => name.trim().split(/\s+/)[0]

/** "Yes, they can do this" for someone found in what they did, with a message and Undo. */
export function useCanDo(reload: () => unknown) {
  const [done, setDone] = useState<{ id: number; text: string } | null>(null)
  const yes = async (p: Person, skillId: number, skill: string, words: string) => {
    try { const id = await canDoFromWhatTheyDid(p.id, skillId, words); if (id !== null) setDone({ id, text: t.task.did.done(first(p.name), skill) }) } catch { alert(t.data.failed) }
    await reload()
  }
  const undo = async () => { try { if (done) await undoCanDo(done.id) } catch { alert(t.data.failed) } setDone(null); await reload() }
  const note = done && <p role="status" class="message">{done.text} <button type="button" class="quiet" onClick={undo}>{t.task.did.undo}</button></p>
  const button = (p: Person, skillId: number, skill: string, words: string) =>
    <button type="button" class="pill" aria-label={t.task.did.yesFor(p.name)} onClick={() => yes(p, skillId, skill, words)}>{t.task.did.yes}</button>
  return { note, button }
}
