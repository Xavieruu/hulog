import moment from 'moment-timezone'

// Half-open civil dates. Advance calendar days, never 24 hours in the user's zone.
export type Range = { from: string; to: string }
export const manila = 'Asia/Manila'
export function localDay(at: string | number, zone = manila) {
  if (!moment.tz.zone(zone)) throw RangeError('Unknown timezone')
  const d = moment.utc(typeof at === 'string' && /^\d+$/.test(at) ? Number(at) : at).tz(zone)
  if (!d.isValid()) throw RangeError('Invalid instant')
  return d.format('YYYY-MM-DD')
}
export const shift = (day: string, n: number) => moment.utc(day).add(n, 'days').format('YYYY-MM-DD')
export function custom(from: string, last: string): Range {
  if (from > last || ![from, last].every((d) => moment.utc(d, 'YYYY-MM-DD', true).isValid()))
    throw RangeError('Invalid range')
  return { from, to: shift(last, 1) }
}
export function calendar(day: string, kind: string, start = 1): Range {
  if (kind === 'all') return { from: '', to: '' }
  const d = moment.utc(day)
  if (kind === 'week') d.subtract((d.day() - start + 7) % 7, 'days')
  else if (kind === 'month' || kind === 'year') d.startOf(kind)
  else if (kind !== 'day') throw RangeError('Invalid period')
  return { from: d.format('YYYY-MM-DD'), to: d.add(1, kind).format('YYYY-MM-DD') }
}
export function period(at: string | number, zone: string, kind: string, start = 1) {
  return calendar(localDay(at, zone), kind, start)
}
