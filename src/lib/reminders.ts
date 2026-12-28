import type { ScheduleItem } from '../types'
import { nowMinutes, toMinutes, todayKey } from './time'

const FIRED_KEY = 'mindsync.fired'

function firedSet(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(FIRED_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

function remember(id: string): void {
  const next = firedSet()
  next.add(id)
  sessionStorage.setItem(FIRED_KEY, JSON.stringify([...next]))
}

export async function enableNotifications(): Promise<NotificationPermission | 'unsupported'> {
  if (!('Notification' in window)) return 'unsupported'
  if (Notification.permission === 'granted') return 'granted'
  if (Notification.permission === 'denied') return 'denied'
  return Notification.requestPermission()
}

export function dueItems(items: ScheduleItem[], takenIds: string[], date = new Date()): ScheduleItem[] {
  const now = nowMinutes(date)
  return items.filter((item) => {
    if (takenIds.includes(item.id)) return false
    const delta = now - toMinutes(item.time)
    return delta >= 0 && delta <= 1
  })
}

export function notifyDue(
  items: ScheduleItem[],
  takenIds: string[],
  onFallback: (item: ScheduleItem) => void,
): void {
  const day = todayKey()
  for (const item of dueItems(items, takenIds)) {
    const key = `${day}:${item.id}`
    if (firedSet().has(key)) continue
    remember(key)
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('MindSync AI', {
        body: `${item.name} ${item.dose} is due now.`,
        icon: '/favicon.svg',
      })
    } else {
      onFallback(item)
    }
  }
}
