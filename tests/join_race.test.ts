import { expect, test } from 'vitest'
import { randomUUID, generateKeyPairSync } from 'node:crypto'
import { database, uid } from './database'
import { buildServer } from '../apps/api/src/server'
import { connection, device, identity, protectedRequest } from './sessions'

test('join_race', async () => {
  const db = await database(),
    auth = generateKeyPairSync('ed25519'),
    session = randomUUID()
  const app = await buildServer(connection(db, auth.publicKey))
  try {
    await db.query('insert into auth.sessions(id,user_id) values ($1,$2)', [session, uid])
    const token = identity(auth.privateKey, session),
      d = device()
    const post = async (url: string, body: object, request = randomUUID()) =>
      app.inject(await protectedRequest(app, token, d, 'POST', url, body, request))
    expect((await post('/v1/accounts/bootstrap', d.bootstrap)).statusCode).toBe(201)
    const space = randomUUID(),
      ownerMember = randomUUID()
    expect(
      (await post('/v1/spaces', { space, actor: ownerMember, kind: 'shared' })).statusCode,
    ).toBe(201)
    const invite = await post(`/v1/spaces/${space}/invites`, { expiresInHours: 24 })
    expect(invite.statusCode).toBe(201)
    const inviteData = invite.json()
    await db.query(
      "insert into hulog.accounts(id,root_public,recovery_box) values($1,decode($2,'hex'),decode($3,'hex'))",
      ['22222222-2222-4222-8222-222222222222', '01'.repeat(32), 'ff'],
    )
    const requestId = randomUUID()
    await db.query('insert into hulog.join_requests(id,space,invite,user_id) values($1,$2,$3,$4)', [
      requestId,
      space,
      inviteData.id,
      '22222222-2222-4222-8222-222222222222',
    ])
    const decisions = await Promise.all([
      post(
        `/v1/join-requests/${requestId}/decision`,
        { accept: true, role: 'member' },
        randomUUID(),
      ),
      post(
        `/v1/join-requests/${requestId}/decision`,
        { accept: true, role: 'member' },
        randomUUID(),
      ),
    ])
    expect(decisions.map((r) => r.statusCode).sort()).toEqual([201, 409])
    const [countRow] = (
      await db.query<{ count: number }>(
        'select count(*)::int as count from hulog.memberships where space=$1 and left_seq is null',
        [space],
      )
    ).rows
    expect(Number(countRow?.count)).toBe(2)
    const [pendingRow] = (
      await db.query<{ count: number }>(
        "select count(*)::int as count from hulog.join_requests where space=$1 and status='pending'",
        [space],
      )
    ).rows
    expect(Number(pendingRow?.count)).toBe(0)
    expect(
      (await post('/v1/join-requests/' + requestId + '/decision', { accept: true, role: 'member' }))
        .statusCode,
    ).toBe(409)
    expect((await post(`/v1/spaces/${space}/invites`, { expiresInHours: 1 })).statusCode).toBe(201)
    const revoked = await post(`/v1/spaces/${space}/invites`, { expiresInHours: 1 })
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/v1/invites/${revoked.json().id}`,
          headers: (
            await protectedRequest(app, token, d, 'DELETE', `/v1/invites/${revoked.json().id}`)
          ).headers,
        })
      ).statusCode,
    ).toBe(204)
    expect(
      (await post('/v1/join-requests', { code: 'A'.repeat(24), confirm: true })).statusCode,
    ).toBe(404)
  } finally {
    await app.close()
    await db.close()
  }
})
