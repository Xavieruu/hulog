import { expect, it } from 'vitest'
import { preview } from '../apps/web/src/migration'
it('resume_merge', () => {
  const jar = { id: 'a', opening: 0, name: 'Travel', opened: '2026-01-01' }
  const deposit = { id: 'b', jarId: 'a', type: 'deposit', amountMinor: '50000', effectiveAt: '123' }
  const source = [jar, deposit],
    remote = [jar]
  const pending = preview(source, remote).pending
  expect(pending).toEqual([deposit])
  remote.push(...(pending as (typeof jar)[]))
  const result = preview(source, remote)
  expect([result.count, String(result.total), result.verified]).toEqual([1, '50000', true])
  expect(() => preview(source, [jar, { ...deposit, effectiveAt: '124' }])).toThrow()
  expect(source[1]).toEqual(deposit)
})
