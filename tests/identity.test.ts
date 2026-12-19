import { test, expect } from 'vitest'
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { database, uid } from './database'
import { buildServer } from '../apps/api/src/server'
import { connection, identity, protectedRequest, device } from './sessions'

test('identity', async () => {
  const db = await database()
  const keys = generateKeyPairSync('ed25519')
  const session = randomUUID()
  const app = await buildServer(connection(db, keys.publicKey))
  try {
    await db.query('insert into auth.sessions(id,user_id) values ($1,$2)', [session, uid])
    const get = (token: string) =>
      app.inject({ url: '/v1/accounts/me', headers: { authorization: 'Bearer ' + token } })
    const token = identity(keys.privateKey, session)
    expect((await get(identity(keys.privateKey, session, { exp: 1 }))).statusCode).toBe(401)
    expect((await get(identity(keys.privateKey, session, { iss: 'wrong' }))).statusCode).toBe(401)
    const d = device()
    const bootstrap = await protectedRequest(
      app,
      token,
      d,
      'POST',
      '/v1/accounts/bootstrap',
      d.bootstrap,
    )
    expect((await app.inject(bootstrap)).statusCode).toBe(201)
    expect((await get(token)).statusCode).toBe(200)
    const list = await protectedRequest(app, token, d, 'GET', '/v1/devices')
    expect((await app.inject(list)).statusCode).toBe(200)
    expect((await app.inject(list)).statusCode).toBe(403)
    const lost = device(),
      oldSession = randomUUID(),
      oldToken = identity(keys.privateKey, oldSession)
    await db.query('insert into auth.sessions(id,user_id) values($1,$2)', [oldSession, uid])
    await db.query(
      'insert into hulog.devices(id,user_id,session_id,signing_public,box_public,certificate) values($1,$2,$3,$4,$5,$6)',
      [
        lost.id,
        uid,
        oldSession,
        Buffer.from(lost.bootstrap.signingPublic, 'base64url'),
        Buffer.alloc(32),
        Buffer.alloc(64),
      ],
    )
    for (const kind of ['personal', 'shared'])
      expect(
        (
          await app.inject(
            await protectedRequest(app, token, d, 'POST', '/v1/spaces', {
              space: randomUUID(),
              actor: randomUUID(),
              kind,
            }),
          )
        ).statusCode,
      ).toBe(201)
    const stale = await protectedRequest(app, oldToken, lost, 'GET', '/v1/devices')
    const revoke = await protectedRequest(app, token, d, 'DELETE', '/v1/devices/' + lost.id, {
      version: 1,
      recoveryBox: Buffer.alloc(136).toString('base64url'),
    })
    expect((await app.inject(revoke)).statusCode).toBe(204)
    expect((await app.inject(stale)).statusCode).toBe(401)
    expect((await get(oldToken)).statusCode).toBe(401)
    expect((await get(token)).json().version).toBe(2)
    expect(
      (await db.query('select epoch,rotation_pending from hulog.spaces order by kind')).rows,
    ).toEqual([
      { epoch: 2, rotation_pending: false },
      { epoch: 2, rotation_pending: true },
    ])
    const shared = (
      await db.query<{ id: string }>("select id from hulog.spaces where kind='shared'")
    ).rows[0]!.id
    const path = '/v1/spaces/' + shared + '/rotation'
    const roster = (await app.inject(await protectedRequest(app, token, d, 'GET', path))).json()
    expect(roster.items.map((r: { device: string }) => r.device)).toEqual([d.id])
    const box = Buffer.alloc(80).toString('base64url')
    const signature = sign(
      null,
      Buffer.from(
        JSON.stringify(['hulog-rotation-v1', shared, 2, roster.items[0].member, d.id, box]),
      ),
      d.pair.privateKey,
    ).toString('base64url')
    const rotate = async (device: string) =>
      app.inject(
        await protectedRequest(app, token, d, 'POST', path, {
          epoch: 2,
          items: [{ device, box, signature }],
        }),
      )
    expect((await rotate(lost.id)).statusCode).toBe(409)
    expect((await rotate(d.id)).statusCode).toBe(200)
    expect((await rotate(d.id)).statusCode).toBe(409)
    expect((await db.query('select recipient_device from hulog.grants')).rows).toEqual([
      { recipient_device: d.id },
    ])
  } finally {
    await app.close()
    await db.close()
  }
}, 30000)
