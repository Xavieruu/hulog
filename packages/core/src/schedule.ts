import moment from 'moment-timezone'
import { localDay, manila } from './period'
export type Schedule = {
  days?: number[]
  interval?: number
  anchor?: string
  zone?: string
  hour: number
  minute?: number
  quiet?: number[]
  skip?: number | undefined
  snooze?: number
}
export function nextDates(r: Schedule, after: number) {
  const zone = r.zone ?? manila,
    day = moment.utc(localDay(after, zone)).subtract(1, 'day'),
    anchor = moment.utc(r.anchor ?? '1970-01-01')
  const dates = new Set<number>()
  if (r.snooze && r.snooze > after) dates.add(r.snooze)
  for (let i = 0; i < 100 && dates.size < 3; i++, day.add(1, 'day')) {
    const diff = day.diff(anchor, 'days')
    if (
      r.interval
        ? diff < 0 || diff % r.interval !== 0
        : !r.days?.some((d) => Math.min(d, day.daysInMonth()) === day.date())
    )
      continue
    let hour = r.hour,
      minute = r.minute ?? 0
    const target = day.clone(),
      [from, to] = r.quiet ?? []
    if (
      from != null &&
      to != null &&
      (from > to ? hour >= from || hour < to : hour >= from && hour < to)
    ) {
      if (from > to && hour >= from) target.add(1, 'day')
      hour = to
      minute = 0
    }
    const n = moment
      .tz([target.year(), target.month(), target.date(), hour, minute], zone)
      .valueOf()
    if (n > after && n !== r.skip) dates.add(n)
  }
  return [...dates].sort((a, b) => a - b).slice(0, 2)
}
