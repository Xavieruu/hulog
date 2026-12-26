import { expect, test } from 'vitest'
import { journey } from './journey'
test('two_clients', async () => {
  const result = await journey('local')
  expect(result.forward).toEqual([1, '50000', 403])
  expect(result.reverse).toEqual([1, '50000'])
  expect(result.staleSession).toBe(401)
}, 30000)
