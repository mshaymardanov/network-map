import { localDay } from './day'
import { db, keepStorage, removeSample } from './db'
import { closenessOf, tieFrom } from './tie'
import type { ContactDetail, Person, PersonSkill, Project, ProjectMember, RelationshipType } from './types'

export interface SkillDraft { label: string; level: PersonSkill['level']; example: string }
export interface PersonDraft {
  existingId: number | null // set when this is someone already in the app
  name: string
  circle: string
  relationshipType: RelationshipType
  role: string
  example: string
  skills: SkillDraft[]
  contacts: ContactDetail[]
  /** Claude's guess at the four tie ratings. Saved only for a new person, and only when the user ticked `useSides`. */
  tieSides?: Person['tieSides']
  useSides?: boolean
}
export interface ProjectDraft extends Pick<Project, 'name' | 'description' | 'start' | 'end' | 'source' | 'rawText'> { people: PersonDraft[] }

export const sameName = (a: string, b: string) => key(a) === key(b)
export const key = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
/** The skill with this name, made when new. A spelling with capitals replaces one in small letters only ("vr" → "VR"), never the other way. */
export async function skillFor(label: string, known: Map<string, number>) {
  const typed = label.trim(), id = known.get(key(label))
  if (id === undefined) { const made = await db.skills.add({ label: typed, taxonomyRef: '', parentId: null }); known.set(key(label), made); return made }
  const old = typed !== typed.toLocaleLowerCase() ? await db.skills.get(id) : undefined
  if (old && old.label === old.label.toLocaleLowerCase()) await db.skills.update(id, { label: typed })
  return id
}
// Titles in front of a name: left out when looking for the same person and for the first name. The name stays as typed.
const titles = /^(?:(?:dr|prof|mr|ms|mrs)\.?\s+)+/i
const untitled = (name: string) => { const n = name.trim(); return n.replace(titles, '') || n }
/** A person's name for finding the same person: "Dr. Piotr Zielny" and "piotr zielny" are one. */
export const personKey = (name: string) => key(untitled(name).replace(/\./g, ' '))
/** The first name, without a title: "Dr. Piotr Zielny" → "Piotr". */
export const firstName = (name: string) => untitled(name).split(/\s+/)[0] ?? ''

/**
 * Saves what the user confirmed and returns how many people were in it. Known people keep their details and gain
 * new skills, the chosen skill levels, contacts and a later last-contact date. The same new name in several projects
 * becomes one person; twice in one project means two people.
 */
export async function saveProjects(drafts: ProjectDraft[], today = localDay()) {
  const count = await db.transaction('rw', db.tables, async () => {
    const fresh = await removeSample() // real people are never mixed with the made-up ones
    const skillIds = new Map((await db.skills.toArray()).map((s) => [key(s.label), s.id]))
    const created: { id: number; name: string; circle: string }[] = []
    const saved = new Set<number>()
    const levelsSet = new Set<number>()
    for (const { people, ...project } of drafts) {
      const projectId = await db.projects.add({ ...project, name: project.name.trim(), visibility: 'private' })
      const lastContact = project.end > today ? today : project.end
      const inProject = new Set<number>()
      for (const p of people) {
        const same = created.filter((c) => c.name === personKey(p.name) && !inProject.has(c.id))
        let personId = (fresh ? null : p.existingId) ?? (same.find((c) => c.circle === key(p.circle)) ?? same[0])?.id
        const old = personId === undefined ? undefined : await db.people.get(personId)
        if (old) {
          const isNew = (c: ContactDetail) => !old.contacts.some((o) => o.kind === c.kind && key(o.value) === key(c.value))
          await db.people.update(old.id, {
            lastContact: lastContact > old.lastContact ? lastContact : old.lastContact,
            contacts: [...old.contacts, ...p.contacts.filter(isNew)],
          })
          personId = old.id
        } else {
          const person: Omit<Person, 'id'> = {
            name: p.name.trim(), circle: p.circle.trim(), relationshipType: p.relationshipType, contacts: p.contacts, lastContact,
            contactFrequency: 'rarely', tie: 'weak', supportTypes: [], careerResources: [], notes: '', visibility: 'private',
            ...(p.useSides && p.tieSides && Object.keys(p.tieSides).length ? { tieSides: p.tieSides, closeness: closenessOf({ tie: 'weak', tieSides: p.tieSides }), tie: tieFrom(closenessOf({ tie: 'weak', tieSides: p.tieSides })) } : {}),
          }
          personId = await db.people.add(person)
          created.push({ id: personId, name: personKey(p.name), circle: key(p.circle) })
        }
        inProject.add(personId); saved.add(personId)
        const used = new Set<number>()
        for (const s of p.skills) {
          const skillId = await skillFor(s.label, skillIds)
          used.add(skillId)
          const known = await db.personSkills.where({ personId }).filter((x) => x.skillId === skillId).first()
          // Seen in several projects of one save: the highest level counts.
          if (known) await db.personSkills.update(known.id, { level: levelsSet.has(known.id) && known.level > s.level ? known.level : s.level, example: known.example || s.example.trim(), confirmedByUser: true })
          levelsSet.add(known?.id ?? await db.personSkills.add({ personId, skillId, level: s.level, example: s.example.trim(), confirmedByUser: true }))
        }
        // The same known person on two rows of one project is one member, with both roles and all skills.
        const twice = await db.projectMembers.where({ projectId }).filter((m) => m.personId === personId).first()
        const join = (a: string, b: string) => [...new Set([a, b.trim()].filter(Boolean))].join(', ')
        if (twice) await db.projectMembers.update(twice.id, { role: join(twice.role, p.role), skillIds: [...new Set([...twice.skillIds, ...used])], example: join(twice.example, p.example) })
        else await db.projectMembers.add({ projectId, personId, role: p.role.trim(), skillIds: [...used], example: p.example.trim(), confirmedByUser: true })
      }
    }
    return saved.size
  })
  void keepStorage() // real data now: ask the browser to keep it (it may decide quietly)
  return count
}

/** Everyone, by name, with the names of their skills and the level of each. */
export async function listPeople() {
  const [people, skills, links, members] = await Promise.all([db.people.toArray(), db.skills.toArray(), db.personSkills.toArray(), db.projectMembers.toArray()])
  const label = new Map(skills.map((s) => [s.id, s.label]))
  return people
    .map((p) => {
      const own = links.filter((l) => l.personId === p.id)
      const did = members.filter((m) => m.personId === p.id).flatMap((m) => [m.role, m.example]).filter((x) => x?.trim()) // roles and examples, for the search
      return { ...p, skills: own.map((l) => label.get(l.skillId) ?? ''), levels: own.map((l) => l.level), did }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** One project with everyone who took part: their role and the skills they used in it. */
export async function getProject(id: number) {
  return db.transaction('r', [db.projects, db.projectMembers, db.people, db.skills], async () => {
    const project = await db.projects.get(id)
    if (!project) return undefined
    const label = new Map((await db.skills.toArray()).map((s) => [s.id, s.label]))
    const members = await Promise.all((await db.projectMembers.where({ projectId: id }).toArray()).map(async (m) => ({
      personId: m.personId, name: (await db.people.get(m.personId))?.name ?? '', role: m.role, used: m.skillIds.map((s) => label.get(s) ?? '').filter(Boolean),
    })))
    return { project, members: members.filter((m) => m.name).sort((a, b) => a.name.localeCompare(b.name)) }
  })
}
export type ProjectDetails = NonNullable<Awaited<ReturnType<typeof getProject>>>

/** Every project, newest first (by end date, else start date, else when it was added), with who took part. */
export async function listProjects() {
  const [projects, members] = await Promise.all([db.projects.toArray(), db.projectMembers.toArray()])
  const when = (p: Project) => p.end || p.start
  return projects
    .map((p) => ({ ...p, people: [...new Set(members.filter((m) => m.projectId === p.id).map((m) => m.personId))] }))
    .sort((a, b) => when(b).localeCompare(when(a)) || b.id - a.id)
}

/** Changes a project's name, description and dates. */
export async function updateProject(id: number, change: Pick<Project, 'name' | 'description' | 'start' | 'end'>) {
  if (!(await db.projects.update(id, { ...change, name: change.name.trim(), description: change.description.trim() }))) throw new Error('This project is no longer in the app')
}

/** Names of the skills at least one person has. */
export async function listUsedSkills() {
  const used = new Set((await db.personSkills.toArray()).map((s) => s.skillId))
  return (await db.skills.toArray()).filter((s) => used.has(s.id)).map((s) => s.label)
}

/** Deletes skills nothing points to any more. Call it inside a transaction on `skillTables`. */
export async function removeUnusedSkills() {
  const [personSkills, members, tasks, matches, offers, skills] = await Promise.all([db.personSkills.toArray(), db.projectMembers.toArray(), db.tasks.toArray(), db.taskMatches.toArray(), db.offers.toArray(), db.skills.toArray()])
  const used = new Set([...personSkills, ...matches, ...offers].map((x) => x.skillId).concat(members.flatMap((m) => m.skillIds), tasks.flatMap((x) => [...x.skillIds, ...x.similar.flat()]), skills.flatMap((s) => s.parentId ?? [])))
  await db.skills.bulkDelete(skills.filter((s) => !used.has(s.id)).map((s) => s.id))
}
export const skillTables = [db.skills, db.personSkills, db.projectMembers, db.tasks, db.taskMatches, db.offers]

/** Stage 3.3 time travel: one step per month in which a recorded project started (or ended, when it has no start), oldest first,
 * with everyone who had been in a project by then. Projects without a date are left out and counted. Recorded projects only. */
export async function timeline() {
  const [projects, members] = await Promise.all([db.projects.toArray(), db.projectMembers.toArray()])
  const month = (p: { start: string; end: string }) => [p.start, p.end].find((d) => /^\d{4}-(0[1-9]|1[0-2])/.test(d))?.slice(0, 7) // a real month only, also from an old backup
  const dated = projects.filter((p) => month(p)).sort((a, b) => month(a)!.localeCompare(month(b)!))
  const steps = [...new Set(dated.map((p) => month(p)!))].map((m) => {
    const sofar = dated.filter((p) => month(p)! <= m)
    return { month: m, projects: sofar.length, newest: sofar.filter((p) => month(p) === m).map((p) => p.name), people: [...new Set(members.filter((x) => sofar.some((p) => p.id === x.projectId)).map((x) => x.personId))] }
  })
  return { steps, undated: projects.length - dated.length }
}

/** How many projects are shown as circles when the map is grouped by project; people whose latest one is older sit together under "earlier". */
export const PROJECT_CIRCLES = 12
const dated = (p: Project) => p.start || p.end
/**
 * The map grouped by project, worked out each time from projectMembers: each person once, in the latest project you shared
 * (`home`), with their other projects (`others`); 'earlier' stands for the projects past the newest `most`. `count`: how many
 * recorded projects together. `named`: up to five repeat partners (three or more projects) whose first name always shows.
 */
export function groupByProject(projects: Project[], members: ProjectMember[], most = PROJECT_CIRCLES) {
  const order = [...projects].sort((a, b) => dated(b).localeCompare(dated(a)) || b.id - a.id) // latest first, undated last
  const shown = new Set(order.slice(0, most).map((p) => p.id)), rank = new Map(order.map((p, i) => [p.id, i]))
  const where = (id: number): number | 'earlier' => shown.has(id) ? id : 'earlier'
  const mine = new Map<number, Project[]>()
  for (const m of members) { const p = projects.find((x) => x.id === m.projectId); if (p && !mine.get(m.personId)?.includes(p)) mine.set(m.personId, [...mine.get(m.personId) ?? [], p]) }
  const people = new Map<number, { home: number | 'earlier'; others: (number | 'earlier')[]; count: number; projects: Project[] }>()
  for (const [id, list] of mine) {
    list.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!)
    const home = where(list[0].id)
    people.set(id, { home, others: [...new Set(list.slice(1).map((p) => where(p.id)))].filter((x) => x !== home), count: list.length, projects: list })
  }
  const named = [...people].filter(([, g]) => g.count >= 3).sort(([, a], [, b]) => b.count - a.count || rank.get(a.projects[0].id)! - rank.get(b.projects[0].id)!).slice(0, 5).map(([id]) => id)
  return { people, named: new Set(named), circles: order.slice(0, most), earlier: order.length > most }
}
/** Loads what `groupByProject` needs. */
export async function projectGroups() {
  const [projects, members] = await Promise.all([db.projects.toArray(), db.projectMembers.toArray()])
  return groupByProject(projects, members)
}
