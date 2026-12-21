import { localDay } from './day'
import { db } from './db'
import type { ContactDetail, Person, PersonSkill, Project, RelationshipType } from './types'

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
}
export interface ProjectDraft extends Pick<Project, 'name' | 'description' | 'start' | 'end' | 'source' | 'rawText'> { people: PersonDraft[] }

export const sameName = (a: string, b: string) => key(a) === key(b)
export const key = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase()

/**
 * Saves what the user confirmed and returns how many people were in it. Known people keep their details and gain
 * new skills, the chosen skill levels, contacts and a later last-contact date. The same new name in several projects
 * becomes one person; twice in one project means two people.
 */
export async function saveProjects(drafts: ProjectDraft[], today = localDay()) {
  return db.transaction('rw', [db.projects, db.people, db.projectMembers, db.skills, db.personSkills], async () => {
    const skillIds = new Map((await db.skills.toArray()).map((s) => [key(s.label), s.id]))
    const created: { id: number; name: string; circle: string }[] = []
    const saved = new Set<number>()
    const levelsSet = new Set<number>()
    for (const { people, ...project } of drafts) {
      const projectId = await db.projects.add({ ...project, name: project.name.trim(), visibility: 'private' })
      const lastContact = project.end > today ? today : project.end
      const inProject = new Set<number>()
      for (const p of people) {
        const same = created.filter((c) => c.name === key(p.name) && !inProject.has(c.id))
        let personId = p.existingId ?? (same.find((c) => c.circle === key(p.circle)) ?? same[0])?.id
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
          }
          personId = await db.people.add(person)
          created.push({ id: personId, name: key(p.name), circle: key(p.circle) })
        }
        inProject.add(personId); saved.add(personId)
        const used = new Set<number>()
        for (const s of p.skills) {
          let skillId = skillIds.get(key(s.label))
          if (skillId === undefined) {
            skillId = await db.skills.add({ label: s.label.trim(), taxonomyRef: '', parentId: null })
            skillIds.set(key(s.label), skillId)
          }
          used.add(skillId)
          const known = await db.personSkills.where({ personId }).filter((x) => x.skillId === skillId).first()
          // Seen in several projects of one save: the highest level counts.
          if (known) await db.personSkills.update(known.id, { level: levelsSet.has(known.id) && known.level > s.level ? known.level : s.level, example: known.example || s.example.trim(), confirmedByUser: true })
          levelsSet.add(known?.id ?? await db.personSkills.add({ personId, skillId, level: s.level, example: s.example.trim(), confirmedByUser: true }))
        }
        await db.projectMembers.add({ projectId, personId, role: p.role.trim(), skillIds: [...used], example: p.example.trim(), confirmedByUser: true })
      }
    }
    return saved.size
  })
}

/** Everyone, by name, with the names of their skills and the level of each. */
export async function listPeople() {
  const [people, skills, links] = await Promise.all([db.people.toArray(), db.skills.toArray(), db.personSkills.toArray()])
  const label = new Map(skills.map((s) => [s.id, s.label]))
  return people
    .map((p) => {
      const own = links.filter((l) => l.personId === p.id)
      return { ...p, skills: own.map((l) => label.get(l.skillId) ?? ''), levels: own.map((l) => l.level) }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}
export const listSkillLabels = async () => (await db.skills.toArray()).map((s) => s.label)
