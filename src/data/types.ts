// Data model. "Dormant" is worked out from lastContact, never stored.
export const relationshipTypes = ['work', 'family', 'friends', 'community', 'other'] as const
export type RelationshipType = (typeof relationshipTypes)[number]
export type Visibility = 'private' | 'public'
export type Rating = 1 | 2 | 3 | 4 | 5
/** The four sides of a tie (Granovetter), each 1 to 5. */
export const tieSides = ['time', 'emotion', 'trust', 'help'] as const
export type TieSide = (typeof tieSides)[number]

/** Phone, email or link. Stays on the device: never put this in an AI request unless the user chose to. */
export interface ContactDetail { kind: 'phone' | 'email' | 'link'; value: string; label?: string }

export interface Person {
  id: number
  name: string
  /** Home circle: where they sit on the map. */
  circle: string
  /** Main relationship type: the colour of their ball. */
  relationshipType: RelationshipType
  /** More circles they belong to (never the home circle). Missing in data from before 22 Dec 2026: read as none. */
  otherCircles?: string[]
  /** More relationship types (never the main one). Missing means none. */
  otherTypes?: RelationshipType[]
  contactFrequency: 'weekly' | 'monthly' | 'yearly' | 'rarely'
  lastContact: string // YYYY-MM-DD, or '' if unknown
  tie: 'strong' | 'weak'
  contacts: ContactDetail[]
  supportTypes: string[]
  careerResources: string[]
  notes: string
  visibility: Visibility
  /** A small JPEG made on the device (see `isPhoto`), or missing. Never sent to Claude. */
  photo?: string
  /** Up to four ratings the user gave or confirmed. Missing ones are worked out from `tie` (see `tieRatings`). */
  tieSides?: Partial<Record<TieSide, Rating>>
  /** Overall closeness, 1 to 5, the average of `tieSides`; sets the distance on the map. `tie` is worked out from it. */
  closeness?: number
  /** Their reach: where they have connections (organisations, sectors, fields). */
  reach?: string[]
  /** Position and influence, 1 to 5. */
  influence?: Rating
  /** Who or what they could introduce the user to. */
  introduce?: string[]
  /** What they are working on now. Never sent to Claude unless a button clearly says so. */
  need?: string
  /** YYYY-MM-DD: when `need` was last written. */
  needDate?: string
}
export interface Project {
  id: number
  name: string
  description: string
  start: string
  end: string
  source: 'spoken' | 'pasted' | 'uploaded' | 'linkedin' | 'typed' | 'sample'
  rawText: string
  visibility: Visibility
}
export interface ProjectMember { id: number; projectId: number; personId: number; role: string; skillIds: number[]; example: string; confirmedByUser: boolean }
export interface Skill { id: number; label: string; taxonomyRef: string; parentId: number | null }
export interface PersonSkill { id: number; personId: number; skillId: number; level: 1 | 2 | 3 | 4; example: string; confirmedByUser: boolean }
export interface Connection { id: number; personA: number; personB: number }
/** Decides whose help comes first: information = people you know less well, support = people close to you, practical = the most skilled. */
export const taskKinds = ['practical', 'information', 'support'] as const
export type TaskKind = (typeof taskKinds)[number]
/** `similar` holds pairs: a needed skill, and another skill that would also do. */
export interface Task { id: number; description: string; date: string; status: 'open' | 'done'; kind: TaskKind; skillIds: number[]; similar: [number, number][] }
export interface TaskMatch { id: number; taskId: number; skillId: number; personId: number | null }
export const askSizes = ['advice', 'small', 'big'] as const
export type AskSize = (typeof askSizes)[number]
/** `skillId` is the skill the task needs, also when the person was found through a similar one. `contactBefore` is the person's
 * "last in touch" from before an answer moved it, or null. */
export interface Ask { id: number; taskId: number; personId: number; skillId: number; size: AskSize; message: string; dateSent: string; outcome: 'helped' | 'declined' | 'no reply' | null; thanked: boolean; contactBefore: string | null; referralPersonId: number | null }
export interface Offer { id: number; skillId: number; description: string }
/** Your answer on whether two skills count as the same for finding help. Stored by name, so it outlives tasks and skills. */
export interface SkillPair { id: number; a: string; b: string; same: boolean }
/** Your answer to "Do they know each other?" when it was not yes (a yes is a Connection). No answer means unknown, never no. */
export interface PairAnswer { id: number; a: number; b: number; answer: 'no' | 'unsure'; date: string }
/** Introducing two people: each is asked first; the introduction only after both say yes. */
export interface Introduction { id: number; a: number; b: number; why: string; answerA: 'yes' | 'no' | null; answerB: 'yes' | 'no' | null; date: string; done: boolean }
export interface Nudge { id: number; type: 'reconnect' | 'introduce'; personIds: number[]; reason: string; dateShown: string; actedOn: boolean }

export interface AllData {
  people: Person[]
  projects: Project[]
  projectMembers: ProjectMember[]
  skills: Skill[]
  personSkills: PersonSkill[]
  connections: Connection[]
  tasks: Task[]
  taskMatches: TaskMatch[]
  asks: Ask[]
  offers: Offer[]
  nudges: Nudge[]
  skillPairs: SkillPair[]
  pairAnswers: PairAnswer[]
  introductions: Introduction[]
}
