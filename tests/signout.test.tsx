import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { openGuestVault, readProfile, importGuest } from '../apps/web/src/vault'
import { newProfile } from '../apps/web/src/guest'
import { expect, test } from 'vitest'
import { safeExit } from '../apps/web/src/settings'
import { syncStore } from '../apps/web/src/deviceKeys'
import { unpack } from '../packages/core/src/restore'
test('signout', async () => {
  const db = await syncStore()
  await db.put('log', { pending: { event: 'draft' } }, 'a/s/d')
  await db.put('log', { pending: null }, 'b/s/d')
  expect(await safeExit('a', async () => false)).toBe('BLOCKED')
  expect(await db.get('log', 'a/s/d')).toBeDefined()
  const states: string[] = []
  states.push(
    await safeExit(
      'a',
      async (file) => {
        states.push('EXPORTED')
        expect((await unpack('pending', file)).logs[0].scope).toBe('a/s/d')
        return true
      },
      () => states.push('BLOCKED'),
    ),
  )
  expect(states).toEqual(['BLOCKED', 'EXPORTED', 'LOCKED'])
  expect(await db.get('log', 'a/s/d')).toBeUndefined()
  expect(await db.get('log', 'b/s/d')).toBeDefined()
  db.close()
})

test('guest import cannot overwrite savings and packaged help matches', async () => {
  const ctx = await openGuestVault()
  try {
    await importGuest(ctx, { profile: newProfile('Ana'), entries: [] })
    await expect(importGuest(ctx, { profile: newProfile('Bob'), entries: [] })).rejects.toThrow()
    expect((await readProfile(ctx))?.nickname).toBe('Ana')
    expect(JSON.parse(readFileSync('apps/mobile/contracts/help.en.json', 'utf8'))).toEqual(
      JSON.parse(readFileSync('contracts/help.en.json', 'utf8')),
    )
  } finally {
    ctx.db.close()
  }
})
