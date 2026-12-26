import { expect, test } from 'vitest'
import { Withdrawals } from '../packages/core/src/withdrawal'

const roles = new Map([
  ['a', 'owner'],
  ['b', 'admin'],
  ['c', 'member'],
  ['d', 'viewer'],
])
function context(actor: string, balance = 100000) {
  return {
    actor,
    roles,
    balance,
    confirmedMinor: balance,
    now: '2026-12-21T01:00:00.000Z',
    requireApproval: true,
  }
}
const book = () => new Withdrawals('jar', true)
test('approval', () => {
  const jar = book()
  expect(jar.submit(context('a'), 'first', '800', 'Trip')).toMatchObject({
    value: { status: 'PENDING' },
  })
  const self = jar.decide(context('a'), 'first', 'approve')
  const stale = jar.decide(context('b', 90000), 'first', 'approve')
  expect(jar.approval('first')?.state).toBe('PENDING')
  expect(jar.submit(context('a', 90000), 'second', '800', 'Trip')).toMatchObject({
    value: { status: 'PENDING' },
  })
  const posted = jar.decide(context('b', 90000), 'second', 'approve')
  expect([
    self.ok ? null : self.error,
    stale.ok ? null : stale.error,
    posted.ok && posted.value.status,
  ]).toEqual(['SELF_DENIED', 'STALE', 'POSTED'])
  expect(jar.approval('second')).toMatchObject({
    decisionBy: 'b',
    requesterId: 'a',
    state: 'APPROVED',
  })
  expect(jar.decide(context('b'), 'second', 'approve')).toMatchObject({ error: 'CLOSED' })
})

test('personal withdrawals work offline within the balance', () => {
  const jar = new Withdrawals('personal', false)
  const ctx = { ...context('a'), confirmedMinor: null }
  expect(jar.submit(ctx, 'one', '1000.01')).toMatchObject({ error: 'INSUFFICIENT' })
  expect(jar.submit(ctx, 'one', '0')).toMatchObject({ error: 'INVALID_INTEGER' })
  expect(jar.submit(ctx, 'one', '1000')).toMatchObject({
    value: { type: 'withdrawal', status: 'POSTED', amountMinor: '100000' },
  })
  expect(jar.submit(ctx, 'one', '1')).toMatchObject({ error: 'INVALID_ID' })
})

test('shared withdrawals require confirmation, a reason and permission', () => {
  const jar = book()
  const ctx = { ...context('c'), requireApproval: false, memberWithdrawal: true }
  expect(jar.submit(context('c'), 'x', '1', 'Trip')).toMatchObject({ error: 'DENIED' })
  expect(jar.submit(ctx, 'x', '1', ' ')).toMatchObject({ error: 'REASON_REQUIRED' })
  expect(jar.submit({ ...ctx, confirmedMinor: null }, 'x', '1', 'Trip')).toMatchObject({
    error: 'OFFLINE',
  })
  expect(jar.submit({ ...ctx, confirmedMinor: 500 }, 'x', '1', 'Trip')).toMatchObject({
    error: 'STALE',
  })
  expect(jar.submit(ctx, 'x', '1.25', ' Trip ')).toMatchObject({
    value: { status: 'POSTED', amountMinor: '125', note: 'Trip' },
  })
})

test('recheck both participants and close cancelled or rejected requests', () => {
  const jar = book()
  const solo = {
    ...context('a'),
    roles: new Map([
      ['a', 'owner'],
      ['d', 'viewer'],
    ]),
  }
  expect(jar.submit(solo, 'x', '1', 'Trip')).toMatchObject({ error: 'NEED_TWO' })
  jar.submit(context('a'), 'x', '1', 'Trip')
  jar.submit(context('a'), 'y', '1', 'Trip')
  const removed = { ...context('b'), roles: new Map([['b', 'admin']]) }
  for (const ctx of [removed, context('d'), context('c')])
    expect(jar.decide(ctx, 'x', 'approve')).toMatchObject({ error: 'DENIED' })
  expect(jar.decide({ ...context('b'), confirmedMinor: null }, 'x', 'approve')).toMatchObject({
    error: 'OFFLINE',
  })
  expect(jar.decide(context('b'), 'x', 'cancel')).toMatchObject({ error: 'DENIED' })
  expect(jar.decide(context('a'), 'x', 'cancel')).toMatchObject({ value: { status: 'CANCELLED' } })
  expect(jar.decide(context('b'), 'y', 'reject')).toMatchObject({ value: { status: 'REJECTED' } })
  for (const id of ['x', 'y'])
    expect(jar.decide(context('b'), id, 'approve')).toMatchObject({ error: 'CLOSED' })
})
