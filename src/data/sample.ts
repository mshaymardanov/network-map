import { emptyData } from './db'
import type { AllData, RelationshipType } from './types'

// Everyone here is made up. 60 people, so the map has to group them into circles.
const circles: [string, RelationshipType, string][] = [
  ['Old office', 'work', 'Lena Berg,Ben Okafor,Anna Lund,Clara Voss,Oskar Nym,Mira Sand,Tom Hale,Priya Dell,Jon Frost,Ada Quill'],
  ['Harbour project', 'work', 'Dina Marsh,Emil Roth,Farah Bell,Jonas Wick,Sana Pohl,Viktor Ames,Lou Tarn,Ines Vale,Rafi Stone'],
  ['Design course', 'work', 'Nora Finch,Hugo Lark,Tess Moor,Yan Birch,Elif Crane,Paul Reed,Suvi Glen,Omar Pike'],
  ['Family', 'family', 'Rosa Hill,Leo Hill,Nina Hill,Max Hill,Eva Hill,Karl Hill'],
  ['School friends', 'friends', 'Maya Snow,Theo Park,Zoe Lane,Felix Dorn,Iris Webb,Sam Holt,Lily Marsh,Abe Stern'],
  ['Climbing club', 'community', 'Gus Thorn,Hana Ridge,Ivo Cliff,Petra Moss,Kai Slate,Yusra Fern,Bo Heath'],
  ['Choir', 'community', 'Olga Reeve,Milo Harp,Vera Chime,Stan Low,Judy Alt,Remy Bass'],
  ['Around town', 'other', 'Marta Lock,Sven Mill,Dora Well,Hal Gate,Pia Brook,Ned Forge'],
]
const skills = ['Planning events', 'Budgeting', 'Mobile app design', 'Testing apps with users', 'Writing grant applications', 'Photography', 'Web development', 'Negotiating contracts', 'Running workshops', 'Translating', 'Bookkeeping', 'Carpentry']
const projects: [string, string, string, number, string][] = [ // name, start, end, circle, description
  ['Spring open day', '2026-03-02', '2026-05-15', 0, 'An open day for neighbours and partners at the old office.'],
  ['Harbour app pilot', '2026-01-10', '2026-09-30', 1, 'A small app that shows when the harbour ferries leave.'],
  ['Office move', '2025-02-01', '2025-05-20', 0, 'Moving the whole team to a new floor without losing a working day.'],
  ['Climbing wall repair', '2025-06-01', '2025-08-10', 5, 'New holds and mats for the club wall.'],
  ['Winter concert', '2024-10-01', '2024-12-18', 6, 'The choir concert in the town hall.'],
]

export function sampleData(now = new Date()): AllData {
  const d = emptyData()
  const daysAgo = (n: number) => new Date(now.getTime() - n * 864e5).toISOString().slice(0, 10)
  skills.forEach((label, i) => d.skills.push({ id: i + 1, label, taxonomyRef: '', parentId: null }))
  const members = circles.map(([circle, relationshipType, names]) => names.split(',').map((name, i) => {
    const id = d.people.length + 1
    const tie = i < 3 ? 'strong' : 'weak'
    d.people.push({
      id, name, circle, relationshipType, tie,
      contactFrequency: i < 2 ? 'weekly' : i < 4 ? 'monthly' : i < 6 ? 'yearly' : 'rarely',
      lastContact: daysAgo(i === 2 ? 500 : 5 + i * 60), // the third person in each circle is a dormant tie
      contacts: i ? [] : [{ kind: 'phone', value: '+358 00 000 0000' }, { kind: 'email', value: `${name.split(' ')[0].toLowerCase()}@example.com` }, { kind: 'link', value: 'https://example.com', label: 'LinkedIn' }],
      supportTypes: [], careerResources: [], notes: '', visibility: 'private',
    })
    const skillId = (id * 5) % skills.length + 1
    d.personSkills.push({ id, personId: id, skillId, level: (((id + Math.floor(id / skills.length)) % 4) + 1) as 1 | 2 | 3 | 4 /* + id / 12: otherwise everyone with one skill has the same level */, example: `Known for ${skills[skillId - 1].toLowerCase()}`, confirmedByUser: true })
    return id
  }))
  const connect = (personA: number, personB: number) => d.connections.push({ id: d.connections.length + 1, personA, personB })
  for (const m of members) m.forEach((id, i) => { if (i) connect(m[0], id); if (i > 1 && i % 2) connect(m[i - 1], id) })
  for (const other of members[1].slice(0, 3)) connect(members[0][0], other) // Lena links two circles
  // Some people belong to more than one circle or kind of relationship.
  const who = (name: string) => d.people.find((p) => p.name === name)!
  who('Ned Forge').otherCircles = ['Choir'] // Ned links Around town and Choir
  who('Olga Reeve').otherTypes = ['friends']
  who('Ben Okafor').otherTypes = ['friends']
  who('Rosa Hill').otherTypes = ['community']
  // One filled-in profile: the four sides of the tie, their reach and what they are working on (all made up).
  Object.assign(who('Lena Berg'), {
    tieSides: { time: 4, emotion: 5, trust: 4, help: 3 }, closeness: 4,
    reach: ['City library', 'Local newspaper', 'Publishing'], influence: 4, introduce: ['Editors at the newspaper', 'The library board'],
    need: 'Looking for a venue for a small book launch in the spring.', needDate: daysAgo(30),
  })
  who('Sana Pohl').reach = ['Event venues', 'Harbour businesses'] // she could help Lena find a venue, and they do not know each other
  Object.assign(who('Ben Okafor'), { reach: ['Health care', 'Sports clubs'], influence: 2, need: 'Training for a half marathon; would love a running partner.', needDate: daysAgo(220) })
  projects.forEach(([name, start, end, c, description], p) => {
    d.projects.push({ id: p + 1, name, description, start, end, source: 'sample', rawText: '', visibility: 'private' })
    members[c].slice(0, 5).forEach((personId, i) => {
      const skillId = d.personSkills[personId - 1].skillId
      d.projectMembers.push({ id: d.projectMembers.length + 1, projectId: p + 1, personId, role: i ? 'Team member' : 'Lead', skillIds: [skillId], example: `${skills[skillId - 1]} for ${name}`, confirmedByUser: true })
    })
  })
  return d
}
