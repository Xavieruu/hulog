import { expect, test } from 'vitest'
import { randomUUID, generateKeyPairSync } from 'node:crypto'
import { database, uid } from './database'
import { buildServer } from '../apps/api/src/server'
import { connection, device, identity, protectedRequest } from './sessions'

test('join_race', async () => {
  const db = await database(),
    keys = generateKeyPairSync('ed25519')
  const app = await buildServer(connection(db, keys.publicKey))
  async function account(user: string) {
    const session = randomUUID(),
      d = device(user),
      token = identity(keys.privateKey, session, { sub: user })
    await db.query('insert into auth.users values($1) on conflict do nothing', [user])
    await db.query('insert into auth.sessions(id,user_id) values($1,$2)', [session, user])
    const call = async (
      url: string,
      payload?: object,
      method: Parameters<typeof protectedRequest>[3] = payload ? 'POST' : 'GET',
    ) => app.inject(await protectedRequest(app, token, d, method, url, payload))
    expect((await call('/v1/accounts/bootstrap', d.bootstrap)).statusCode).toBe(201)
    return call
  }
  try {
    const owner = await account(uid),
      a = await account(randomUUID()),
      b = await account(randomUUID()),
      admin = await account(randomUUID())
    const space = randomUUID(),
      actor = randomUUID(),
      personal = randomUUID(),
      base = '/v1/spaces/' + space
    for (const data of [
      { space, actor, kind: 'shared' },
      { space: personal, actor: randomUUID(), kind: 'personal' },
    ]) {
      expect((await owner('/v1/spaces', data)).statusCode).toBe(201)
    }
    const invite = async () => {
      const r = await owner(base + '/invites', { expiresInHours: 24 })
      expect(r.statusCode).toBe(201)
      expect(r.json().code).toHaveLength(8)
      return r.json() as { id: string; code: string }
    }
    const join = (who: typeof a, code: string) => who('/v1/join-requests', { code, confirm: true })
    const request = async (who: typeof a, code: string) => {
      const r = await join(who, code.toLowerCase())
      expect(r.statusCode).toBe(201)
      return r.json().id as string
    }
    const decide = (who: typeof owner, id: string, role = 'member') =>
      who('/v1/join-requests/' + id + '/decision', { accept: true, role })
    expect(
      (await owner('/v1/spaces/' + personal + '/invites', { expiresInHours: 24 })).statusCode,
    ).toBe(404)
    const first = await invite()
    const adminRequest = await request(admin, first.code),
      duplicate = await request(b, first.code)
    const approved = await decide(owner, adminRequest, 'admin')
    expect(approved.statusCode).toBe(201)
    expect((await decide(owner, duplicate)).statusCode).toBe(409)
    expect((await join(a, first.code)).statusCode).toBe(404)
    expect(
      (await admin(base + '/members/' + actor, { role: 'viewer', version: 1 }, 'PATCH')).statusCode,
    ).toBe(403)
    const revoked = await invite(),
      rid = await request(a, revoked.code)
    expect((await owner('/v1/invites/' + revoked.id, undefined, 'DELETE')).statusCode).toBe(204)
    expect((await decide(owner, rid)).statusCode).toBe(409)
    expect((await join(b, revoked.code)).statusCode).toBe(404)
    const expired = await invite(),
      eid = await request(b, expired.code)
    await db.query('update hulog.invites set expires_at=now() where id=$1', [expired.id])
    expect((await decide(owner, eid)).statusCode).toBe(409)
    expect((await join(a, expired.code)).statusCode).toBe(404)
    const slots = await Promise.all([
      owner(base + '/members/' + actor, { version: 1, slot: 19 }, 'PATCH'),
      admin(base + '/members/' + approved.json().member, { version: 1, slot: 19 }, 'PATCH'),
    ])
    expect(slots.map((r) => r.statusCode).sort()).toEqual([200, 409])
    // Fill 17 slots, leaving exactly one available to the two applicants.
    await db.query(
      `with users as (insert into auth.users select gen_random_uuid() from generate_series(1,17) returning id),
   accounts as (insert into hulog.accounts(id,root_public,recovery_box) select id,decode(repeat('01',32),'hex'),decode('ff','hex') from users returning id)
   insert into hulog.memberships(id,space,user_id,role,color_slot) select gen_random_uuid(),$1,id,'member',1+row_number() over() from accounts`,
      [space],
    )
    const ra = await request(a, (await invite()).code),
      rb = await request(b, (await invite()).code)
    expect((await decide(admin, ra, 'admin')).statusCode).toBe(403)
    const reads = await Promise.all([
      a(base + '/events'),
      b(base + '/members'),
      b(base + '/grants'),
    ])
    expect(reads.map((r) => r.statusCode)).toEqual([403, 403, 403])
    const results = await Promise.all([decide(owner, ra), decide(admin, rb)])
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409])
    const directory = (await owner(base + '/members')).json().items as { colorSlot: number }[]
    expect(directory).toHaveLength(20)
    const winner = results[0]!.statusCode === 201 ? a : b
    const member = results.find((r) => r.statusCode === 201)!.json().member
    expect((await admin(base + '/members/' + actor, undefined, 'DELETE')).statusCode).toBe(403)
    expect((await owner(base + '/members/' + member, undefined, 'DELETE')).statusCode).toBe(200)
    for (const route of ['/grants', '/members', '/events'])
      expect((await winner(base + route)).statusCode).toBe(403)
    const rotation = (await owner('/v1/spaces'))
      .json()
      .items.find((s: { id: string }) => s.id === space)
    expect([rotation.epoch, rotation.rotating]).toEqual([2, true])
    expect((await owner(base + '/members')).json().former[0].id).toBe(member)
    const another = (await owner(base + '/members'))
      .json()
      .items.find((m: { role: string }) => m.role === 'member')
    expect((await owner(base + '/members/' + another.id, undefined, 'DELETE')).json().epoch).toBe(2)
    expect([
      results.filter((r) => r.statusCode === 201).length,
      new Set(directory.map((m) => m.colorSlot)).size,
      reads.filter((r) => r.statusCode === 200).length,
    ]).toEqual([1, 20, 0])
    for (const status of [404, 404, 429])
      expect((await join(a, 'AAAAAAAA')).statusCode).toBe(status)
    expect(
      (
        await db.query(
          "select has_table_privilege('hulog_api','hulog.spaces','TRUNCATE') as truncate,has_table_privilege('hulog_api','hulog.memberships','DELETE') as remove",
        )
      ).rows,
    ).toEqual([{ truncate: false, remove: false }])
  } finally {
    await app.close()
    await db.close()
  }
}, 30000)
