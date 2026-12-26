import { test, expect } from 'vitest'
import { restore, backup, unpack } from '../packages/core/src/restore'
import { digest } from '../apps/api/src/policy'
test('stale_snapshot', async () => {
  const archive = '["jar"]'
  const live = async () => ({
    account: 'u',
    space: 's',
    digest: digest(archive),
    hidden: ['jar'],
    grants: [],
    suffix: ['new'],
    total: '2',
  })
  const ctx = {
    account: 'u',
    space: 's',
    live,
    verifyAndReplay: async (rows: string[]) => ({ jars: rows.map((id) => ({ id })), total: '2' }),
  }
  const view = await restore(ctx, archive)
  expect(view.jars.map((j) => j.id)).toEqual(['new'])
  expect([
    view.jars.filter((j) => j.id === 'jar').length,
    view.grants.length,
    await restore(ctx, '[]').catch((e) => e.message),
  ]).toEqual([0, 0, 'BAD_DIGEST'])
  await expect(restore({ ...ctx, account: 'other' }, archive)).rejects.toThrow('ACCESS')
  await expect(
    restore(
      {
        ...ctx,
        live: async () => {
          throw Error('OFFLINE')
        },
      },
      archive,
    ),
  ).rejects.toThrow('OFFLINE')
  const file = await backup('guest', { name: 'sample' })
  expect(await unpack('guest', file)).toEqual({ name: 'sample' })
  await expect(unpack('pending', file)).rejects.toThrow()
})
