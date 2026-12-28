import { KNOWLEDGE } from '../data/knowledge'
import type { ParsedPlan, Routine, ScheduleItem, SupplementInfo } from '../types'
import { addMinutes, compareTimes, slotForTime, toMinutes, uid } from './time'

const DEFAULT_ROUTINE: Routine = {
  wake: '07:00',
  coffee: '07:15',
  breakfast: '08:00',
  lunch: '12:30',
  dinner: '19:00',
  bed: '22:30',
  deepWork: '09:00–12:00',
}

const STOP_NAMES = new Set([
  'i',
  'i take',
  'take',
  'and',
  'with',
  'with dinner',
  'with breakfast',
  'with lunch',
  'about',
  'daily',
  'stack',
  'morning',
  'evening',
  'lunch',
  'dinner',
  'breakfast',
  'coffee',
  'bed',
  'before bed',
  'minutes before bed',
  'about 45 minutes before bed',
])

interface TimeHit {
  minutes: number
  index: number
  raw: string
}

interface MatchHit {
  info: SupplementInfo | null
  name: string
  start: number
  end: number
  dose: string
  custom: boolean
}

interface NormalizedText {
  original: string
  norm: string
  map: number[]
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function normalizeWithMap(text: string): NormalizedText {
  let norm = ''
  const map: number[] = []
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === "'" || ch === '’') continue
    norm += ch.toLowerCase()
    map.push(i)
  }
  return { original: text, norm, map }
}

function aliasPattern(alias: string): RegExp {
  const cleaned = alias.toLowerCase().replace(/['’]/g, '')
  const parts = cleaned.split(/[\s\-/+]+/).filter(Boolean).map(escapeRegExp)
  return new RegExp(`\\b${parts.join('[\\s\\-/+]*')}\\b`, 'gi')
}

function parseClock(
  hourRaw: string,
  minuteRaw: string | undefined,
  meridiem: string | undefined,
  context: string,
): number | null {
  let hour = Number(hourRaw)
  const minute = minuteRaw ? Number(minuteRaw) : 0
  if (Number.isNaN(hour) || Number.isNaN(minute) || minute > 59) return null
  const mer = meridiem?.toLowerCase().replace(/\./g, '')
  if (mer === 'pm' && hour < 12) hour += 12
  if (mer === 'am' && hour === 12) hour = 0
  if (!mer) {
    if (hour > 23) return null
    const eveningContext = /(bed|sleep|lights out|dinner|evening|night)/.test(context)
    const morningContext = /(wake|get up|coffee|breakfast|morning|deep work)/.test(context)
    if (hour <= 11 && eveningContext && !morningContext) hour += 12
  }
  if (hour > 23) return null
  return hour * 60 + minute
}

function collectTimes(text: string): TimeHit[] {
  const hits: TimeHit[] = []
  const lower = text.toLowerCase()
  const clock = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\b/gi
  let match: RegExpExecArray | null
  while ((match = clock.exec(text))) {
    const raw = match[0]
    const hasMeridiem = Boolean(match[3])
    const hasColon = raw.includes(':')
    if (!hasMeridiem && !hasColon) continue
    const around = lower.slice(Math.max(0, match.index - 24), match.index)
    const after = lower.slice(match.index + raw.length, match.index + raw.length + 16)
    if (/\b\d+\s*(mg|g|mcg|iu)\b/.test(raw)) continue
    const minutes = parseClock(match[1], match[2], match[3], `${around} ${after}`)
    if (minutes === null) continue
    hits.push({ minutes, index: match.index, raw })
  }
  const bare = /\b(?:at|around|by)\s+(\d{1,2})(?!:)\b(?!\s*(?:a\.?m\.?|p\.?m\.?|mg|g|mcg|iu))/gi
  while ((match = bare.exec(text))) {
    const hourIndex = match.index + match[0].lastIndexOf(match[1])
    if (hits.some((hit) => Math.abs(hit.index - hourIndex) < 2)) continue
    const around = lower.slice(Math.max(0, match.index - 24), match.index)
    const minutes = parseClock(match[1], undefined, undefined, around)
    if (minutes === null) continue
    hits.push({ minutes, index: hourIndex, raw: match[1] })
  }
  const named = /\b(noon|midnight)\b/gi
  while ((match = named.exec(text))) {
    hits.push({
      minutes: match[1].toLowerCase() === 'noon' ? 12 * 60 : 0,
      index: match.index,
      raw: match[0],
    })
  }
  return hits
}

function minutesToHhmm(total: number): string {
  const wrapped = ((total % 1440) + 1440) % 1440
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`
}

function timeForKeyword(text: string, hits: TimeHit[], pattern: RegExp): string | null {
  const found = pattern.exec(text.toLowerCase())
  if (!found) return null
  const start = found.index
  const end = found.index + found[0].length
  const after = hits
    .filter((hit) => hit.index >= start && hit.index <= end + 16)
    .sort((a, b) => a.index - b.index)[0]
  if (after) return minutesToHhmm(after.minutes)
  const before = hits
    .filter((hit) => hit.index < start && start - (hit.index + hit.raw.length) <= 8)
    .sort((a, b) => b.index - a.index)[0]
  return before ? minutesToHhmm(before.minutes) : null
}

function extractRoutine(text: string): Routine {
  const hits = collectTimes(text)
  const routine = { ...DEFAULT_ROUTINE }
  const wake = timeForKeyword(text, hits, /\b(wake(?:s| up)?|get up)\b/)
  const coffee = timeForKeyword(text, hits, /\bcoffee\b/)
  const breakfast = timeForKeyword(text, hits, /\bbreakfast\b/)
  const lunch = timeForKeyword(text, hits, /\blunch\b/)
  const dinner = timeForKeyword(text, hits, /\b(dinner|supper)\b/)
  const bed = timeForKeyword(text, hits, /\b(bed(?:time)?|sleep by|lights out|asleep)\b/)

  if (wake) routine.wake = wake
  routine.coffee = coffee ?? addMinutes(routine.wake, 15)
  routine.breakfast = breakfast ?? addMinutes(routine.wake, 45)
  if (lunch) routine.lunch = lunch
  if (dinner) routine.dinner = dinner
  if (bed) routine.bed = bed

  const work = text.toLowerCase().match(/deep work[^.\n]{0,36}/)
  if (work) routine.deepWork = work[0].replace(/\s+/g, ' ').trim()

  if (toMinutes(routine.coffee) < toMinutes(routine.wake)) routine.coffee = addMinutes(routine.wake, 15)
  if (toMinutes(routine.breakfast) < toMinutes(routine.wake)) routine.breakfast = addMinutes(routine.wake, 45)
  if (toMinutes(routine.bed) <= toMinutes(routine.dinner) && !bed) routine.bed = DEFAULT_ROUTINE.bed
  return routine
}

function formatDose(amount: string, unit: string): string {
  const normalized = unit.toLowerCase().replace('i.u.', 'iu')
  return `${amount} ${normalized === 'iu' ? 'IU' : normalized}`
}

function extractDose(text: string, start: number, end: number): string {
  const before = text.slice(Math.max(0, start - 18), start)
  const after = text.slice(end, Math.min(text.length, end + 18))
  const beforeMatch = before.match(/(\d+(?:\.\d+)?)\s*(mg|g|mcg|µg|iu|i\.u\.|capsules?|caps?|scoops?|tablets?|softgels?)\s*(?:of\s*)?$/i)
  if (beforeMatch) return formatDose(beforeMatch[1], beforeMatch[2])
  const afterMatch = after.match(/^\s*(\d+(?:\.\d+)?)\s*(mg|g|mcg|µg|iu|i\.u\.|capsules?|caps?|scoops?|tablets?|softgels?)\b/i)
  if (afterMatch) return formatDose(afterMatch[1], afterMatch[2])
  return ''
}

function originalIndex(map: number[], normIndex: number, fallback: number): number {
  if (normIndex < 0) return 0
  if (normIndex >= map.length) return fallback
  return map[normIndex]
}

function findKnownMatches(text: string): MatchHit[] {
  const { norm, map } = normalizeWithMap(text)
  const hits: MatchHit[] = []
  const occupied: Array<[number, number]> = []
  const overlaps = (start: number, end: number) => occupied.some(([a, b]) => start < b && end > a)

  const catalog = [...KNOWLEDGE].sort(
    (a, b) => Math.max(...b.aliases.map((alias) => alias.length)) - Math.max(...a.aliases.map((alias) => alias.length)),
  )

  for (const info of catalog) {
    const aliases = [...info.aliases].sort((a, b) => b.length - a.length)
    for (const alias of aliases) {
      const pattern = aliasPattern(alias)
      let match: RegExpExecArray | null
      while ((match = pattern.exec(norm))) {
        const normStart = match.index
        const normEnd = normStart + match[0].length
        if (overlaps(normStart, normEnd)) continue
        occupied.push([normStart, normEnd])
        const start = originalIndex(map, normStart, 0)
        const end = originalIndex(map, normEnd - 1, text.length - 1) + 1
        hits.push({
          info,
          name: info.name,
          start,
          end,
          dose: extractDose(text, start, end) || info.typicalDose,
          custom: false,
        })
      }
    }
  }
  return hits
}

function cleanCustomName(name: string): string | null {
  const trimmed = name.replace(/\s+/g, ' ').trim()
  const lower = trimmed.toLowerCase()
  if (trimmed.length < 3 || STOP_NAMES.has(lower)) return null
  if (/\b(take|with|before|after|minutes|breakfast|dinner|lunch|coffee|bed|morning|evening|daily|stack|and)\b/.test(lower)) {
    return null
  }
  if (KNOWLEDGE.some((item) => item.aliases.some((alias) => aliasPattern(alias).test(lower.replace(/['’]/g, ''))))) return null
  return trimmed.replace(/\b\w/g, (char) => char.toUpperCase())
}

function findCustomMatches(text: string, known: MatchHit[]): MatchHit[] {
  const occupied = known.map((hit) => [hit.start, hit.end] as [number, number])
  const overlaps = (start: number, end: number) => occupied.some(([a, b]) => start < b && end > a)
  const hits: MatchHit[] = []
  const patterns = [
    /(\d+(?:\.\d+)?)\s*(mg|g|mcg|iu)\s+(?:of\s+)?([A-Za-z][A-Za-z0-9+-]{2,30}(?:\s+[A-Za-z][A-Za-z0-9+-]{2,20}){0,2})/gi,
    /\b([A-Z][A-Za-z0-9+-]{2,}(?:\s+[A-Z][A-Za-z0-9+-]{2,}){0,2})\s+(\d+(?:\.\d+)?)\s*(mg|g|mcg|iu)\b/g,
  ]

  for (const [index, pattern] of patterns.entries()) {
    let match: RegExpExecArray | null
    while ((match = pattern.exec(text))) {
      const start = match.index
      const end = start + match[0].length
      if (overlaps(start, end)) continue
      const rawName = index === 0 ? match[3] : match[1]
      const name = cleanCustomName(rawName)
      if (!name) continue
      occupied.push([start, end])
      const dose = index === 0 ? formatDose(match[1], match[2]) : formatDose(match[2], match[3])
      hits.push({ info: null, name, start, end, dose, custom: true })
    }
  }
  return hits
}

function windowTime(info: SupplementInfo | null, routine: Routine): string {
  if (!info) return routine.breakfast
  const offset = info.offsetMinutes ?? 0
  switch (info.preferredWindow) {
    case 'wake':
      return addMinutes(routine.wake, offset)
    case 'coffee':
      return addMinutes(routine.coffee, offset)
    case 'breakfast':
      return addMinutes(routine.breakfast, offset)
    case 'lunch':
      return addMinutes(routine.lunch, offset)
    case 'afternoon':
      return '15:00'
    case 'dinner':
      return addMinutes(routine.dinner, offset)
    case 'bed':
      return addMinutes(routine.bed, offset || -40)
    default:
      return routine.breakfast
  }
}

function explicitItemTime(text: string, end: number, hits: TimeHit[]): string | null {
  const after = text.slice(end, end + 28).toLowerCase()
  if (!/\b(at|around|by)\s+\d/.test(after) && !/\b\d{1,2}(:\d{2})?\s*(am|pm)\b/.test(after)) return null
  const hit = hits.filter((item) => item.index >= end && item.index <= end + 28).sort((a, b) => a.index - b.index)[0]
  return hit ? minutesToHhmm(hit.minutes) : null
}

function mealHintTime(text: string, start: number, routine: Routine): string | null {
  const before = text.slice(Math.max(0, start - 28), start).toLowerCase()
  if (/\blunch\b/.test(before)) return routine.lunch
  if (/\bdinner|supper\b/.test(before)) return routine.dinner
  if (/\bbreakfast\b/.test(before)) return routine.breakfast
  return null
}

function rationaleFor(info: SupplementInfo | null, routine: Routine, pairedTheanine: boolean): string {
  if (!info) {
    return 'Placed with breakfast as a practical default. Confirm the label timing, because this item is not in the curated MindSync library.'
  }
  if (info.id === 'l-theanine' && pairedTheanine) {
    return `Paired with morning coffee at ${routine.coffee} so the calm-focus effect lands with caffeine.`
  }
  if (info.id === 'caffeine') {
    return `Kept with the morning coffee window at ${routine.coffee} so stimulation stays early and sleep is protected.`
  }
  if (info.fatSoluble) {
    return `Scheduled with a meal because ${info.name} is better absorbed with food, especially fat.`
  }
  if (info.sleepSupport) {
    return `Placed in the evening wind-down, ahead of bedtime at ${routine.bed}, to support a consistent night routine.`
  }
  if (info.stimulant) {
    return `Kept early in the day, near wake time ${routine.wake}, so it can support work without crowding sleep.`
  }
  return `${info.timingHint}. Anchored to your routine so the dose is easy to repeat on busy days.`
}

function foodFor(info: SupplementInfo | null): string {
  return info?.foodPairing ?? 'Follow the product label. If unsure, take with a meal and water.'
}

function buildCallouts(items: ScheduleItem[], routine: Routine, sourceText: string): string[] {
  const callouts: string[] = []
  const ids = items.map((item) => item.supplementId).filter(Boolean) as string[]
  const families = items
    .map((item) => (item.supplementId ? KNOWLEDGE.find((entry) => entry.id === item.supplementId)?.family : undefined))
    .filter(Boolean) as string[]

  const lateStim = items.filter((item) => {
    const info = item.supplementId ? KNOWLEDGE.find((entry) => entry.id === item.supplementId) : undefined
    return Boolean(info?.stimulant && toMinutes(item.time) >= 14 * 60)
  })
  if (lateStim.length) {
    callouts.push(
      `Late-day stimulant warning: ${lateStim.map((item) => item.name).join(', ')} landed after 2:00 PM. Keep caffeine and other activators in the first half of the day.`,
    )
  }

  if (/\bcoffee\b/i.test(sourceText) && ids.includes('caffeine')) {
    callouts.push('You mentioned both coffee and a caffeine supplement. Count both toward your daily caffeine total.')
  }

  const familyCounts = families.reduce<Record<string, number>>((acc, family) => {
    acc[family] = (acc[family] ?? 0) + 1
    return acc
  }, {})
  if ((familyCounts.magnesium ?? 0) > 1) {
    callouts.push('Two magnesium forms are on this schedule. That can be intentional, but total elemental magnesium still matters.')
  }
  if ((familyCounts.choline ?? 0) > 1) {
    callouts.push('More than one choline source is scheduled. Consider whether both are needed on the same day.')
  }

  const zinc = items.find((item) => item.supplementId === 'zinc')
  if (zinc && Math.abs(toMinutes(zinc.time) - toMinutes(routine.coffee)) < 90) {
    callouts.push('Zinc is close to coffee. Space zinc away from coffee and high-fiber meals for better absorption.')
  }

  const sleepAids = items.filter((item) => {
    const info = item.supplementId ? KNOWLEDGE.find((entry) => entry.id === item.supplementId) : undefined
    return Boolean(info?.sleepSupport)
  })
  if (sleepAids.length >= 3) {
    callouts.push(
      `Several evening wind-down items are scheduled (${sleepAids.map((item) => item.name).join(', ')}). Start with the smallest useful set and watch next-morning grogginess.`,
    )
  }

  const custom = items.filter((item) => item.custom)
  if (custom.length) {
    callouts.push(
      `Custom items need a label check: ${custom.map((item) => item.name).join(', ')}. MindSync placed them with breakfast until you edit the timing.`,
    )
  }

  if (ids.includes('l-theanine') && (ids.includes('caffeine') || /\bcoffee\b/i.test(sourceText))) {
    callouts.push('L-Theanine is paired with the morning caffeine window, a common timing choice for calm focus.')
  }

  return callouts
}

export function parseRegimen(text: string): ParsedPlan {
  const sourceText = text.trim()
  const routine = extractRoutine(sourceText)
  const known = findKnownMatches(sourceText)
  const custom = findCustomMatches(sourceText, known)
  const matches = [...known, ...custom]
  const hasCaffeineContext = known.some((hit) => hit.info?.id === 'caffeine') || /\bcoffee\b/i.test(sourceText)
  const timeHits = collectTimes(sourceText)

  const items: ScheduleItem[] = matches.map((hit) => {
    let time = windowTime(hit.info, routine)
    if (hit.info?.id === 'l-theanine' && hasCaffeineContext) time = routine.coffee
    const mealHint = mealHintTime(sourceText, hit.start, routine)
    if (mealHint && hit.info?.fatSoluble) time = mealHint
    const explicit = explicitItemTime(sourceText, hit.end, timeHits)
    if (explicit) time = explicit
    else if (hit.info?.stimulant && toMinutes(time) >= 14 * 60) time = '13:00'
    const safetyNotes = [
      ...(hit.info?.safety ?? ['Educational placeholder only. Check the product label and a clinician if you have a medical condition.']),
    ]
    if (hit.info?.stimulant) safetyNotes.unshift('Keep this early in the day.')
    return {
      id: uid('dose'),
      supplementId: hit.info?.id ?? null,
      name: hit.name,
      dose: hit.dose,
      time,
      slot: slotForTime(time),
      foodGuidance: foodFor(hit.info),
      rationale: rationaleFor(hit.info, routine, hasCaffeineContext),
      safetyNotes,
      custom: hit.custom,
    }
  })

  items.sort((a, b) => compareTimes(a.time, b.time))

  if (!items.length) {
    return {
      routine,
      items: [],
      callouts: ['No supplements were recognized. Try a preset, or name each item with its dose, such as “200mg L-Theanine”.'],
      sourceText,
    }
  }

  return {
    routine,
    items,
    callouts: buildCallouts(items, routine, sourceText),
    sourceText,
  }
}

export function regroupItem(item: ScheduleItem, time: string): ScheduleItem {
  return { ...item, time, slot: slotForTime(time) }
}
