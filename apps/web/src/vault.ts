import type { Guest } from './guest'
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Entry, UUID } from '../../../contracts/models'

type Sealed = { iv: Uint8Array<ArrayBuffer>; body: ArrayBuffer }
interface Schema extends DBSchema {
  meta: { key: 'key' | 'check' | 'profile'; value: CryptoKey | Sealed }
  drafts: { key: UUID; value: Sealed }
  pending: { key: UUID; value: true }
}
export type Vault = { db: IDBPDatabase<Schema>; key: CryptoKey }
type SaveResult = { ok: true; value: UUID } | { ok: false; error: 'QUOTA' | 'WRITE_FAILED' }
const encoder = new TextEncoder()

function params(label: string, iv: Sealed['iv']) {
  return { name: 'AES-GCM', iv, additionalData: encoder.encode('hulog:guest:v1:' + label) }
}

async function seal(key: CryptoKey, label: string, text: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const body = await crypto.subtle.encrypt(params(label, iv), key, encoder.encode(text))
  return { iv, body }
}

async function unseal(key: CryptoKey, label: string, record: Sealed) {
  const bytes = await crypto.subtle.decrypt(params(label, record.iv), key, record.body)
  return new TextDecoder().decode(bytes)
}

// Call from guest setup after explaining device-local storage to the user.
export async function requestGuestPersistence(): Promise<boolean> {
  try {
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

export async function openGuestVault(): Promise<Vault> {
  const db = await openDB<Schema>('hulog-guest', 1, {
    upgrade(db) {
      db.createObjectStore('meta')
      db.createObjectStore('drafts')
      db.createObjectStore('pending')
    },
  })
  try {
    // Perform crypto outside the transaction. Competing tabs serialize at the read.
    const candidate = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ])
    const proof = await seal(candidate, 'check', 'guest')
    const tx = db.transaction(['meta', 'drafts', 'pending'], 'readwrite', { durability: 'strict' })
    const meta = tx.objectStore('meta')
    const [stored, check, drafts, pending, profile] = await Promise.all([
      meta.get('key'),
      meta.get('check'),
      tx.objectStore('drafts').count(),
      tx.objectStore('pending').count(),
      meta.get('profile'),
    ])
    if (!stored && !check && !drafts && !pending && !profile) {
      await Promise.all([meta.add(candidate, 'key'), meta.add(proof, 'check'), tx.done])
      return { db, key: candidate }
    }
    await tx.done
    if (
      !stored ||
      !('extractable' in stored) ||
      stored.extractable ||
      !check ||
      !('body' in check) ||
      (await unseal(stored, 'check', check)) !== 'guest'
    ) {
      throw new Error('LOCKED')
    }
    return { db, key: stored }
  } catch (error) {
    db.close()
    if (error instanceof DOMException && error.name === 'QuotaExceededError') throw error
    throw new Error('LOCKED')
  }
}

export async function commitDraft(ctx: Vault, draft: Entry): Promise<SaveResult> {
  try {
    const id = draft.id
    const record = await seal(ctx.key, 'draft:' + id, JSON.stringify(draft))
    const tx = ctx.db.transaction(['drafts', 'pending'], 'readwrite', { durability: 'strict' })
    try {
      await tx.objectStore('drafts').add(record, id)
      await tx.objectStore('pending').add(true, id)
      await tx.done
    } catch (error) {
      try {
        tx.abort()
      } catch {
        /* already aborted */
      }
      await tx.done.catch(() => {})
      throw error
    }
    return { ok: true, value: id }
  } catch (error) {
    const quota = error instanceof DOMException && error.name === 'QuotaExceededError'
    return { ok: false, error: quota ? 'QUOTA' : 'WRITE_FAILED' }
  }
}

export async function readDrafts(ctx: Vault): Promise<Entry[]> {
  const rows: Entry[] = []
  const tx = ctx.db.transaction('drafts')
  const [ids, records] = await Promise.all([tx.store.getAllKeys(), tx.store.getAll()])
  for (const [i, record] of records.entries()) {
    const entry: Entry = JSON.parse(await unseal(ctx.key, 'draft:' + ids[i], record))
    if (entry.id !== ids[i]) throw new Error('LOCKED')
    rows.push(entry)
  }
  return rows
}

export async function readProfile(ctx: Vault): Promise<Guest | null> {
  const row = await ctx.db.get('meta', 'profile')
  if (!row) return null
  if (!('body' in row)) throw Error('LOCKED')
  return JSON.parse(await unseal(ctx.key, 'profile', row))
}

export async function saveProfile(ctx: Vault, profile: Guest) {
  const revision = profile.revision + 1
  const record = {
    ...(await seal(ctx.key, 'profile', JSON.stringify({ ...profile, revision }))),
    revision,
  }
  const tx = ctx.db.transaction('meta', 'readwrite', { durability: 'strict' })
  const previous = (await tx.store.get('profile')) as typeof record | undefined
  if ((previous?.revision ?? 0) !== profile.revision)
    throw Error('Reload to see changes from another tab.')
  await Promise.all([tx.store.put(record, 'profile'), tx.done])
  profile.revision = revision
}

export async function importGuest(ctx: Vault, data: { profile: Guest; entries: Entry[] }) {
  const profile = { ...data.profile, revision: 1 },
    ids = new Set(profile.jars.map((j) => j.id))
  if (
    ids.size !== profile.jars.length ||
    profile.currency !== 'PHP' ||
    profile.presets.some((p) => !Number.isSafeInteger(p) || p <= 0)
  )
    throw Error('Invalid profile')
  const record = { ...(await seal(ctx.key, 'profile', JSON.stringify(profile))), revision: 1 }
  const drafts = await Promise.all(
    data.entries.map(async (e) => {
      if (
        !ids.has(e.jarId) ||
        !['deposit', 'withdrawal'].includes(e.type) ||
        !/^[1-9][0-9]{0,10}$/.test(e.amountMinor)
      )
        throw Error('Invalid entry')
      return { id: e.id, row: await seal(ctx.key, 'draft:' + e.id, JSON.stringify(e)) }
    }),
  )
  const tx = ctx.db.transaction(['drafts', 'pending', 'meta'], 'readwrite', {
    durability: 'strict',
  })
  try {
    if (await tx.objectStore('drafts').count()) throw Error('Not empty')
    await tx.objectStore('meta').add(record, 'profile')
    for (const d of drafts) {
      await tx.objectStore('drafts').add(d.row, d.id)
      await tx.objectStore('pending').add(true, d.id)
    }
    await tx.done
  } catch (err) {
    try {
      tx.abort()
    } catch {}
    await tx.done.catch(() => {})
    throw err
  }
}
