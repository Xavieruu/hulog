import { expect, it } from 'vitest'
import { flush, type Snapshot } from '../packages/core/src/sync'
import box from '../contracts/sync.json'
it('lost_ack', async () => {
  let disk: Snapshot = {
    rows: Array.from({ length: 6 }, (_, i) => ({
      seq: String(i + 1),
      box: { ...box, event: String(i), baseHead: String(i) },
    })),
    pending: null,
  }
  const server = structuredClone(disk.rows)
  let attempts = 0
  const ctx = {
    save: async (s: Snapshot) => {
      disk = structuredClone(s)
    },
    send: async (e: typeof box) => {
      expect(e).toEqual(box)
      if (!attempts++) {
        server.push({ seq: '7', box: e })
        throw Error('offline')
      }
      return { seq: '7', event: e.event }
    },
    pull: async (n: number) => ({ items: server.slice(n), head: String(server.length) }),
    verify: async () => true,
  }
  await expect(flush(ctx, disk, box)).rejects.toThrow('offline')
  expect(disk.pending).toEqual(box)
  await flush(ctx, disk)
  expect([
    server.at(-1)?.seq,
    disk.rows.at(-1)?.seq,
    server.filter((r) => r.box.event === box.event).length,
  ]).toEqual(['7', '7', 1])
  expect(attempts).toBe(2)
  expect(disk.pending).toBeNull()
  await expect(
    flush(ctx, { rows: disk.rows.slice(0, 6), pending: { ...box, ciphertext: 'changed' } }),
  ).rejects.toThrow()
  await expect(flush({ ...ctx, verify: async () => false }, disk)).rejects.toThrow()
})
