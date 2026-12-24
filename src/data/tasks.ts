import { describeAsk } from './asks'
import { localDay } from './day'
import { db } from './db'
import { findBridges, isDormant, loadMap } from './people'
import { key, removeUnusedSkills, skillTables } from './projects'
import type { Person, PersonSkill, Task, TaskKind } from './types'

/** Someone who can help with one needed skill. `via` is set when they have a similar skill, not the skill itself; `skillId` is the one they have. */
export interface Match { person: Person; skillId: number; level: PersonSkill['level']; example: string; via: string | null; project: string | null; introducer: Person | null }

/**
 * Best helpers first: skill level, plus a head start for the kind of tie that suits the task. For news and opportunities
 * that is someone you know less well, for support someone close. A similar skill counts a bit less. People not seen for a
 * year are listed apart from the others, so together with this rule "moderately weak" ties come first for news.
 */
export function rankMatches<M extends Pick<Match, 'person' | 'level' | 'via'>>(kind: TaskKind, matches: M[]) {
  const suits = ({ person: p }: M) => (kind === 'information' && p.tie === 'weak') || (kind === 'support' && p.tie === 'strong')
  const score = (m: M) => m.level + (suits(m) ? 2 : 0) - (m.via ? 1 : 0)
  return [...matches].sort((a, b) => score(b) - score(a) || +(b.person.tie === 'strong') - +(a.person.tie === 'strong') || b.person.lastContact.localeCompare(a.person.lastContact) || a.person.name.localeCompare(b.person.name))
}

export async function saveTask({ description, kind, needs }: { description: string; kind: TaskKind; needs: { label: string; similar: string[] }[] }) {
  return db.transaction('rw', [db.tasks, db.skills], async () => {
    const known = new Map((await db.skills.toArray()).map((s) => [key(s.label), s.id]))
    const skillIds: number[] = [], similar: [number, number][] = []
    for (const n of needs) {
      if (!n.label.trim()) continue
      const id = known.get(key(n.label)) ?? await db.skills.add({ label: n.label.trim(), taxonomyRef: '', parentId: null })
      known.set(key(n.label), id)
      if (skillIds.includes(id)) continue
      skillIds.push(id)
      for (const s of n.similar) { const other = known.get(key(s)); if (other !== undefined && other !== id) similar.push([id, other]) }
    }
    return db.tasks.add({ description: description.trim(), date: localDay(), status: 'open', kind, skillIds, similar })
  })
}

/** A task with, for each needed skill, who can help. Worked out fresh each time, so new people show up by themselves. */
export async function getTask(id: number, now = new Date()) {
  return db.transaction('r', [db.tasks, db.people, db.skills, db.personSkills, db.projects, db.projectMembers, db.connections, db.asks], async () => {
    const task = await db.tasks.get(id)
    if (!task) return undefined
    const [map, skills, personSkills, projects, members] = await Promise.all([loadMap(), db.skills.toArray(), db.personSkills.toArray(), db.projects.toArray(), db.projectMembers.toArray()])
    const person = new Map(map.people.map((p) => [p.id, p])), label = new Map(skills.map((s) => [s.id, s.label])), project = new Map(projects.map((p) => [p.id, p]))
    const knows = new Map<number, number[]>()
    for (const [a, b] of map.links) { knows.set(a, [...(knows.get(a) ?? []), b]); knows.set(b, [...(knows.get(b) ?? []), a]) }
    const bridges = findBridges(map)

    const needs = task.skillIds.map((skillId) => {
      const found = new Map<number, Match>()
      // The skill itself first, so nobody is listed under a similar skill when they have the real one.
      for (const wanted of [skillId, ...task.similar.filter(([need]) => need === skillId).map(([, other]) => other)]) for (const s of personSkills) {
        const p = person.get(s.personId)
        if (s.skillId !== wanted || !p) continue
        const was = found.get(p.id)
        if (was && (!was.via || was.level >= s.level)) continue
        const last = members.filter((m) => m.personId === p.id && m.skillIds.includes(wanted)).map((m) => project.get(m.projectId)!).sort((a, b) => (b.end || b.start).localeCompare(a.end || a.start))[0]
        const friends = isDormant(p, now) ? (knows.get(p.id) ?? []).map((k) => person.get(k)!).filter((f) => f.tie === 'strong' && !isDormant(f, now)) : []
        found.set(p.id, { person: p, skillId: wanted, level: s.level, example: s.example, via: wanted === skillId ? null : label.get(wanted)!, project: last?.name ?? null, introducer: friends.sort((a, b) => b.lastContact.localeCompare(a.lastContact))[0] ?? null })
      }
      const all = rankMatches(task.kind, [...found.values()])
      return {
        skillId, label: label.get(skillId) ?? '',
        matches: all.filter((m) => !isDormant(m.person, now)),
        dormant: all.filter((m) => isDormant(m.person, now)),
        // Nobody has it: the people who know the most others, those who link circles first, may know someone.
        mayKnow: all.length ? [] : map.people.filter((p) => !isDormant(p, now) && knows.has(p.id))
          .sort((a, b) => (bridges.get(b.id)?.length ?? 0) - (bridges.get(a.id)?.length ?? 0) || knows.get(b.id)!.length - knows.get(a.id)!.length || a.name.localeCompare(b.name)).slice(0, 3),
        // Nobody has it: people whose reach (connections, introductions) covers the field.
        byReach: all.length ? [] : map.people.filter((p) => !isDormant(p, now) && reaches(p, label.get(skillId) ?? '')).slice(0, 5),
      }
    })
    const asks = await db.asks.where({ taskId: id }).toArray()
    return { task, needs, asks: asks.map((a) => describeAsk(a, person.get(a.personId)!, needs.find((n) => n.skillId === a.skillId), now)) }
  })
}
export type TaskDetails = NonNullable<Awaited<ReturnType<typeof getTask>>>

/** Whether someone's reach or introductions name the field of a skill: a shared word, compared by its first 5 letters. */
/** Words longer than three letters, cut to five, so "venue" finds "venues". */
export const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3).map((w) => w.slice(0, 5))
export function reaches(p: Pick<Person, 'reach' | 'introduce'>, skill: string) {
  const wanted = new Set(words(skill))
  return [...p.reach ?? [], ...p.introduce ?? []].some((tag) => words(tag).some((w) => wanted.has(w)))
}

/** Open tasks first, newest first. */
export const listTasks = async () => (await db.tasks.toArray()).sort((a, b) => +(a.status === 'done') - +(b.status === 'done') || b.id - a.id)
export const updateTask = (id: number, part: Partial<Pick<Task, 'kind' | 'status'>>) => db.tasks.update(id, part)
export async function deleteTask(id: number) {
  await db.transaction('rw', [...skillTables, db.asks], async () => {
    await db.tasks.delete(id)
    await db.taskMatches.where({ taskId: id }).delete()
    await db.asks.where({ taskId: id }).delete()
    await removeUnusedSkills()
  })
}
