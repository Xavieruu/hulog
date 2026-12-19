import { expect, test } from 'vitest'
import { database, uid, other } from './database'
import { buildServer } from '../apps/api/src/server'

test('rls', async () => {
  const db = await database()
  try {
    await db.query(
      "insert into hulog.accounts (id,root_public,recovery_box) values ($1,decode(repeat('01',32),'hex'),decode('ab','hex'))",
      [uid],
    )
    await db.exec('set role anon')
    await expect(db.query('select * from hulog.accounts')).rejects.toMatchObject({ code: '42501' })
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${other}'`)
    expect((await db.query('select id from hulog.accounts')).rows).toEqual([])
    await db.exec(`set request.jwt.claim.sub='${uid}'`)
    expect((await db.query('select id from hulog.accounts')).rows).toEqual([{ id: uid }])
    await expect(db.query('select recovery_box from hulog.accounts')).rejects.toMatchObject({
      code: '42501',
    })
    await expect(db.query('delete from hulog.accounts')).rejects.toMatchObject({ code: '42501' })
    await expect(db.query('select * from hulog.events')).rejects.toMatchObject({ code: '42501' })
    const app = await buildServer()
    expect((await app.inject('/ready')).statusCode).toBe(200)
    expect((await app.inject('/v1/accounts/me')).statusCode).toBe(404)
    await app.close()
  } finally {
    await db.close()
  }
}, 30000)
