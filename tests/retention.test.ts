import { test, expect } from 'vitest'
import { sandbox } from './phase7'
import { daily } from '../apps/api/src/snapshots'
test('retention', async () => {
  const { cfg, db, b, base, member, close } = await sandbox()
  try {
    for (let i = 1; i <= 31; i++) await daily(cfg, new Date(Date.now() - (31 - i) * 86400000))
    const path = base + '/snapshots'
    const items = (await b.call(path)).json().items
    expect((await b.call(path + '/' + items[0].day)).json().archive).toBe('[]')
    await db.query('update hulog.memberships set left_seq=0 where id=$1', [member])
    expect([items.length, (await b.call(path + '/' + items[0].day)).statusCode]).toEqual([30, 403])
  } finally {
    await close()
  }
}, 30000)
