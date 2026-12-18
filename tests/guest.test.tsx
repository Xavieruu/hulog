import 'fake-indexeddb/auto'
import { test, expect } from 'vitest'
import { openGuestVault, readProfile, saveProfile, readDrafts } from '../apps/web/src/vault'
import { templates, makeJar, newProfile } from '../apps/web/src/guest'

test('guest', async () => {
  const ctx = await openGuestVault()
  const p = newProfile('Ana')
  await saveProfile(ctx, p)
  expect((await readProfile(ctx))?.jars).toEqual([])
  for (const name of templates) p.jars.push(makeJar(name, '', '', '2026-01-01', ''))
  await saveProfile(ctx, p)
  ctx.db.close()
  const again = await openGuestVault()
  const saved = await readProfile(again)
  expect(saved).toEqual(p)
  expect(saved?.jars).toHaveLength(6)
  expect([saved?.space, saved?.currency, (await readDrafts(again)).length]).toEqual([
    'Personal',
    'PHP',
    0,
  ])
  expect(makeJar('Trip', '500.50', '200', '2026-01-01', '2026-12-01')).toMatchObject({
    goal: 50050,
    opening: 20000,
    deadline: '2026-12-01',
  })
  expect(() => makeJar('Trip', '', '', '2026-02-01', '2026-01-01')).toThrow()
  again.db.close()
})
