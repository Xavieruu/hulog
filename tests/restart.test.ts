import 'fake-indexeddb/auto'
import { expect, test, vi } from 'vitest'
import { openGuestVault, commitDraft, readDrafts } from '../apps/web/src/vault'

const draft = {
  id: 'a',
  jarId: 'jar',
  type: 'deposit',
  amountMinor: '12345',
  recorderId: 'guest',
  effectiveAt: '1',
  recordedAt: '1',
  note: 'private test savings',
  status: 'pending',
  revision: 1,
} as const

test('restart', async () => {
  const first = await openGuestVault()
  expect(first.key.extractable).toBe(false)
  expect(await commitDraft(first, draft)).toEqual({ ok: true, value: 'a' })
  const add = IDBObjectStore.prototype.add
  const spy = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (this.name === 'pending') this.transaction.abort()
    return add.call(this, value, key)
  })
  try {
    expect((await commitDraft(first, { ...draft, id: 'b' })).ok).toBe(false)
  } finally {
    spy.mockRestore()
  }
  first.db.close()
  const next = await openGuestVault()
  expect(await readDrafts(next)).toEqual([draft])
  expect(await next.db.getAllKeys('pending')).toEqual(['a'])
  const data = await next.db.get('drafts', 'a')
  expect(new TextDecoder().decode(data!.body)).not.toContain(draft.note)
  expect((await commitDraft(next, draft)).ok).toBe(false)
  // A copied ciphertext must not decrypt under a different entry ID.
  await next.db.put('drafts', data!, 'copy')
  await expect(readDrafts(next)).rejects.toThrow()
  await next.db.delete('drafts', 'copy')
  await next.db.delete('meta', 'key')
  await expect(openGuestVault()).rejects.toThrow('LOCKED')
  expect(await next.db.get('meta', 'key')).toBeUndefined()
  const wrong = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ])
  await next.db.put('meta', wrong, 'key')
  next.db.close()
  await expect(openGuestVault()).rejects.toThrow('LOCKED')
})
