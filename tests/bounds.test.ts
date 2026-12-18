import { expect, test } from 'vitest'
import cases from '../contracts/money.json'
import { parseMinor, formatMinor, isLarge, sumMinor } from '../packages/core/src/money'

test('bounds', () => {
  for (const [text, value, formatted, large] of cases.valid) {
    const result = parseMinor(String(text))
    expect(result).toEqual({ ok: true, value })
    if (result.ok) {
      expect(formatMinor(result.value)).toBe(formatted)
      expect(isLarge(result.value)).toBe(large)
    }
  }
  for (const text of cases.invalid)
    expect(parseMinor(text)).toEqual({ ok: false, error: 'INVALID_INTEGER' })
})

test('aggregate bounds apply at every step', () => {
  const max = Number.MAX_SAFE_INTEGER
  expect(sumMinor([max - 1, 1])).toBe(max)
  expect(formatMinor(max)).toBe('₱90,071,992,547,409.91')
  expect(sumMinor([100, -100])).toBe(0)
  for (const values of [[max, 1, -1], [-1, 1], [1.5]])
    expect(() => sumMinor(values)).toThrow(RangeError)
})
