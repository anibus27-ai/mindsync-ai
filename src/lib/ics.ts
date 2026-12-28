import type { ScheduleItem } from '../types'
import { formatDisplayTime, pad } from './time'

function stamp(date = new Date()): string {
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    'T' +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    'Z'
  )
}

function localStart(time: string, date = new Date()): string {
  const [h, m] = time.split(':')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${h}${m}00`
}

function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;')
}

export function buildIcs(items: ScheduleItem[]): string {
  const now = stamp()
  const events = items
    .map((item, index) => {
      const uid = `mindsync-${item.id}-${index}@mindsync.local`
      return [
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${now}`,
        `DTSTART:${localStart(item.time)}`,
        'RRULE:FREQ=DAILY',
        `SUMMARY:${escapeText(`MindSync: ${item.name} ${item.dose}`)}`,
        `DESCRIPTION:${escapeText(`${formatDisplayTime(item.time)} · ${item.foodGuidance} · ${item.rationale}`)}`,
        'BEGIN:VALARM',
        'TRIGGER:PT0M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeText(`Time for ${item.name}`)}`,
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n')
    })
    .join('\r\n')

  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MindSync AI//Daily Intake//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', events, 'END:VCALENDAR'].join(
    '\r\n',
  )
}

export function downloadIcs(items: ScheduleItem[]): void {
  const blob = new Blob([buildIcs(items)], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'mindsync-daily-reminders.ics'
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
