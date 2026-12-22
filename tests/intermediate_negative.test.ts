import { test, expect } from 'vitest'
import changes from '../contracts/mode-change.json'
test('switching to direct closes outstanding withdrawals', () => {
  const ledger = project(changes)
  expect([ledger.total, ledger.pending.size, ledger.error]).toEqual([100000, 0, 'CLOSED'])
})
import rows from '../contracts/ledger.json'
import { project, type Row } from '../packages/core/src/ledger'

test('intermediate_negative', () => {
  const result = project(rows.slice(0, 4))
  expect([result.error, result.value[0]?.amountMinor]).toEqual(['NEGATIVE_AT_WITHDRAWAL', '100000'])
  expect(result.affected).toBe('trip')
  expect(result.total).toBe(70000)
})
test('audit, delegated credit, concurrent edits and restore', () => {
  const result = project(rows)
  expect(result.errors).toEqual({ low: 'NEGATIVE_AT_WITHDRAWAL', race: 'CONFLICT' })
  expect(result.value[0]).toMatchObject({
    recorderId: 'a',
    contributorId: 'm',
    amountMinor: '90000',
    revision: 2,
  })
  expect(result.versions.get('first')?.[0]?.amountMinor).toBe('100000')
  expect(result.activity.map((r) => r.id)).toEqual(['fix', 'void', 'restore'])
  expect(project(rows.slice(0, 7)).total).toBe(10000)
  expect(result.total).toBe(60000)
})
test('member cannot change a delegated credit, missing reason and backdating are checked', () => {
  const edit = rows[4]!
  const replay = (patch: Partial<Row>) =>
    project([...rows.slice(0, 3), { ...edit, ...patch }]).error
  expect(replay({ actor: 'm', role: 'member' })).toBe('DENIED')
  expect(replay({ data: { ...edit.data, reason: ' ' } })).toBe('REASON_REQUIRED')
  expect(replay({ data: { ...edit.data, effective: '250' } })).toBe('NEGATIVE_AT_WITHDRAWAL')
})
test('ordered deposits avoid rereading the full ledger; backdated debits still check history', () => {
  const events = Array.from({ length: 300 }, (_, i) => ({
    ...rows[0]!,
    id: 'd' + i,
    seq: i + 1,
    data: { ...rows[0]!.data, at: String(100 + i) },
  }))
  const result = project([
    ...events,
    { ...rows[1]!, seq: 301, data: { ...rows[1]!.data, at: '99' } },
  ])
  expect(result.error).toBe('NEGATIVE_AT_WITHDRAWAL')
  expect(result.total).toBe(30000000)
})
