import 'fake-indexeddb/auto'
import { generateKeyPairSync, randomUUID } from 'node:crypto'
import { database, uid } from './database'
import { connection, identity } from './sessions'
import { buildServer } from '../apps/api/src/server'
import {
  Client,
  ApiError,
  createCode,
  createSecrets,
  deviceStore,
  enroll,
  rotateSecrets,
  wrap,
  type Account,
} from '../apps/web/src/deviceKeys'

// Disposable, loopback-only API. Never use an existing database or auth provider.
export async function laboratory(origin?: string) {
  const db = await database(),
    keys = generateKeyPairSync('ed25519')
  const config = connection(db, keys.publicKey)
  if (origin) config.origin = origin
  const server = await buildServer(config)
  async function token() {
    const session = randomUUID()
    await db.query('insert into auth.sessions(id,user_id) values($1,$2)', [session, uid])
    return identity(keys.privateKey, session)
  }
  const api = await server.listen({ host: '127.0.0.1', port: 0 })
  const secrets = await createSecrets(),
    code = await createCode()
  async function client() {
    const jwt = await token()
    return new Client(uid, async () => jwt, api)
  }
  async function connect(first = false) {
    const c = await client()
    // Separate devices have separate IndexedDB key stores.
    const store = await deviceStore()
    await store.delete('keys', uid)
    store.close()
    const account = first ? undefined : await c.call<Account>('/v1/accounts/me')
    const device = await enroll(c, secrets, code, account)
    return { client: c, device, secrets }
  }
  async function revoke(owner: Awaited<ReturnType<typeof connect>>) {
    const third = await connect()
    const { items } = await third.client.call<{ items: { id: string }[] }>(
      '/v1/spaces',
      'GET',
      undefined,
      third.device,
    )
    const path = '/v1/spaces/' + items[0]!.id + '/events'
    await third.client.call(path, 'GET', undefined, third.device)
    const rotated = rotateSecrets(secrets)
    await owner.client.call(
      '/v1/devices/' + third.device.id,
      'DELETE',
      { version: 1, recoveryBox: await wrap(uid, code, rotated) },
      owner.device,
    )
    const denied = (c: Client) =>
      c
        .call(path, 'GET', undefined, third.device)
        .then(() => 200)
        .catch((e: unknown) => {
          if (e instanceof ApiError) return e.status
          throw e
        })
    return { staleSession: await denied(third.client), revoked: await denied(await client()) }
  }
  return {
    api,
    code,
    uid,
    token,
    connect,
    revoke,
    close: async () => {
      secrets.fill(0)
      await server.close()
      await db.close()
    },
  }
}

export async function journey(env: string) {
  if (env !== 'local') throw Error('Synthetic journey requires isolated local storage')
  const { sync } = await import('../apps/web/src/migration')
  const { makeJar } = await import('../apps/web/src/guest')
  const { commitDraft, openGuestVault, readDrafts } = await import('../apps/web/src/vault')
  const lab = await laboratory()
  try {
    const a = await lab.connect(true),
      b = await lab.connect()
    async function transfer(sender: typeof a, reader: typeof a) {
      const jar = makeJar('Synthetic', '', '', '2026-01-01', ''),
        id = randomUUID()
      const disk = await openGuestVault()
      try {
        const saved = await commitDraft(disk, {
          id,
          jarId: jar.id,
          type: 'deposit',
          amountMinor: '50000',
          recorderId: 'guest',
          effectiveAt: '1767225600000',
          recordedAt: '1767225600000',
          status: 'pending',
          revision: 1,
        })
        if (!saved.ok) throw Error('Local commit failed')
      } finally {
        disk.db.close()
      }
      const restarted = await openGuestVault()
      const records = await readDrafts(restarted).finally(() => restarted.db.close())
      const source = [jar, ...records.filter((r) => r.id === id)]
      if (source.length !== 2) throw Error('Lost draft')
      await sync(sender, source, true, () => true)
      await sync(sender, source, true, () => true)
      const rows = (await sync(reader, [], false, () => true)).filter((r) => r.jarId === jar.id)
      return [rows.length, rows[0]?.amountMinor]
    }
    const forward = await transfer(a, b),
      reverse = await transfer(b, a)
    const { revoked, staleSession } = await lab.revoke(a)
    return { forward: [...forward, revoked], reverse, staleSession }
  } finally {
    await lab.close()
  }
}
