import { test, expect } from 'vitest'
import dates from '../contracts/period.json'
import { period, custom } from '../packages/core/src/period'
test('manila', () => {
  for (const [at, zone, kind, start, from, to] of dates)
    expect(period(String(at), String(zone), String(kind), Number(start))).toEqual({ from, to })
  expect(custom('2024-02-29', '2024-02-29').to).toBe('2024-03-01')
  expect(() => custom('2024-02-30', '2024-03-01')).toThrow()
  expect(period(0, 'UTC', 'all').from).toBe('')
})
