import { closeWording, sameName, type SkillDraft } from '../data'
import { t } from './strings'

export type Ticked<T> = T & { on: boolean }
export const newSkill = (): Ticked<SkillDraft> => ({ on: true, label: '', level: 2, example: '' })
export const replace = <T,>(list: T[], i: number, part: Partial<T>) => list.map((x, n) => (n === i ? { ...x, ...part } : x))

/** One skill with a tick, name and level. Unticked skills are not saved. */
/** A new skill name close to one already on the map: offer the existing one, so the two don't drift apart. */
export function DidYouMean({ label, known, pick }: { label: string; known: string[]; pick: (label: string) => void }) {
  const near = label.trim() && !known.some((k) => sameName(k, label)) ? known.find((k) => closeWording(label, k)) : undefined
  return near ? <p class="soft">{t.task.didYouMeanNote} <button type="button" class="quiet" onClick={() => pick(near)}>{t.task.didYouMean(near)}</button></p> : null
}

export function SkillRow({ skill: s, change, editExample, known = [] }: { skill: Ticked<SkillDraft>; change: (part: Partial<Ticked<SkillDraft>>) => void; editExample?: boolean; known?: string[] }) {
  return (
    <div class={s.on ? 'skill' : 'skill off'}>
      <label class="box"><input type="checkbox" aria-label={t.add.keepSkill(s.label)} checked={s.on} onChange={(e) => change({ on: e.currentTarget.checked })} /></label>
      <input aria-label={t.add.skill} placeholder={t.add.skillExample} value={s.label} onInput={(e) => change({ label: e.currentTarget.value })} />
      {s.on && <DidYouMean label={s.label} known={known} pick={(label) => change({ label })} />}
      <select aria-label={t.add.level(s.label)} value={s.level} onChange={(e) => change({ level: Number(e.currentTarget.value) as SkillDraft['level'] })}>
        {([1, 2, 3, 4] as const).map((n) => <option key={n} value={n}>{t.levels[n]}</option>)}
      </select>
      {editExample
        ? <input class="example" aria-label={t.person.example(s.label)} placeholder={t.person.exampleHint} value={s.example} onInput={(e) => change({ example: e.currentTarget.value })} />
        : s.example && <p class="soft">{s.example}</p>}
    </div>
  )
}
