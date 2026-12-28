import type { TimeSlot } from '../types'

export function pad(n: number): string {
  return String(n).padStart(2, '0')
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export function fromMinutes(total: number): string {
  const wrapped = ((total % 1440) + 1440) % 1440
  return `${pad(Math.floor(wrapped / 60))}:${pad(wrapped % 60)}`
}

export function addMinutes(hhmm: string, delta: number): string {
  return fromMinutes(toMinutes(hhmm) + delta)
}

export function formatDisplayTime(hhmm: string): string {
  const [hRaw, m] = hhmm.split(':').map(Number)
  const suffix = hRaw >= 12 ? 'PM' : 'AM'
  const h = hRaw % 12 === 0 ? 12 : hRaw % 12
  return `${h}:${pad(m)} ${suffix}`
}

export function slotForTime(hhmm: string): TimeSlot {
  const mins = toMinutes(hhmm)
  if (mins < 11 * 60) return 'Morning'
  if (mins < 14 * 60) return 'Midday'
  if (mins < 17 * 60 + 30) return 'Afternoon'
  return 'Evening'
}

export function todayKey(date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function nowMinutes(date = new Date()): number {
  return date.getHours() * 60 + date.getMinutes()
}

export function compareTimes(a: string, b: string): number {
  return toMinutes(a) - toMinutes(b)
}

export function uid(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36)}`
}
