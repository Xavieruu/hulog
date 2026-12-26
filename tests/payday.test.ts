import { test, expect } from 'vitest'
import { nextDates } from '../packages/core/src/schedule'
test('payday', () => {
  const after = Date.parse('2028-02-01T00:00Z')
  const days = (year: number, days: number[]) =>
    nextDates({ days, hour: 12 }, Date.parse(year + '-02-01T00:00Z')).map((n) =>
      new Date(n).toISOString().slice(0, 10),
    )
  expect(days(2028, [15, 30])).toEqual(['2028-02-15', '2028-02-29'])
  expect(days(2027, [30, 31])).toEqual(['2027-02-28', '2027-03-30'])
  const first = nextDates({ interval: 14, anchor: '2028-02-01', hour: 23, quiet: [22, 7] }, after)
  expect(new Date(first[0]!).toISOString()).toBe('2028-02-01T23:00:00.000Z')
  expect(
    nextDates(
      { interval: 14, anchor: '2028-02-01', hour: 23, quiet: [22, 7], skip: first[0] },
      after,
    )[0],
  ).toBe(first[1])
  expect(nextDates({ interval: 1, hour: 12, zone: 'UTC', snooze: after + 1 }, after)[0]).toBe(
    after + 1,
  )
})
