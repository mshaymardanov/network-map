import { localDay } from './day'
import { db, keepStorage, removeSample } from './db'
import { key, removeUnusedSkills, skillTables, type SkillDraft } from './projects'
import { closenessOf, tieFrom } from './tie'
import type { ContactDetail, Person } from './types'

/** No contact for a year or more. Unknown dates do not count. */
export function isDormant(p: Pick<Person, 'lastContact'>, now = new Date()) {
  const yearAgo = new Date(now)
  yearAgo.setFullYear(yearAgo.getFullYear() - 1)
  return p.lastContact !== '' && p.lastContact <= localDay(yearAgo)
}

/** Everyone, and who knows whom: links added by hand plus people who were in the same project. */
export async function loadMap() {
  const [people, connections, members] = await db.transaction('r', [db.people, db.connections, db.projectMembers], () =>
    Promise.all([db.people.toArray(), db.connections.toArray(), db.projectMembers.toArray()]))
  const pairs = new Map<string, [number, number]>()
  const add = (a: number, b: number) => { if (a !== b) pairs.set(a < b ? `${a}-${b}` : `${b}-${a}`, a < b ? [a, b] : [b, a]) }
  connections.forEach((c) => add(c.personA, c.personB))
  const inProject = new Map<number, number[]>()
  for (const m of members) {
    const others = inProject.get(m.projectId) ?? []
    others.forEach((o) => add(o, m.personId))
    inProject.set(m.projectId, [...others, m.personId])
  }
  return { people, links: [...pairs.values()] }
}
export type MapData = Awaited<ReturnType<typeof loadMap>>

/** Every circle someone is in: home first. */
export const circlesOf = (p: Pick<Person, 'circle' | 'otherCircles'>) => [...new Set([p.circle, ...p.otherCircles ?? []].map(key).filter(Boolean))]
/** Every kind of relationship: the main one first, no repeats (a restored backup may hold some). */
export const typesOf = (p: Pick<Person, 'relationshipType' | 'otherTypes'>) => [...new Set([p.relationshipType, ...p.otherTypes ?? []])]

/** People who link circles, with the keys of the circles they link their home circle to: the only one who knows people in another circle.
 * Being in several circles does not make someone a bridge (owner's decision, 26 Dec 2026): the map shows that with colours. */
export function findBridges({ people, links }: MapData) {
  const circle = new Map(people.map((p) => [p.id, key(p.circle)]))
  const size = new Map<string, number>() // how many have it as home circle: only circles with 2 or more are drawn
  circle.forEach((c) => size.set(c, (size.get(c) ?? 0) + 1))
  const between = new Map<string, [number, number][]>()
  for (const [a, b] of links) {
    const ca = circle.get(a)!, cb = circle.get(b)!
    if (!ca || !cb || ca === cb || size.get(ca)! < 2 || size.get(cb)! < 2) continue
    const pair = JSON.stringify([ca, cb].sort())
    between.set(pair, [...(between.get(pair) ?? []), [a, b]])
  }
  const bridges = new Map<number, string[]>()
  between.forEach((list, pair) => {
    for (const id of list[0]) if (list.every((l) => l.includes(id))) {
      const other = (JSON.parse(pair) as string[]).find((c) => c !== circle.get(id))!
      bridges.set(id, [...(bridges.get(id) ?? []), other])
    }
  })
  return bridges
}

/** Stage 3.2 "What if we lost touch?" with a bridge: the circles that would have no recorded link left, everyone in them but the bridge,
 * and one practical step: someone the bridge knows over there, closest to the user first, to get to know directly. Null for someone who is not a bridge. */
export function whatIfLost(data: MapData, id: number) {
  const p = data.people.find((x) => x.id === id), keys = findBridges(data).get(id)
  if (!p || !keys) return null
  const home = key(p.circle), apart = [home, ...keys]
  const nameOf = (k: string) => data.people.find((x) => key(x.circle) === k)?.circle ?? k
  const knows = new Set(data.links.filter((l) => l.includes(id)).map(([a, b]) => (a === id ? b : a)))
  const step = data.people.filter((x) => knows.has(x.id) && keys.includes(key(x.circle))).sort((a, b) => +isDormant(a) - +isDormant(b) || closenessOf(b) - closenessOf(a))[0] // someone still in touch first
  return {
    home: p.circle, others: keys.map(nameOf),
    people: data.people.filter((x) => x.id !== id && apart.includes(key(x.circle))).map((x) => x.id),
    step: step ? { id: step.id, name: step.name, circle: step.circle } : null,
  }
}

/** One person with their skills, shared projects and the people they know. */
export async function getPerson(id: number) {
  return db.transaction('r', [db.people, db.skills, db.personSkills, db.projects, db.projectMembers, db.connections], async () => {
    const person = await db.people.get(id)
    if (!person) return undefined
    const skills = await Promise.all((await db.personSkills.where({ personId: id }).toArray()).map(async (s) => ({ label: (await db.skills.get(s.skillId))?.label ?? '', level: s.level, example: s.example })))
    const mine = await db.projectMembers.where({ personId: id }).toArray()
    const label = new Map((await db.skills.toArray()).map((s) => [s.id, s.label]))
    const projects = await Promise.all(mine.map(async (m) => ({ ...(await db.projects.get(m.projectId))!, role: m.role, did: m.example, used: m.skillIds.map((s) => label.get(s) ?? '').filter(Boolean) })))
    const { links } = await loadMap()
    const byHand = (await db.connections.toArray()).filter((c) => c.personA === id || c.personB === id).map((c) => (c.personA === id ? c.personB : c.personA))
    return {
      person,
      skills: skills.sort((a, b) => b.level - a.level),
      projects: projects.sort((a, b) => (b.end || b.start).localeCompare(a.end || a.start)),
      knows: links.filter((l) => l.includes(id)).map(([a, b]) => (a === id ? b : a)),
      knowsByHand: [...new Set(byHand)],
    }
  })
}
export type PersonDetails = NonNullable<Awaited<ReturnType<typeof getPerson>>>

export interface PersonEdit extends Omit<Person, 'id' | 'supportTypes' | 'careerResources' | 'visibility'> { skills: SkillDraft[]; knowsByHand: number[] }

/** Adds a person (id null) or changes one, with their skills and the people they know. All or nothing. Returns the id. */
export async function savePerson(id: number | null, { skills, knowsByHand, ...edit }: PersonEdit) {
  const result = await db.transaction('rw', db.tables, async () => {
    if (id === null) await removeSample() // a new person is real data: the made-up ones go first
    const circle = edit.circle.trim()
    const rated = edit.tieSides && Object.keys(edit.tieSides).length ? { closeness: closenessOf(edit), tie: tieFrom(closenessOf(edit)) } : {}
    const was = id === null ? undefined : await db.people.get(id)
    const need = edit.need?.trim() ?? ''
    const fields = { ...edit, name: edit.name.trim(), circle, otherCircles: tidyCircles(circle, edit.otherCircles), otherTypes: [...new Set(edit.otherTypes ?? [])].filter((x) => x !== edit.relationshipType), ...rated,
      reach: tidyTags(edit.reach), introduce: tidyTags(edit.introduce), need, needDate: !need ? '' : need === (was?.need ?? '') ? was?.needDate || localDay() : localDay(), contacts: edit.contacts.map((c) => ({ ...c, value: c.value.trim() })).filter((c) => c.value) satisfies ContactDetail[] }
    if (id === null) id = await db.people.add({ ...fields, supportTypes: [], careerResources: [], visibility: 'private' })
    else if (!(await db.people.update(id, fields)) && !(await db.people.get(id))) throw new Error('This person no longer exists')

    const personId = id
    const known = new Map((await db.skills.toArray()).map((s) => [key(s.label), s.id]))
    const before = await db.personSkills.where({ personId }).toArray()
    const kept = new Set<number>()
    for (const s of skills) {
      if (!s.label.trim()) continue
      const skillId = known.get(key(s.label)) ?? await db.skills.add({ label: s.label.trim(), taxonomyRef: '', parentId: null })
      known.set(key(s.label), skillId)
      if (kept.has(skillId)) continue // the same skill typed twice: the first one counts
      kept.add(skillId)
      const old = before.find((b) => b.skillId === skillId)
      const values = { level: s.level, example: s.example.trim(), confirmedByUser: true }
      if (old) await db.personSkills.update(old.id, values)
      else await db.personSkills.add({ personId, skillId, ...values })
    }
    await db.personSkills.bulkDelete(before.filter((b) => !kept.has(b.skillId)).map((b) => b.id))

    const links = (await db.connections.toArray()).filter((c) => c.personA === personId || c.personB === personId)
    const other = (c: { personA: number; personB: number }) => (c.personA === personId ? c.personB : c.personA)
    await db.connections.bulkDelete(links.filter((c) => !knowsByHand.includes(other(c))).map((c) => c.id))
    for (const k of new Set(knowsByHand)) if (k !== personId && !links.some((c) => other(c) === k) && await db.people.get(k)) await db.connections.add({ personA: personId, personB: k })
    await removeUnusedSkills()
    return personId
  })
  if (id === null) void keepStorage() // a new real person: ask the browser to keep the data
  return result
}

/** Deletes a person, everything that points to them, and the original text of their projects, which no screen shows. Projects stay. */
export async function deletePerson(id: number) {
  await db.transaction('rw', [db.people, db.projects, db.connections, db.asks, db.nudges, db.pairAnswers, db.introductions, ...skillTables], async () => {
    await db.people.delete(id)
    const projectIds = (await db.projectMembers.where({ personId: id }).toArray()).map((m) => m.projectId)
    await db.projects.where('id').anyOf(projectIds).modify({ rawText: '' })
    await db.projectMembers.where({ personId: id }).delete()
    await db.personSkills.where({ personId: id }).delete()
    await db.connections.filter((c) => c.personA === id || c.personB === id).delete()
    await db.pairAnswers.filter((x) => x.a === id || x.b === id).delete()
    await db.introductions.filter((x) => x.a === id || x.b === id).delete()
    await db.taskMatches.filter((m) => m.personId === id).modify({ personId: null })
    await db.asks.where({ personId: id }).delete()
    await db.asks.filter((a) => a.referralPersonId === id).modify({ referralPersonId: null })
    await db.nudges.filter((n) => n.personIds.includes(id)).modify((n) => { n.personIds = n.personIds.filter((p) => p !== id); n.actedOn = true }) // kept, so this week still counts as nudged
    await removeUnusedSkills()
  })
}

/** Tags without blanks or repeats. */
const tidyTags = (tags: string[] = []) => tags.map((x) => x.trim()).filter((x, i, all) => x && all.findIndex((o) => key(o) === key(x)) === i)
/** Other circles without blanks, repeats or the home circle. */
const tidyCircles = (home: string, more: string[] = []) => more.map((c) => c.trim()).filter((c, i, all) => c && key(c) !== key(home) && all.findIndex((o) => key(o) === key(c)) === i)

/** Changes the main relationship type; it is no longer one of the other types. */
export const setRelationship = (id: number, relationshipType: Person['relationshipType']) =>
  db.people.where('id').equals(id).modify((p) => { p.relationshipType = relationshipType; p.otherTypes = (p.otherTypes ?? []).filter((x) => x !== relationshipType) })
/** Moves one person to another home circle. Their other circles stay, minus the new home, unless `others` says what they are. Throws if they are gone. */
export async function setCircle(id: number, circle: string, others?: string[]) {
  await db.transaction('rw', db.people, async () => {
    const p = await db.people.get(id)
    if (!p) throw new Error('This person no longer exists')
    await db.people.update(id, { circle: circle.trim(), otherCircles: tidyCircles(circle, others ?? p.otherCircles) })
  })
}
export const renameCircle = (from: string, to: string) => db.people.filter((p) => circlesOf(p).includes(key(from))).modify((p) => {
  if (key(p.circle) === key(from)) p.circle = to.trim()
  p.otherCircles = tidyCircles(p.circle, (p.otherCircles ?? []).map((c) => key(c) === key(from) ? to.trim() : c))
})

/** Address for a contact detail, or null if it is not a plain phone number, email or web link. */
export function contactHref({ kind, value }: ContactDetail) {
  const v = value.trim()
  if (kind === 'phone') {
    // Two numbers, an extension or a service code (*21#) is shown but not dialled: guessing could call the wrong person.
    const n = v.replace(/^((?:\+|00)[\d\s-]*)\(0\)/, '$1').replace(/[\s().\/\-\u2010-\u2015]/g, '')
    return /^\+?\d{3,15}$/.test(n) ? `tel:${n}` : null
  }
  if (kind === 'email') return /^[^\s@]+@[^\s@]+$/.test(v) ? `mailto:${encodeURIComponent(v).replace('%40', '@')}` : null
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(v) && !/^[^/:]+\.[^/:]+:\d/.test(v) ? v : `https://${v}`)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null
  } catch { return null }
}

/**
 * "This is the same person as…": `gone` becomes part of `keep`. All projects, skills (the higher level), contacts, asks,
 * links, circles and notes are kept; nothing points at `gone` afterwards. Throws if either is missing or they are the same.
 */
export async function mergePeople(keep: number, gone: number) {
  await db.transaction('rw', db.tables, async () => {
    const [a, b] = await Promise.all([db.people.get(keep), db.people.get(gone)])
    if (!a || !b || keep === gone) throw new Error('These two people cannot be combined')
    const both = <T,>(x: T[] = [], y: T[] = [], id: (v: T) => string = String) => [...x, ...y].filter((v, i, all) => all.findIndex((o) => id(o) === id(v)) === i)
    const need = a.need?.trim() ? { need: a.need, needDate: a.needDate } : { need: b.need, needDate: b.needDate }
    await db.people.update(keep, {
      otherCircles: tidyCircles(a.circle, [...a.otherCircles ?? [], b.circle, ...b.otherCircles ?? []]),
      otherTypes: both(a.otherTypes, [b.relationshipType, ...b.otherTypes ?? []]).filter((x) => x !== a.relationshipType),
      contacts: both(a.contacts, b.contacts, (c) => `${c.kind}\n${key(c.value)}`),
      lastContact: a.lastContact > b.lastContact ? a.lastContact : b.lastContact,
      notes: [a.notes.trim(), b.notes.trim()].filter(Boolean).join('\n\n'),
      supportTypes: both(a.supportTypes, b.supportTypes), careerResources: both(a.careerResources, b.careerResources),
      reach: tidyTags([...a.reach ?? [], ...b.reach ?? []]), introduce: tidyTags([...a.introduce ?? [], ...b.introduce ?? []]),
      photo: a.photo ?? b.photo, tieSides: a.tieSides ?? b.tieSides, ...need,
    })
    for (const m of await db.projectMembers.where({ personId: gone }).toArray()) {
      const there = await db.projectMembers.where({ projectId: m.projectId }).filter((x) => x.personId === keep).first()
      const join = (x: string, y: string) => [...new Set([x, y].map((s) => s.trim()).filter(Boolean))].join(', ')
      if (there) { await db.projectMembers.update(there.id, { role: join(there.role, m.role), example: join(there.example, m.example), skillIds: [...new Set([...there.skillIds, ...m.skillIds])] }); await db.projectMembers.delete(m.id) }
      else await db.projectMembers.update(m.id, { personId: keep })
    }
    for (const s of await db.personSkills.where({ personId: gone }).toArray()) {
      const there = await db.personSkills.where({ personId: keep }).filter((x) => x.skillId === s.skillId).first()
      if (there) { await db.personSkills.update(there.id, { level: Math.max(there.level, s.level) as typeof s.level, example: there.example || s.example }); await db.personSkills.delete(s.id) }
      else await db.personSkills.update(s.id, { personId: keep })
    }
    const to = (id: number) => id === gone ? keep : id
    const seen = new Set<string>()
    for (const c of await db.connections.toArray()) {
      const x = to(c.personA), y = to(c.personB), pair = [x, y].sort().join('|')
      if (x === y || seen.has(pair)) await db.connections.delete(c.id) // a link to themselves, or the same link twice
      else { seen.add(pair); if (x !== c.personA || y !== c.personB) await db.connections.update(c.id, { personA: x, personB: y }) }
    }
    await db.asks.where({ personId: gone }).modify({ personId: keep })
    await db.asks.filter((x) => x.referralPersonId === gone).modify({ referralPersonId: keep })
    await db.taskMatches.filter((m) => m.personId === gone).modify({ personId: keep })
    await db.nudges.filter((n) => n.personIds.includes(gone)).modify((n) => { n.personIds = [...new Set(n.personIds.map(to))] })
    for (const table of [db.pairAnswers, db.introductions] as const) {
      await (table as typeof db.pairAnswers).filter((x) => x.a === gone || x.b === gone).modify((x) => { x.a = to(x.a); x.b = to(x.b) })
      await (table as typeof db.pairAnswers).filter((x) => x.a === x.b).delete()
    }
    await db.people.delete(gone)
  })
}
