import { expect, test } from 'vitest'
import { accessLabel, project } from '../apps/web/src/shared'
test('invite', () => {
  expect([
    accessLabel(undefined),
    accessLabel({ leftSeq: null }),
    accessLabel({ leftSeq: '2' }),
  ]).toEqual(['PENDING', 'FULL_HISTORY', 'FORMER'])
  const events = [
    { id: 'j', actor: 'o', role: 'owner', seq: 1, data: { kind: 'jar', name: '😀'.repeat(41) } },
    {
      id: 'd',
      actor: 'm',
      role: 'member',
      seq: 2,
      data: { kind: 'deposit', jar: 'j', credit: 'm', amount: '50000', at: '100' },
    },
  ]
  expect(project(events, [{ id: 'm', joinedSeq: '0', leftSeq: '2' }]).jars[0]?.total).toBe(50000)
  expect(() => project(events, [{ id: 'm', joinedSeq: '0', leftSeq: '1' }])).toThrow()
})
