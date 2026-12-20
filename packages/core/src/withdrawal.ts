import type { Approval, Entry } from '../../../contracts/models'
import { parseMinor } from './money'

// Supply the current verified jar projection for each event. A null confirmation
// means offline. Shared writers must append against the same head they read.
export type WithdrawalContext = {
  actor: string
  roles: ReadonlyMap<string, string>
  balance: number
  confirmedMinor: number | null
  now: string
  requireApproval?: boolean
  memberWithdrawal?: boolean
}

type Outcome = { ok: true; value: Entry } | { ok: false; error: string }
type RecordState = { entry: Entry; basis: number; approval?: Approval }
const fail = (error: string): Outcome => ({ ok: false, error })

// Replay in log order, one instance per jar. Only POSTED entries debit the ledger.
export class Withdrawals {
  private records = new Map<string, RecordState>()
  constructor(
    private jarId: string,
    private shared: boolean,
  ) {}

  approval(id: string) {
    const value = this.records.get(id)?.approval
    return value && { ...value }
  }

  private eligible(ctx: WithdrawalContext, id: string) {
    const role = ctx.roles.get(id)
    return (
      role === 'owner' ||
      (this.shared && (role === 'admin' || (role === 'member' && ctx.memberWithdrawal === true)))
    )
  }

  private checkBalance(ctx: WithdrawalContext, amount: number) {
    if (
      !Number.isSafeInteger(ctx.balance) ||
      ctx.balance < 0 ||
      (this.shared && ctx.confirmedMinor !== ctx.balance)
    )
      return 'STALE'
    return amount > ctx.balance ? 'INSUFFICIENT' : null
  }

  submit(ctx: WithdrawalContext, id: string, amount: string, reason = ''): Outcome {
    if (!id.trim() || this.records.has(id)) return fail('INVALID_ID')
    if (!this.eligible(ctx, ctx.actor)) return fail('DENIED')
    if (this.shared && ctx.confirmedMinor == null) return fail('OFFLINE')
    if (this.shared && !reason.trim()) return fail('REASON_REQUIRED')
    const parsed = parseMinor(amount)
    if (!parsed.ok) return fail(parsed.error)
    const error = this.checkBalance(ctx, parsed.value)
    if (error) return fail(error)
    const pending = this.shared && ctx.requireApproval
    if (
      pending &&
      !Array.from(ctx.roles.keys()).some(
        (other) => other !== ctx.actor && this.eligible(ctx, other),
      )
    )
      return fail('NEED_TWO')

    const entry: Entry = {
      id,
      jarId: this.jarId,
      type: 'withdrawal',
      amountMinor: String(parsed.value),
      recorderId: ctx.actor,
      effectiveAt: ctx.now,
      recordedAt: ctx.now,
      note: reason.trim(),
      status: pending ? 'PENDING' : 'POSTED',
      revision: 1,
    }
    const record: RecordState = { entry, basis: ctx.balance }
    if (pending)
      record.approval = {
        id,
        entryId: id,
        revision: 1,
        requesterId: ctx.actor,
        state: 'PENDING',
      }
    this.records.set(id, record)
    return { ok: true, value: { ...entry } }
  }

  decide(ctx: WithdrawalContext, id: string, action: 'approve' | 'reject' | 'cancel'): Outcome {
    const record = this.records.get(id)
    const request = record?.approval
    if (!record || !request || request.state !== 'PENDING') return fail('CLOSED')
    if (ctx.confirmedMinor == null) return fail('OFFLINE')
    const self = ctx.actor === request.requesterId
    if (action === 'cancel') {
      if (!self || !ctx.roles.has(ctx.actor)) return fail('DENIED')
    } else {
      if (action !== 'approve' && action !== 'reject') return fail('DENIED')
      if (self) return fail('SELF_DENIED')
      if (!this.eligible(ctx, ctx.actor)) return fail('DENIED')
      if (action === 'approve') {
        if (!ctx.requireApproval || !this.eligible(ctx, request.requesterId)) return fail('DENIED')
        if (record.basis !== ctx.balance) return fail('STALE')
        const error = this.checkBalance(ctx, Number(record.entry.amountMinor))
        if (error) return fail(error)
      }
    }
    const state = action === 'approve' ? 'APPROVED' : action === 'reject' ? 'REJECTED' : 'CANCELLED'
    record.approval = { ...request, decisionBy: ctx.actor, decidedAt: ctx.now, state }
    record.entry =
      action === 'approve'
        ? { ...record.entry, status: 'POSTED', effectiveAt: ctx.now }
        : { ...record.entry, status: state }
    return { ok: true, value: { ...record.entry } }
  }
}
