import { useEffect, useMemo, useState } from 'preact/hooks'
import { circlesOf, isDormant, listPeople, listProjects, nameKey, relationshipTypes, typesOf, type RelationshipType } from '../data'
import { t } from './strings'

type Find = { text: string; circle: string; type: RelationshipType | ''; dormant: boolean; order: 'name' | 'projects' }
let kept: Find = { text: '', circle: '', type: '', dormant: false, order: 'name' } // the search stays while a profile is open, until the app is reloaded

export function People({ message, openPerson, onAdd }: { message: string; openPerson: (id: number) => void; onAdd: () => void }) {
  const [people, setPeople] = useState<(Awaited<ReturnType<typeof listPeople>>[number] & { projects: string[] })[]>()
  const [failed, setFailed] = useState(false)
  const [find, setFind] = useState(kept)
  const change = (part: Partial<Find>) => setFind((was) => (kept = { ...was, ...part }))
  useEffect(() => {
    Promise.all([listPeople(), listProjects()]).then(([list, projects]) =>
      setPeople(list.map((p) => ({ ...p, projects: projects.filter((x) => x.people.includes(p.id)).map((x) => x.name) }))), () => setFailed(true))
  }, [])
  // Circle names as first written, by their key.
  const circles = useMemo(() => {
    const names = new Map<string, string>()
    people?.forEach((p) => [p.circle, ...p.otherCircles ?? []].forEach((c) => { if (c.trim() && !names.has(nameKey(c))) names.set(nameKey(c), c.trim()) }))
    return [...names].sort((a, b) => a[1].localeCompare(b[1]))
  }, [people])
  const words = nameKey(find.text).split(' ').filter(Boolean)
  const shown = people?.filter((p) => {
    const text = nameKey([p.name, ...p.skills, ...circlesOf(p), ...p.projects, ...p.did].join(' '))
    return words.every((w) => text.includes(w)) && (!find.circle || circlesOf(p).includes(find.circle))
      && (!find.type || typesOf(p).includes(find.type)) && (!find.dormant || isDormant(p))
  }).sort((a, b) => find.order === 'projects' ? b.projects.length - a.projects.length || a.name.localeCompare(b.name) : 0) ?? []
  const filtered = !!(words.length || find.circle || find.type || find.dormant)

  return (
    <>
      {message && <p role="status" class="message">{message}</p>}
      {failed && <p role="alert">{t.loadFailed}</p>}
      {people && !people.length && <p class="soft">{t.placeholder.people}</p>}
      <button type="button" class="pill" onClick={onAdd}>{t.screens.addPerson}</button>
      {!!people?.length && <>
        <div class="leaf find">
          <div class="searchbox"><label class="field">{t.people.search}<input type="search" value={find.text} onInput={(e) => change({ text: e.currentTarget.value })} /></label>{find.text && <button type="button" class="round clear" aria-label={t.clearSearch} onClick={() => change({ text: '' })}>✕</button>}</div>
          <div class="pair">
            <label class="field">{t.people.circle}
              <select value={find.circle} onChange={(e) => change({ circle: e.currentTarget.value })}>
                <option value="">{t.people.any}</option>
                {circles.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
              </select>
            </label>
            <label class="field">{t.add.relationship}
              <select value={find.type} onChange={(e) => change({ type: e.currentTarget.value as Find['type'] })}>
                <option value="">{t.people.any}</option>
                {relationshipTypes.map((r) => <option key={r} value={r}>{t.relationship[r]}</option>)}
              </select>
            </label>
          </div>
          <label class="field">{t.people.order}
            <select value={find.order} onChange={(e) => change({ order: e.currentTarget.value as Find['order'] })}>
              <option value="name">{t.people.byName}</option>
              <option value="projects">{t.people.byProjects}</option>
            </select>
          </label>
          <label class="tick"><input type="checkbox" checked={find.dormant} onChange={(e) => change({ dormant: e.currentTarget.checked })} />{t.map.notInTouch}</label>
          <div class="found">
            <p class="soft" role="status">{filtered ? t.people.shown(shown.length, people.length) : ''}</p>
            {filtered && <button type="button" class="pill" onClick={() => change({ text: '', circle: '', type: '', dormant: false, order: find.order })}>{t.people.clear}</button>}
          </div>
        </div>
        {filtered && !shown.length && <p class="soft">{t.people.none}</p>}
        {!!shown.length && (
          <ul class="leaf people">
            {shown.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => openPerson(p.id)}>
                  <span class="dot" style={{ background: `var(--${p.relationshipType})` }} aria-hidden="true" />
                  <span>
                    <strong>{p.name}</strong>
                    <span class="soft">{[t.relationship[p.relationshipType], p.circle].filter(Boolean).join(' · ')}</span>
                    {!!p.skills.length && <span>{p.skills.join(', ')}</span>}
                    {find.order === 'projects' && <span class="soft">{p.projects.length ? t.map.togetherCount(p.projects.length) : t.people.noProject}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </>}
    </>
  )
}
