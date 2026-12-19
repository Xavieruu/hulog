import 'fake-indexeddb/auto'
import { syncStore, deviceStore } from '../apps/web/src/deviceKeys'
import { expect, test } from 'vitest'
import { clearAccount } from '../apps/web/src/deviceKeys'
test('sign-out preserves pending work until consent and isolates accounts', async () => {
  const db = await syncStore()
  const keys = await deviceStore()
  await keys.put('keys', 'credential', 'a')
  await db.put('log', { pending: { event: 'draft' } }, 'a/s/d')
  await db.put('log', { pending: null }, 'b/s/d')
  expect(await clearAccount('a')).toBe(false)
  expect(await keys.get('keys', 'a')).toBe('credential')
  expect(await db.get('log', 'a/s/d')).toBeDefined()
  expect(await clearAccount('a', true)).toBe(true)
  expect(await keys.get('keys', 'a')).toBeUndefined()
  expect(await db.get('log', 'a/s/d')).toBeUndefined()
  expect(await db.get('log', 'b/s/d')).toBeDefined()
  db.close()
  keys.close()
})
