import type { Entry } from '../../../contracts/models'
import { localDay, manila, shift } from './period'
type Filter = {
  from?: string
  to?: string
  zone?: string
  jarId?: string
  opening?: number
  local?: boolean
}
export function summarize(
  entries: readonly Entry[],
  { from = '', to = '', zone = manila, jarId, opening = 0, local = false }: Filter = {},
) {
  let gross = 0,
    out = 0,
    count = 0,
    largest = 0,
    carry = opening
  const members = new Map<string, number>(),
    days = new Set<string>()
  const daily = new Map<string, { gross: number; out: number; opening: number }>()
  for (const e of entries) {
    if (
      (jarId && jarId !== e.jarId) ||
      (e.status !== 'POSTED' && !(local && e.status === 'pending'))
    )
      continue
    const day = localDay(e.effectiveAt, zone)
    if (to && day >= to) continue
    const amount = Number(e.amountMinor)
    if (!Number.isSafeInteger(amount) || amount < 0) throw RangeError('Invalid amount')
    if (day < from) {
      carry += e.type === 'withdrawal' ? -amount : amount
      continue
    }
    const point = daily.get(day) ?? { gross: 0, out: 0, opening: 0 }
    daily.set(day, point)
    if (e.type === 'opening') {
      point.opening += amount
      continue
    }
    if (e.type === 'withdrawal') {
      out += amount
      point.out += amount
      continue
    }
    gross += amount
    point.gross += amount
    count++
    days.add(day)
    largest = Math.max(largest, amount)
    if (e.contributorId) members.set(e.contributorId, (members.get(e.contributorId) ?? 0) + amount)
  }
  if (![gross, out, carry].every(Number.isSafeInteger)) throw RangeError('Total out of range')
  const shares = new Map<string, number>()
  if (gross) for (const [id, amount] of members) shares.set(id, (100 * amount) / gross)
  const keys = [...daily.keys()].sort()
  const first = from || keys[0],
    end = to || (keys.length ? shift(keys.at(-1)!, 1) : '')
  const span = first ? (Date.parse(end) - Date.parse(first)) / 86400000 : 0
  const width = span > 730 ? 4 : span > 62 || !from ? 7 : 10
  const buckets = new Map<string, { gross: number; out: number; balance: number }>()
  let balance = carry
  if (first)
    for (let day = first; day < end; ) {
      const label = day.slice(0, width)
      const bucket = buckets.get(label) ?? { gross: 0, out: 0, balance: 0 }
      buckets.set(label, bucket)
      day =
        width === 10
          ? shift(day, 1)
          : new Date(
              Date.UTC(
                +day.slice(0, 4) + (width === 4 ? 1 : 0),
                width === 4 ? 0 : +day.slice(5, 7),
                1,
              ),
            )
              .toISOString()
              .slice(0, 10)
    }
  for (const day of keys) {
    const point = daily.get(day)!,
      bucket = buckets.get(day.slice(0, width))!
    bucket.gross += point.gross
    bucket.out += point.out
    bucket.balance += point.opening
  }
  for (const point of buckets.values()) {
    balance += point.balance + point.gross - point.out
    if (!Number.isSafeInteger(balance)) throw RangeError('Balance out of range')
    point.balance = balance
  }
  return {
    gross,
    out,
    net: gross - out,
    count,
    average: count ? Math.round(gross / count) : 0,
    largest,
    days: days.size,
    members,
    shares,
    balance,
    buckets,
  }
}
