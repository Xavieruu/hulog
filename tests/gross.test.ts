import { test, expect } from 'vitest'
import { summarize } from '../packages/core/src/report'
import { project } from '../packages/core/src/ledger'
import rows from '../contracts/gross.json'
test('gross', () => {
  const entries = project(rows).value
  const report = summarize(entries)
  expect([report.gross, report.out, report.net, report.shares.get('former')]).toEqual([
    1000000, 300000, 700000, 60,
  ])
  expect([report.average, report.largest, report.count, report.days]).toEqual([
    500000, 600000, 2, 2,
  ])
  expect(summarize(entries, { from: '2027-01-01', to: '2027-01-02' }).net).toBe(100000)
  expect(summarize([{ ...entries[0]!, type: 'opening' }]).gross).toBe(0)
  expect(summarize([]).shares.size).toBe(0)
  expect(summarize([{ ...entries[0]!, status: 'VOID' }]).gross).toBe(0)
})
