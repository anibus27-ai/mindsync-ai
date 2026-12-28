export type EvidenceLevel = 'Strong' | 'Moderate' | 'Emerging'
export type TimeSlot = 'Morning' | 'Midday' | 'Afternoon' | 'Evening'
export type ViewId = 'home' | 'schedule' | 'today' | 'ask'
export type PreferredWindow =
  | 'wake'
  | 'coffee'
  | 'breakfast'
  | 'lunch'
  | 'afternoon'
  | 'dinner'
  | 'bed'
  | 'flexible'

export interface SupplementInfo {
  id: string
  name: string
  aliases: string[]
  evidence: EvidenceLevel
  typicalDose: string
  timingHint: string
  foodPairing: string
  benefits: string[]
  safety: string[]
  stimulant?: boolean
  fatSoluble?: boolean
  sleepSupport?: boolean
  family?: string
  preferredWindow: PreferredWindow
  offsetMinutes?: number
}

export interface Routine {
  wake: string
  coffee: string
  breakfast: string
  lunch: string
  dinner: string
  bed: string
  deepWork: string
}

export interface ScheduleItem {
  id: string
  supplementId: string | null
  name: string
  dose: string
  time: string
  slot: TimeSlot
  foodGuidance: string
  rationale: string
  safetyNotes: string[]
  custom?: boolean
}

export interface ParsedPlan {
  routine: Routine
  items: ScheduleItem[]
  callouts: string[]
  sourceText: string
}

export interface AssistantCard {
  title: string
  evidence?: EvidenceLevel
  typicalDose?: string
  timing?: string
  foodPairing?: string
  benefits?: string[]
  safety?: string[]
  body: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  cards?: AssistantCard[]
}

export interface PersistedState {
  sourceText: string
  routine: Routine | null
  items: ScheduleItem[]
  callouts: string[]
  takenByDate: Record<string, string[]>
  remindersEnabled: boolean
  savedAt: string | null
}
