import type { Envelope, Result, SpaceView } from '../../../contracts/models'
import { openEvent, type Keys } from './crypto'

type Box = Omit<Envelope, 'version'> & { version: number }
export type Item = { seq: string; box: Box }
export type Grant = Pick<Envelope, 'actor' | 'device' | 'policyVersion' | 'epoch'> &
{ role: string; granted: boolean; keys: Keys }
type Projection = Pick<SpaceView, 'id' | 'appliedSeq'> & {
  balanceMinor: string
  quarantine: string[][]
}
export type ReplayView = Projection & { status: string; digest: string }

// One instance per space. Call serially with trusted server sequence wrappers,
// a trusted local checkpoint and historical grants resolved outside each box.
// Only contiguous deposits are projected. Refetch pending items on restart.
export class Replay {
  private pending = new Map<string, Box>()
  private head: bigint
  private balance: bigint
  private rejected: string[][]
  constructor(private space: string, private lookup: (seq: string) => Grant | undefined,
    checkpoint?: Projection) {
    if (checkpoint && checkpoint.id !== space) throw Error('Wrong checkpoint space')
    this.head = BigInt(checkpoint?.appliedSeq ?? '0')
    this.balance = BigInt(checkpoint?.balanceMinor ?? '0')
    this.rejected = structuredClone(checkpoint?.quarantine ?? [])
  }

  async replay(events: Item[], cursor: string): Promise<Result<ReplayView>> {
    if (cursor !== String(this.head) || events.some(e => !/^[1-9][0-9]*$/.test(e.seq)))
      return { ok: false, error: 'INVALID_INTEGER' }
    for (const { seq, box } of events) {
      if (BigInt(seq) > this.head) this.pending.set(seq, { ...box })
    }
    let status = 'READY'
    while (this.pending.size) {
      const seq = String(this.head + 1n)
      const box = this.pending.get(seq)
      if (!box) { status = 'WAIT_FOR_' + seq; break }
      if (box.version !== 1) { status = 'UNSUPPORTED_VERSION'; break }
      const grant = this.lookup(seq)
      if (!grant) { status = 'MISSING_KEYS'; break }
      const error = await this.apply({ ...box, version: 1 }, grant)
      if (error) this.rejected.push([seq, error])
      this.head++
      this.pending.delete(seq)
    }
    const appliedSeq = String(this.head), balanceMinor = String(this.balance)
    const quarantine = structuredClone(this.rejected)
    const bytes = new TextEncoder().encode(JSON.stringify([this.space, appliedSeq, balanceMinor, quarantine]))
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    const digest = Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, '0')).join('')
    return { ok: true, value: { id: this.space, appliedSeq, balanceMinor, quarantine, status, digest } }
  }

  private async apply(box: Envelope, g: Grant) {
    if (!/^(0|[1-9][0-9]*)$/.test(box.baseHead)) return 'INVALID_ENVELOPE'
    if (box.space !== this.space || box.baseHead !== String(this.head) ||
      box.actor !== g.actor || box.device !== g.device || box.epoch !== g.epoch ||
      box.policyVersion !== g.policyVersion || !g.granted ||
      !['owner', 'admin', 'member'].includes(g.role)) return 'UNAUTHORIZED'
    const opened = await openEvent(box, g.keys)
    if (!opened.ok) return opened.error
    const { type, amountMinor } = opened.value.payload
    if (type !== 'deposit') return 'INVALID_ACTION'
    if (typeof amountMinor !== 'string' || !/^[1-9][0-9]{0,10}$/.test(amountMinor))
      return 'INVALID_AMOUNT'
    const total = this.balance + BigInt(amountMinor)
    if (total > 9007199254740991n) return 'OVERFLOW'
    this.balance = total
  }
}
