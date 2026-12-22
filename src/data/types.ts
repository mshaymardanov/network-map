// Data model. "Dormant" is worked out from lastContact, never stored.
export const relationshipTypes = ['work', 'family', 'friends', 'community', 'other'] as const
export type RelationshipType = (typeof relationshipTypes)[number]
export type Visibility = 'private' | 'public'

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
}
export interface Project {
  id: number
  name: string
  description: string
  start: string
  end: string
  source: 'spoken' | 'pasted' | 'uploaded' | 'linkedin' | 'typed'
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
}
