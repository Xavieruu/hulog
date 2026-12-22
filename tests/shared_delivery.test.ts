import 'fake-indexeddb/auto'
import { test, expect, vi } from 'vitest'
import { shared, type Space } from '../apps/web/src/shared'
import type { Unlocked } from '../apps/web/src/recovery'
import type { Envelope } from '../contracts/models'
const space = { id: 's', actor: 'a', head: '1', kind: 'shared' } as Space
const draft = {
  member: 'a',
  personal: 1,
  sealed: 'sealed',
  pending: { event: 'e', space: 's', baseHead: '1' } as Envelope,
}
test('lost acknowledgement retries the same stored event', async () => {
  const call = vi
    .fn()
    .mockResolvedValueOnce({ items: [space] })
    .mockRejectedValueOnce(Error('lost'))
    .mockResolvedValueOnce({ seq: '2' })
  const api = shared({
    client: { user: 'u', call },
    device: { id: 'd' },
    secrets: new Uint8Array(64),
  } as unknown as Unlocked)
  await api.stage(draft, false)
  await expect(api.drain([space])).rejects.toThrow('lost')
  expect((await api.store())?.pending.event).toBe('e')
  await api.drain([space])
  expect(call.mock.calls[1]).toEqual(call.mock.calls[2])
  expect(await api.store()).toBeUndefined()
})
test('a locally stale edit is kept and an older tab cannot clear it', async () => {
  const api = shared({
    client: { user: 'v', call: async () => ({ items: [space] }) },
    device: { id: 'd' },
    secrets: new Uint8Array(64),
  } as unknown as Unlocked)
  await api.stage(draft, true)
  expect((await api.store())?.rejected).toBe(true)
  await expect(api.discard('other')).rejects.toThrow()
  expect((await api.store())?.pending.event).toBe('e')
  await api.discard('e')
  expect(await api.store()).toBeUndefined()
})
