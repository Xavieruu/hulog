import sodium from 'libsodium-wrappers'
import { openDB } from 'idb'
const utf8 = new TextEncoder()
export const encode = (bytes: Uint8Array) => sodium.to_base64(bytes)
export const decode = (s: string) => sodium.from_base64(s)
const hash = async (b: Uint8Array) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(b)))
export async function createCode() {
  await sodium.ready
  const raw = sodium.randombytes_buf(32)
  return encode(Uint8Array.from([...raw, ...(await hash(raw)).slice(0, 4)]))
}
export async function createSecrets() {
  await sodium.ready
  return sodium.randombytes_buf(64)
}
async function parse(code: string) {
  const bytes = decode(code.trim())
  if (
    bytes.length !== 36 ||
    !sodium.memcmp(bytes.slice(32), (await hash(bytes.slice(0, 32))).slice(0, 4))
  )
    throw Error('BAD_KEY')
  return bytes.slice(0, 32)
}
export async function wrap(user: string, code: string, secrets: Uint8Array) {
  await sodium.ready
  const nonce = sodium.randombytes_buf(24)
  const cipher = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    secrets,
    utf8.encode(user),
    null,
    nonce,
    await parse(code),
  )
  return encode(Uint8Array.from([...nonce, ...cipher]))
}
export async function unlock(user: string, code: string, box: string) {
  if (!code) return null
  await sodium.ready
  try {
    const data = decode(box)
    const raw = sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null,
      data.slice(24),
      utf8.encode(user),
      data.slice(0, 24),
      await parse(code),
    )
    if (raw.length < 64 || raw.length % 32) throw Error()
    return raw
  } catch {
    throw Error('BAD_KEY')
  }
}

export function rotateSecrets(raw: Uint8Array) {
  return Uint8Array.from([...raw, ...sodium.randombytes_buf(32)])
}
export function epochKey(raw: Uint8Array, epoch: number) {
  if (!Number.isInteger(epoch) || epoch < 1 || raw.length < 32 * (epoch + 1))
    throw Error('Unlock with the replacement key')
  return raw.slice(epoch * 32, (epoch + 1) * 32)
}
export class ApiError extends Error {
  constructor(readonly status: number) {
    super('Request declined (' + status + ')')
  }
}
export type Device = { id: string; seed: string; box: string }
export type Account = {
  user: string
  rootPublic: string
  recoveryBox: string
  version: number
  fresh: boolean
}
export type DeviceInfo = { id: string; revoked_at: string | null; last_seen: string }
export class Client {
  constructor(
    readonly user: string,
    readonly token: () => Promise<string>,
    readonly api: string,
  ) {}
  async call<T>(
    path: string,
    method = 'GET',
    data?: unknown,
    device?: Device,
    request: string = crypto.randomUUID(),
  ): Promise<T> {
    const headers: Record<string, string> = { Authorization: 'Bearer ' + (await this.token()) }
    const body = data === undefined ? '' : JSON.stringify(data)
    if (body) headers['Content-Type'] = 'application/json'
    if (device) {
      const { nonce } = await this.call<{ nonce: string }>('/v1/devices/challenge', 'POST')
      const proof = JSON.stringify([
        nonce,
        device.id,
        request,
        method,
        path,
        encode(await hash(utf8.encode(body))),
      ])
      const pair = sodium.crypto_sign_seed_keypair(decode(device.seed))
      Object.assign(headers, {
        'x-device': device.id,
        'idempotency-key': request,
        'x-challenge': nonce,
        'x-proof': encode(sodium.crypto_sign_detached(proof, pair.privateKey)),
      })
      sodium.memzero(pair.privateKey)
    }
    const res = await fetch(this.api + path, {
      method,
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
      ...(body ? { body } : {}),
    })
    if (!res.ok) throw new ApiError(res.status)
    return res.status === 204 ? (undefined as T) : res.json()
  }
}

// Keep each device's private material local. A separate non-exportable wrapping key
// protects it, and it is never part of a recovery envelope or a guest export.
export const deviceStore = () =>
  openDB('hulog-devices', 1, { upgrade: (db) => db.createObjectStore('keys') })
export const syncStore = () =>
  openDB('hulog-sync', 1, { upgrade: (db) => db.createObjectStore('log') })
async function localDevice(user: string, save?: Device) {
  const db = await deviceStore()
  try {
    const item = await db.get('keys', user)
    const additionalData = utf8.encode(user)
    if (save) {
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ])
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const data = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData },
        key,
        utf8.encode(JSON.stringify(save)),
      )
      await db.put('keys', { data, key, iv }, user)
      return save
    }
    if (!item) return null
    return JSON.parse(
      new TextDecoder().decode(
        await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: item.iv, additionalData },
          item.key,
          item.data,
        ),
      ),
    ) as Device
  } finally {
    db.close()
  }
}
// Caller holds the same cross-tab lock as migration. Never clear another account.
export async function clearAccount(user: string, discard = false) {
  const log = await syncStore()
  const keys = await deviceStore()
  try {
    const tx = log.transaction('log', 'readwrite', { durability: 'strict' })
    const scopes = (await tx.store.getAllKeys()).filter(
      (k) => typeof k === 'string' && k.startsWith(user + '/'),
    )
    for (const scope of scopes) {
      if (!discard && (await tx.store.get(scope))?.pending) return false
    }
    for (const scope of scopes) await tx.store.delete(scope)
    await tx.done
    await keys.delete('keys', user)
    return true
  } finally {
    log.close()
    keys.close()
  }
}
export async function enroll(client: Client, secrets: Uint8Array, code: string, account?: Account) {
  await sodium.ready
  const root = sodium.crypto_sign_seed_keypair(secrets.slice(0, 32))
  const rootPublic = encode(root.publicKey)
  if (account && account.rootPublic !== rootPublic) throw Error('BAD_KEY')
  const existing = account && (await localDevice(client.user))
  if (existing) {
    try {
      await client.call('/v1/devices', 'GET', undefined, existing)
      return existing
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 403)) throw e
    }
  }
  const device = {
    id: crypto.randomUUID(),
    seed: encode(sodium.randombytes_buf(32)),
    box: encode(sodium.randombytes_buf(32)),
  }
  const signingPublic = encode(sodium.crypto_sign_seed_keypair(decode(device.seed)).publicKey)
  const boxPublic = encode(sodium.crypto_box_seed_keypair(decode(device.box)).publicKey)
  const certificate = encode(
    sodium.crypto_sign_detached(
      JSON.stringify(['hulog-device-v1', client.user, device.id, signingPublic, boxPublic]),
      root.privateKey,
    ),
  )
  sodium.memzero(root.privateKey)
  const body = {
    signingPublic,
    boxPublic,
    certificate,
    ...(account ? {} : { rootPublic, recoveryBox: await wrap(client.user, code, secrets) }),
  }
  await client.call(account ? '/v1/devices' : '/v1/accounts/bootstrap', 'POST', body, device)
  await localDevice(client.user, device)
  return device
}
