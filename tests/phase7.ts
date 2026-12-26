import { randomUUID, generateKeyPairSync } from 'node:crypto'
import { database, uid, other } from './database'
import { connection, device, identity, protectedRequest } from './sessions'
import { buildServer } from '../apps/api/src/server'
export async function sandbox() {
  const db = await database(),
    keys = generateKeyPairSync('ed25519'),
    cfg = connection(db, keys.publicKey),
    app = await buildServer(cfg)
  async function client(user: string) {
    const session = randomUUID(),
      d = device(user),
      token = identity(keys.privateKey, session, { sub: user })
    await db.query('insert into auth.sessions(id,user_id) values($1,$2)', [session, user])
    const call = async (
      url: string,
      payload?: object,
      method: Parameters<typeof protectedRequest>[3] = payload ? 'POST' : 'GET',
    ) => app.inject(await protectedRequest(app, token, d, method, url, payload))
    if ((await call('/v1/accounts/bootstrap', d.bootstrap)).statusCode !== 201)
      throw Error('bootstrap')
    return { call, d, session }
  }
  const a = await client(uid),
    b = await client(other),
    space = randomUUID(),
    actor = randomUUID(),
    member = randomUUID(),
    base = '/v1/spaces/' + space
  await a.call('/v1/spaces', { space, actor, kind: 'shared' })
  await db.query(
    "insert into hulog.memberships(id,space,user_id,role,color_slot) values ($1,$2,$3,'admin',1)",
    [member, space, other],
  )
  return {
    db,
    cfg,
    a,
    b,
    space,
    actor,
    member,
    base,
    close: async () => {
      await app.close()
      await db.close()
    },
  }
}
