import type { Entry } from '../../../contracts/models'
import { Withdrawals } from './withdrawal'

export type Change = {
  kind: string
  jar?: string
  at?: string
  credit?: string
  amount?: string
  reason?: string
  target?: string
  previous?: string
  effective?: string
  note?: string
  reference?: string
}
export type Row = {
  id: string
  actor: string
  role: string
  seq: number
  policy?: number
  data: Change
}
const manager = (role: string) => role === 'owner' || role === 'admin'
const instant = (s?: string) =>
  typeof s === 'string' && /^\d{1,15}$/.test(s) ? new Date(Number(s)).toISOString() : null

// One verified jar stream in accepted sequence order. Actor, role and policy
// come from the authenticated envelope and server, never from the payload.
export function project(events: readonly Row[]) {
  const versions = new Map<string, Entry[]>(),
    order = new Map<string, number>()
  const activity: Row[] = [],
    pending = new Map<string, { row: Row; basis: number }>()
  const approved = new Set<string>(),
    seen = new Set<string>()
  const errors: Record<string, string> = Object.create(null)
  let latest = ''
  let total = 0,
    requireApproval = false,
    affected: string | undefined
  const jar = events[0]?.data.jar
  const current = () => Array.from(versions.values(), (v) => v.at(-1)!)
  const byTime = (a: Entry, b: Entry) =>
    a.effectiveAt.localeCompare(b.effectiveAt) || order.get(a.id)! - order.get(b.id)!

  function apply(event: Row): string | undefined {
    const action = event.data.kind,
      who = event.actor
    if (
      !jar ||
      event.data.jar !== jar ||
      seen.has(event.id) ||
      !instant(event.data.at) ||
      Object.values(event.data).some((v) => typeof v !== 'string')
    )
      return 'INVALID_EVENT'
    seen.add(event.id)
    if (!manager(event.role) && event.role !== 'member') return 'DENIED'
    if (action === 'dual' || action === 'direct') {
      if (!manager(event.role)) return 'DENIED'
      requireApproval = action === 'dual'
      if (!requireApproval) {
        for (const [id, request] of pending)
          if (request.row.data.kind === 'withdrawal') pending.delete(id)
      }
      activity.push(event)
      return
    }
    const deciding = ['approve', 'reject', 'cancel'].includes(action)
    const request = deciding ? pending.get(event.data.target ?? '') : undefined
    if (deciding) {
      if (!request) return 'CLOSED'
      if (
        action === 'cancel'
          ? who !== request.row.actor
          : who === request.row.actor || !manager(event.role)
      )
        return 'DENIED'
      if (action !== 'approve') {
        pending.delete(request.row.id)
        activity.push(event)
        return
      }
      if (request.basis !== total || request.row.policy !== event.policy) return 'STALE'
    }
    const row = request?.row ?? event
    const { actor, role, id, data: d } = row
    const at = instant(d.at)!,
      time = instant(event.data.at)!
    const edit = ['correct', 'void', 'restore'].includes(d.kind)
    if (edit && d.kind !== 'correct' && (d.amount !== undefined || d.effective !== undefined))
      return 'INVALID_EVENT'
    const amount = d.amount ?? ''
    if (d.kind !== 'deposit' && !d.reason?.trim()) return 'REASON_REQUIRED'
    if ((!edit || d.kind === 'correct') && !/^[1-9][0-9]{0,10}$/.test(amount))
      return 'INVALID_INTEGER'
    let candidate: Entry
    if (edit) {
      const old = versions.get(d.target ?? '')?.at(-1)
      if (!old) return 'MISSING'
      if (!manager(role) && (old.recorderId !== actor || old.type !== 'deposit')) return 'DENIED'
      if (d.previous !== String(old.revision)) return 'CONFLICT'
      if ((old.status === 'VOID') !== (d.kind === 'restore')) return 'INVALID_STATE'
      const effective = d.effective === undefined ? old.effectiveAt : instant(d.effective)
      if (!effective || (d.effective !== undefined && effective > at)) return 'INVALID_TIME'
      candidate = {
        ...old,
        revision: old.revision + 1,
        status: d.kind === 'void' ? 'VOID' : 'POSTED',
      }
      if (d.kind === 'correct')
        candidate = { ...candidate, amountMinor: amount, effectiveAt: effective }
    } else if (d.kind === 'withdrawal') {
      const pesos =
        String(Math.floor(Number(amount) / 100)) + '.' + amount.slice(-2).padStart(2, '0')
      const posted = new Withdrawals(jar, true).submit(
        {
          actor,
          roles: new Map([[actor, role]]),
          balance: total,
          confirmedMinor: total,
          now: time,
        },
        id,
        pesos,
        d.reason,
      )
      if (!posted.ok) return posted.error
      candidate = { ...posted.value, recordedAt: at }
    } else if (d.kind === 'deposit') {
      if (!d.credit || (!manager(role) && d.credit !== actor)) return 'DENIED'
      candidate = {
        id,
        jarId: jar,
        type: 'deposit',
        amountMinor: amount,
        recorderId: actor,
        contributorId: d.credit,
        recordedAt: at,
        effectiveAt: at,
        status: 'POSTED',
        revision: 1,
        note: d.note ?? '',
        reference: d.reference ?? '',
      }
    } else return 'INVALID_EVENT'

    // Validate the complete proposed chronology before committing any revision.
    if (!edit) order.set(id, event.seq)
    // A new entry at the end cannot change any earlier balance.
    const append = !edit && candidate.effectiveAt >= latest
    const proposed = append
      ? [candidate]
      : [...current().filter((e) => e.id !== candidate.id), candidate].sort(byTime)
    let balance = append ? total : 0
    for (const entry of proposed) {
      if (entry.status === 'VOID') continue
      balance += (entry.type === 'withdrawal' ? -1 : 1) * Number(entry.amountMinor)
      if (balance < 0) {
        affected = entry.id
        return 'NEGATIVE_AT_WITHDRAWAL'
      }
      if (!Number.isSafeInteger(balance)) return 'OVERFLOW'
    }
    if (
      !request &&
      candidate.type === 'withdrawal' &&
      (requireApproval || approved.has(candidate.id))
    ) {
      pending.set(id, { row, basis: total })
      activity.push(row)
      return
    }
    if (request) {
      pending.delete(id)
      approved.add(candidate.id)
      activity.push(event)
    } else if (edit) activity.push(row)
    if (candidate.effectiveAt > latest) latest = candidate.effectiveAt
    total = balance
    const history = versions.get(candidate.id) ?? []
    history.push(candidate)
    versions.set(candidate.id, history)
  }
  for (const row of events) {
    const error = apply(row)
    if (error) errors[row.id] = error
  }
  const error = Object.values(errors)[0]
  return {
    ok: !error,
    error,
    errors,
    affected,
    total,
    value: current().sort(byTime),
    versions,
    activity,
    pending,
    requireApproval,
  }
}
