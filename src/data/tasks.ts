import { describeAsk } from './asks'
import { localDay } from './day'
import { db } from './db'
import { isDormant, loadMap } from './people'
import { key, removeUnusedSkills, skillTables } from './projects'
import type { Person, PersonSkill, Project, ProjectMember, Task, TaskKind } from './types'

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
  return db.transaction('r', [db.tasks, db.people, db.skills, db.personSkills, db.projects, db.projectMembers, db.connections, db.asks, db.skillPairs], async () => {
    const task = await db.tasks.get(id)
    if (!task) return undefined
    const [map, skills, personSkills, projects, members] = await Promise.all([loadMap(), db.skills.toArray(), db.personSkills.toArray(), db.projects.toArray(), db.projectMembers.toArray()])
    const person = new Map(map.people.map((p) => [p.id, p])), label = new Map(skills.map((s) => [s.id, s.label])), project = new Map(projects.map((p) => [p.id, p]))
    const knows = new Map<number, number[]>()
    for (const [a, b] of map.links) { knows.set(a, [...(knows.get(a) ?? []), b]); knows.set(b, [...(knows.get(b) ?? []), a]) }
    const answers = new Map((await db.skillPairs.toArray()).map((p) => [`${p.a}\n${p.b}`, p.same]))
    const answer = (a: string, b: string) => answers.get(pairKey(a, b).join('\n'))
    const held = new Set(personSkills.map((s) => s.skillId))

    const needs = task.skillIds.map((skillId) => {
      const name = label.get(skillId) ?? ''
      const others = skills.filter((s) => s.id !== skillId && held.has(s.id) && key(s.label) !== key(name))
      // Counted as the same: what Claude suggested or you said yes to, unless you said no. Close wording waits for your answer.
      const similar = new Set(task.similar.filter(([need]) => need === skillId).map(([, other]) => other))
      const same = others.filter((s) => answer(name, s.label) ?? similar.has(s.id)).map((s) => s.id)
      const closeIds = others.filter((s) => answer(name, s.label) === undefined && !similar.has(s.id) && closeWording(name, s.label)).map((s) => s.id)
      const found = new Map<number, Match>()
      // The skill itself first, so nobody is listed under a similar skill when they have the real one.
      for (const wanted of [skillId, ...same]) for (const s of personSkills) {
        const p = person.get(s.personId)
        if (s.skillId !== wanted || !p) continue
        const was = found.get(p.id)
        if (was && (!was.via || was.level >= s.level)) continue
        const last = members.filter((m) => m.personId === p.id && m.skillIds.includes(wanted)).map((m) => project.get(m.projectId)!).sort((a, b) => (b.end || b.start).localeCompare(a.end || a.start))[0]
        const friends = isDormant(p, now) ? (knows.get(p.id) ?? []).map((k) => person.get(k)!).filter((f) => f.tie === 'strong' && !isDormant(f, now)) : []
        found.set(p.id, { person: p, skillId: wanted, level: s.level, example: s.example, via: wanted === skillId ? null : label.get(wanted)!, project: last?.name ?? null, introducer: friends.sort((a, b) => b.lastContact.localeCompare(a.lastContact))[0] ?? null })
      }
      const all = rankMatches(task.kind, [...found.values()])
      const close = closeIds.map((id) => ({ skillId: id, label: label.get(id)!, people: personSkills.filter((s) => s.skillId === id && person.has(s.personId) && !found.has(s.personId)).map((s) => person.get(s.personId)!) })).filter((c) => c.people.length)
      // Also those with a skill you said does not count here: your "No" stands.
      const no = new Set(others.filter((s) => answer(name, s.label) === false).map((s) => s.id))
      const near = new Set([...found.keys(), ...close.flatMap((c) => c.people.map((p) => p.id)), ...personSkills.filter((s) => no.has(s.skillId)).map((s) => s.personId)])
      const did = whatTheyDid(map.people, projects, members, name).filter((d) => !near.has(d.person.id))
      const none = !all.length && !close.length && !did.length
      return {
        skillId, label: name, close, chosen: same.map((id) => label.get(id)!),
        matches: all.filter((m) => !isDormant(m.person, now)),
        dormant: all.filter((m) => isDormant(m.person, now)),
        did, // from roles and examples in projects, without AI
        // Nobody has it: only people with a recorded reason to know someone, never just because they know many others.
        mayKnow: none ? mayKnow(map.people.filter((p) => !isDormant(p, now)), name, projects, members) : [],
      }
    })
    const asks = await db.asks.where({ taskId: id }).toArray()
    return { task, needs, asks: asks.map((a) => describeAsk(a, person.get(a.personId)!, needs.find((n) => n.skillId === a.skillId), now)) }
  })
}
export type TaskDetails = NonNullable<Awaited<ReturnType<typeof getTask>>>

/** Words longer than three letters, cut to five, so "venue" finds "venues". */
export const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3).map((w) => w.slice(0, 5))
// Words that say how, not what: "Writing songs" and "Writing grant applications" are not alike.
const general = new Set(['writing', 'planning', 'running', 'making', 'managing', 'doing', 'working', 'using', 'creating', 'building', 'leading', 'organising', 'organizing', 'handling', 'helping', 'giving', 'with', 'from', 'other', 'about', 'skills', 'good',
  'write', 'writes', 'plan', 'plans', 'make', 'makes', 'manage', 'lead', 'leads', 'work', 'works', 'uses', 'create', 'build', 'builds', 'help', 'helps', 'does', 'give', 'gives', 'handle', 'organise', 'organize'].map((w) => w.slice(0, 5)))
const meaningful = (label: string) => new Set(words(label).filter((w) => !general.has(w)))
/** Two skill names that share most of their meaningful words, such as "Grant writing" and "Writing grant applications". */
export function closeWording(a: string, b: string) {
  const x = meaningful(a), y = meaningful(b)
  const shared = [...x].filter((w) => y.has(w)).length
  return shared > 0 && shared * 2 >= Math.min(x.size, y.size)
}

/** Something someone did in a recorded project: their role and example there, the project and its year. */
export interface Did { person: Person; words: string; project: string; year: string }
// Words every project has, so they say nothing about what someone can do.
const projectWords = new Set(['project', 'projects', 'partner', 'partners', 'work', 'package', 'packages', 'activity', 'activities', 'external', 'final'].map((w) => w.slice(0, 5)))
/** The words of a skill to look for in what people did: meaningful words, and short ones in capitals such as VR or AI (not EU or WP). */
function didWords(label: string) {
  const short = capitals(label).filter((w) => w !== 'EU' && w !== 'WP').map((w) => w.toLowerCase())
  return new Set([...[...meaningful(label)].filter((w) => !projectWords.has(w)), ...short])
}
// Short words only when written in capitals, so "IT" does not find "Did it all".
const capitals = (s: string) => s.split(/[^\p{L}\p{N}]+/u).filter((w) => /^[\p{Lu}\p{N}]{2,3}$/u.test(w) && /\p{Lu}/u.test(w))
const tokens = (s: string) => new Set([...words(s), ...capitals(s).map((w) => w.toLowerCase())])
// A role made only of words like these ("Team member", "Partner") says nothing about what someone did.
const roleWords = new Set(['team', 'teams', 'member', 'members', 'staff'].map((w) => w.slice(0, 5)))
const saysSomething = (has: Set<string>) => [...has].some((w) => !projectWords.has(w) && !roleWords.has(w) && !general.has(w))
const yearOf = (p: Project) => (p.start || p.end).slice(0, 4)
const latestFirst = (a: Project, b: Project) => (b.start || b.end).localeCompare(a.start || a.end)
/** Everyone with a recorded role or example, one row each from their latest such project; with a skill, only where a word matches. */
export function whatTheyDid(people: Person[], projects: Project[], members: ProjectMember[], skill?: string): Did[] {
  const wanted = skill === undefined ? null : didWords(skill)
  if (wanted && !wanted.size) return []
  const project = new Map(projects.map((p) => [p.id, p])), person = new Map(people.map((p) => [p.id, p]))
  const rows = new Map<number, Did & { at: Project }>()
  for (const m of members) {
    const text = [m.role, m.example].map((x) => x?.trim()).filter(Boolean).join(' · '), p = person.get(m.personId), pr = project.get(m.projectId)
    if (!text || !p || !pr) continue
    const has = tokens(text)
    if (!saysSomething(has) || (wanted && ![...wanted].some((w) => has.has(w)))) continue
    const was = rows.get(p.id)
    if (!was || latestFirst(pr, was.at) < 0) rows.set(p.id, { person: p, words: text, project: pr.name, year: yearOf(pr), at: pr })
  }
  return [...rows.values()].sort((a, b) => latestFirst(a.at, b.at) || a.person.name.localeCompare(b.person.name)).map(({ at: _, ...d }) => d)
}

const pairKey = (a: string, b: string) => [key(a), key(b)].sort() as [string, string]
/** Remembers whether two skills count as the same when looking for help. */
export async function setSkillPair(a: string, b: string, same: boolean) {
  const [x, y] = pairKey(a, b)
  if (x === y) return
  await db.transaction('rw', db.skillPairs, async () => {
    await db.skillPairs.filter((p) => p.a === x && p.b === y).delete()
    await db.skillPairs.add({ a: x, b: y, same })
  })
}

/** Why someone may know a person with a skill: their reach, a project or a circle whose words match the skill. */
export interface MayKnow { person: Person; by: 'reach' | 'introduce' | 'project' | 'circle'; what: string }
export function mayKnow(people: Person[], skill: string, projects: Project[], members: ProjectMember[], most = 5): MayKnow[] {
  const wanted = meaningful(skill), fits = (s: string) => [...meaningful(s)].some((w) => wanted.has(w))
  const project = new Map(projects.map((p) => [p.id, p]))
  const why = (p: Person): MayKnow | undefined => {
    const tag = p.reach?.find(fits)
    if (tag) return { person: p, by: 'reach', what: tag }
    const intro = p.introduce?.find(fits)
    if (intro) return { person: p, by: 'introduce', what: intro }
    const pr = members.filter((m) => m.personId === p.id).map((m) => project.get(m.projectId)).find((x) => x && (fits(x.name) || fits(x.description)))
    if (pr) return { person: p, by: 'project', what: pr.name }
    const c = [p.circle, ...p.otherCircles ?? []].find((c) => c && fits(c))
    return c ? { person: p, by: 'circle', what: c } : undefined
  }
  const order = { reach: 0, introduce: 0, project: 1, circle: 2 }
  return people.map(why).filter((m) => !!m).sort((a, b) => order[a.by] - order[b.by] || b.person.lastContact.localeCompare(a.person.lastContact) || a.person.name.localeCompare(b.person.name)).slice(0, most)
}

/** Whether someone's reach or introductions name the field of a skill: a shared word, compared by its first 5 letters. */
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

/** "Yes, they can do this": the skill at level 2 ("can do it"), with what they did as the example. Returns what Undo needs, or null if they had it already. */
export async function canDoFromWhatTheyDid(personId: number, skillId: number, example: string) {
  return db.transaction('rw', [db.people, db.skills, db.personSkills], async () => {
    if (!await db.people.get(personId) || !await db.skills.get(skillId)) throw new Error('This person or skill no longer exists')
    if (await db.personSkills.where({ personId }).filter((s) => s.skillId === skillId).count()) return null
    return db.personSkills.add({ personId, skillId, level: 2, example: example.trim(), confirmedByUser: true })
  })
}
/** For "Look through what everyone did": everyone with a recorded role or example, latest project first. */
export async function listWhatEveryoneDid() {
  const [people, projects, members] = await Promise.all([db.people.toArray(), db.projects.toArray(), db.projectMembers.toArray()])
  return whatTheyDid(people, projects, members)
}
/** Undo for the above: only that one skill row goes; the skill name stays while a task needs it. */
export const undoCanDo = (id: number) => db.personSkills.delete(id)
