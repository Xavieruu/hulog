import { test, expect } from 'vitest'
import { generateKeyPairSync, randomUUID } from 'node:crypto'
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
    const revoke = await protectedRequest(app, token, d, 'DELETE', '/v1/devices/' + d.id)
    expect((await app.inject(revoke)).statusCode).toBe(204)
    expect(
      (await app.inject(await protectedRequest(app, token, d, 'GET', '/v1/devices'))).statusCode,
    ).toBe(403)
  } finally {
    await app.close()
    await db.close()
  }
}, 30000)
