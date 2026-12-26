import { randomUUID, randomBytes, sign } from 'node:crypto'
import { signingBytes } from '../contracts/wire'
import { test, expect } from 'vitest'
import { sandbox } from './phase7'
import { daily } from '../apps/api/src/snapshots'
test('retention', async () => {
  const { cfg, db, a, b, base, member, close } = await sandbox()
  try {
    const space = randomUUID(),
      actor = randomUUID(),
      pathPersonal = '/v1/spaces/' + space
    expect((await a.call('/v1/spaces', { space, actor, kind: 'personal' })).statusCode).toBe(201)
    const box = {
      version: 1 as const,
      space,
      event: randomUUID(),
      device: a.d.id,
      actor,
      epoch: 1,
      policyVersion: 1,
      baseHead: '0',
      nonce: randomBytes(24).toString('base64url'),
      ciphertext: randomBytes(40).toString('base64url'),
      signature: '',
    }
    box.signature = sign(null, signingBytes(box), a.d.pair.privateKey).toString('base64url')
    expect((await a.call(pathPersonal + '/events', box)).statusCode).toBe(201)
    for (let i = 1; i <= 31; i++) await daily(cfg, new Date(Date.now() - (31 - i) * 86400000))
    const path = base + '/snapshots'
    const items = (await b.call(path)).json().items
    expect((await b.call(path + '/' + items[0].day)).json().archive).toBe('[]')
    const snap = pathPersonal + '/snapshots/' + items[0].day
    expect(JSON.parse((await a.call(snap)).json().archive)[0].box).toEqual(box)
    expect((await db.query('select refs::text from hulog.chunk_refs')).rows).toEqual([
      { refs: '30' },
    ])
    await db.query("update hulog.chunks set wire='{}'")
    expect((await a.call(snap)).statusCode).toBe(503)
    await expect(daily(cfg, new Date(Date.now() + 86400000))).rejects.toThrow('Invalid manifest')
    expect(
      (await db.query('select day from hulog.snapshots where space=$1', [space])).rows,
    ).toHaveLength(30)
    await db.query('update hulog.memberships set left_seq=0 where id=$1', [member])
    expect([items.length, (await b.call(path + '/' + items[0].day)).statusCode]).toEqual([30, 403])
  } finally {
    await close()
  }
}, 30000)
