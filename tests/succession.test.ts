import { test, expect } from 'vitest'
import { sandbox } from './phase7'
test('succession', async () => {
  const { db, a, b, base, member, space, close } = await sandbox()
  try {
    const act = (action: string, who = a) => who.call(base + '/lifecycle', { action, member })
    expect((await a.call('/v1/lifecycle')).json().items[0].actions[0].member).toBe(member)
    const blocked = await a.call('/v1/account/delete', { confirm: 'DELETE' })
    expect(blocked.statusCode).toBe(409)
    expect((await act('nominate')).statusCode).toBe(200)
    expect((await act('accept', b)).statusCode).toBe(409)
    const cancelled = await act('cancel')
    expect((await act('accept', b)).statusCode).toBe(409)
    await act('nominate')
    await db.query("update hulog.successions set eligible_at=now()-interval '1 day'")
    const transferred = await act('accept', b)
    expect([blocked.json().state, cancelled.json().state, transferred.json().state]).toEqual([
      'BLOCKED',
      'CANCELLED',
      'TRANSFERRED',
    ])
    expect((await act('archive')).statusCode).toBe(403)
    expect((await act('archive', b)).statusCode).toBe(409)
    expect((await a.call('/v1/account/delete', { confirm: 'DELETE' })).statusCode).toBe(200)
    expect((await act('archive', b)).statusCode).toBe(200)
    expect((await act('trash', b)).statusCode).toBe(200)
    expect((await b.call(base + '/events')).statusCode).toBe(403)
    expect((await act('restore', b)).statusCode).toBe(200)
    await act('archive', b)
    await act('trash', b)
    await db.query("update hulog.spaces set purge_at=now()-interval '1 day' where id=$1", [space])
    expect((await act('restore', b)).statusCode).toBe(409)
    await db.exec('select hulog.purge_due()')
    expect((await db.query('select id from hulog.spaces')).rows).toHaveLength(0)
  } finally {
    await close()
  }
}, 30000)
