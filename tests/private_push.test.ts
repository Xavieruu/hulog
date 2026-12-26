import { test, expect } from 'vitest'
import { sandbox } from './phase7'
import { deliver } from '../apps/api/src/notifications'
test('private_push', async () => {
  const { cfg, a, b, base, member, db, close } = await sandbox()
  try {
    expect((await b.call('/v1/push', { provider: 'fcm', token: 'x'.repeat(80) })).statusCode).toBe(
      200,
    )
    await a.call(base + '/lifecycle', { action: 'transfer', member })
    const sent: object[] = []
    const send = async (_provider: string, _token: string, payload: object) => {
      sent.push(payload)
      return 'invalid' as const
    }
    await deliver(cfg, send)
    await deliver(cfg, send)
    expect([Object.keys(sent[0]!).filter((k) => k !== 'hint').length, sent.length]).toEqual([0, 1])
    expect((await db.query('select * from hulog.push_tokens')).rows).toHaveLength(0)
    expect((await b.call('/v1/inbox')).json().items[0].kind).toBe('ownership')
    expect((await b.call('/v1/inbox/read', { all: true })).statusCode).toBe(200)
  } finally {
    await close()
  }
}, 30000)
