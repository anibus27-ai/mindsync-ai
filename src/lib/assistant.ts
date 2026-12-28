import { KNOWLEDGE, searchSupplements } from '../data/knowledge'
import type { AssistantCard, ScheduleItem, SupplementInfo } from '../types'
import { formatDisplayTime } from './time'

function cardFromInfo(info: SupplementInfo, extra?: string): AssistantCard {
  return {
    title: info.name,
    evidence: info.evidence,
    typicalDose: info.typicalDose,
    timing: info.timingHint,
    foodPairing: info.foodPairing,
    benefits: info.benefits,
    safety: info.safety,
    body:
      extra ??
      `${info.name} is summarized from the MindSync educational library. Use it as a study note, then confirm any personal decision with a qualified clinician.`,
  }
}

function stackSummary(items: ScheduleItem[]): AssistantCard {
  if (!items.length) {
    return {
      title: 'No saved stack yet',
      body: 'Build a schedule first, then ask MindSync to explain timing, pairings, or conflicts in your current stack.',
    }
  }
  const lines = items
    .map((item) => `${formatDisplayTime(item.time)} · ${item.name} ${item.dose}`)
    .join('\n')
  return {
    title: 'Your current stack',
    body: `Here is the saved daily plan:\n${lines}`,
  }
}

function conflictCard(items: ScheduleItem[], callouts: string[]): AssistantCard {
  if (!items.length) {
    return {
      title: 'No schedule to review',
      body: 'Save a daily schedule first. Then I can check stimulant timing, duplicate families, and meal pairing.',
    }
  }
  const notes = callouts.length
    ? callouts
    : ['No major timing conflicts were flagged. Stimulants are early, fat-soluble items sit with meals, and evening items stay near wind-down.']
  return {
    title: 'Timing and interaction review',
    evidence: 'Moderate',
    body: notes.join('\n\n'),
    safety: [
      'This is an educational screen of common timing issues, not a clinical interaction check.',
      'Prescription medicines, pregnancy, and diagnosed conditions need a clinician or pharmacist.',
    ],
  }
}

export function answerQuestion(question: string, items: ScheduleItem[], callouts: string[]): AssistantCard[] {
  const q = question.trim().toLowerCase().replace(/['’]/g, '')
  if (!q) {
    return [{ title: 'Ask a question', body: 'Try “Explain my stack”, “timing conflicts”, or the name of a supplement.' }]
  }

  if (/(explain|review|summar).*(stack|schedule|routine)|my stack|what am i taking/.test(q)) {
    const cards = [stackSummary(items)]
    for (const item of items) {
      const info = item.supplementId ? KNOWLEDGE.find((entry) => entry.id === item.supplementId) : undefined
      if (info) cards.push(cardFromInfo(info, `${info.name} is scheduled at ${formatDisplayTime(item.time)} as ${item.dose}. ${item.rationale}`))
    }
    return cards
  }

  if (/(conflict|interact|timing|spacing|safe together|overlap)/.test(q)) {
    return [conflictCard(items, callouts)]
  }

  const matches = searchSupplements(q)
  const named = KNOWLEDGE.filter(
    (info) =>
      q.includes(info.name.toLowerCase().replace(/['’]/g, '')) ||
      info.aliases.some((alias) => q.includes(alias.replace(/['’]/g, ''))),
  )
  const found = named.length ? named : matches

  if (found.length) {
    return found.slice(0, 3).map((info) => {
      const scheduled = items.find((item) => item.supplementId === info.id)
      const extra = scheduled
        ? `${info.name} is already on your schedule at ${formatDisplayTime(scheduled.time)} (${scheduled.dose}). ${scheduled.rationale}`
        : undefined
      return cardFromInfo(info, extra)
    })
  }

  if (items.length && /(when|what time|how should i take)/.test(q)) {
    return [stackSummary(items), conflictCard(items, callouts)]
  }

  return [
    {
      title: 'Library search',
      body: 'I could not match that question to a saved item or a curated supplement. Try a name such as L-Theanine, magnesium glycinate, or Lion’s Mane, or ask about your current stack.',
    },
  ]
}
