export type UUID = string
export type Decimal = string
export type UtcMillis = string
export type Result<T> = { ok: true; value: T } | {
  ok: false
  error: 'INVALID_JSON' | 'INVALID_INTEGER' | 'INVALID_UTF8' | 'NONCANONICAL' | 'INVALID_ENVELOPE' | 'BAD_TAG' | 'BAD_SIGNATURE'
}

export interface Envelope {
  version: 1
  space: UUID
  event: UUID
  device: UUID
  actor: UUID
  epoch: number
  policyVersion: number
  baseHead: Decimal
  nonce: string
  ciphertext: string
  signature: string
}

export interface SpaceView {
  id: UUID
  label: string
  zone: string
  weekStart: number
  memberWithdrawal: boolean
  epoch: number
  appliedSeq: Decimal
}

export interface Jar {
  id: UUID
  spaceId: UUID
  name: string
  icon: string
  currency: 'PHP'
  targetMinor?: Decimal
  deadlineLocal?: string
  approvalMode: string
  state: string
  openingAt: UtcMillis
  split?: Record<string, number>
  revision: number
}

export interface Entry {
  id: UUID
  jarId: UUID
  type: 'opening' | 'deposit' | 'withdrawal'
  amountMinor: Decimal
  contributorId?: UUID
  recorderId: UUID
  effectiveAt: UtcMillis
  recordedAt: UtcMillis
  note?: string
  reference?: string
  denominations?: Record<string, number>
  status: string
  revision: number
}

export interface Revision {
  eventId: UUID
  entryId: UUID
  previousRevision: number
  actorId: UUID
  reason: string
  patch: Record<string, unknown>
  recordedAt: UtcMillis
}

export interface Approval {
  id: UUID
  entryId: UUID
  revision: number
  requesterId: UUID
  decisionBy?: UUID
  state: string
  decidedAt?: UtcMillis
}

export interface Activity {
  eventId: UUID
  spaceId: UUID
  actorId: UUID
  subjectId: UUID
  action: string
  recordedAt: UtcMillis
  seq: Decimal
}

export interface Outbox {
  eventId: UUID
  spaceId: UUID
  basis: Decimal
  sealedDraft: string
  attempts: number
  nextAttempt: UtcMillis
  state: string
  rejection?: string
}

export interface Schedule {
  id: UUID
  jarId: UUID
  userId: UUID
  localRule: string
  zone: string
  nextInstant: UtcMillis
  snoozeUntil?: UtcMillis
  enabled: boolean
}

export interface Preferences {
  userId: UUID
  pinnedOrder: string[]
  defaultJar?: UUID
  lastPeriod: string
  presets: string[]
  theme: string
  privacy: boolean
  muteRules: Record<string, unknown>
  notificationFlags: Record<string, unknown>
}

export interface Dispute {
  id: UUID
  entryId: UUID
  authorId: UUID
  reason: string
  resolution?: string
  state: string
  resolver?: UUID
}
