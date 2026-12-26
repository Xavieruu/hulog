import { test, expect } from 'vitest'
import { randomUUID, generateKeyPairSync, sign, randomBytes } from 'node:crypto'
import { database, uid } from './database'
import { buildServer } from '../apps/api/src/server'
import { connection, identity, device, protectedRequest } from './sessions'
import { signingBytes } from '../contracts/wire'

test('compare_swap', async () => {
  const db = await database()
  const auth = generateKeyPairSync('ed25519')
  const session = randomUUID()
  const app = await buildServer(connection(db, auth.publicKey))
  try {
    await db.query('insert into auth.sessions(id,user_id) values ($1,$2)', [session, uid])
    const token = identity(auth.privateKey, session),
      d = device()
    const post = async (path: string, body: object, request = randomUUID()) =>
      app.inject(await protectedRequest(app, token, d, 'POST', path, body, request))
    expect((await post('/v1/accounts/bootstrap', d.bootstrap)).statusCode).toBe(201)
    const space = randomUUID(),
      actor = randomUUID()
    const create = await post('/v1/spaces', { space, actor, kind: 'personal' })
    expect(create.statusCode).toBe(201)
    const path = '/v1/spaces/' + space + '/events'
    const event = (id = randomUUID()) => {
      const box = {
        version: 1 as const,
        space,
        event: id,
        device: d.id,
        actor,
        epoch: 1,
        policyVersion: 1,
        baseHead: '0',
        nonce: randomBytes(24).toString('base64url'),
        ciphertext: randomBytes(40).toString('base64url'),
        signature: '',
      }
      box.signature = sign(null, signingBytes(box), d.pair.privateKey).toString('base64url')
      return box
    }
    const a = event(),
      b = event()
    const results = await Promise.all([post(path, a, a.event), post(path, b, b.event)])
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409])
    const winner = results[0].statusCode === 201 ? a : b
    const retry = await post(path, winner, winner.event)
    expect(retry.json().seq).toBe('1')
    expect((await post(path, event(winner.event), winner.event)).statusCode).toBe(409)
    const read = await app.inject(await protectedRequest(app, token, d, 'GET', path + '?after=0'))
    expect(read.json().items[0].box).toEqual(winner)
    expect((await db.query('select * from hulog.receipts')).rows).toHaveLength(1)
    await db.exec("update hulog.memberships set role='viewer'")
    expect((await post(path, event())).statusCode).toBe(403)
    expect((await post(path, winner, winner.event)).statusCode).toBe(403)
  } finally {
    await app.close()
    await db.close()
  }
}, 30000)
