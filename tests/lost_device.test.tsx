import { test, expect } from 'vitest'
import { createCode, createSecrets, wrap, unlock } from '../apps/web/src/deviceKeys'
test('lost_device', async () => {
  const secrets = await createSecrets()
  const code = await createCode()
  const box = await wrap('user', code, secrets)
  expect(await unlock('user', '', box)).toBeNull()
  expect(await unlock('user', code, box)).toEqual(secrets)
  await expect(unlock('user', await createCode(), box)).rejects.toThrow('BAD_KEY')
  await expect(unlock('another', code, box)).rejects.toThrow('BAD_KEY')
  expect(await unlock('user', code, box)).toEqual(secrets)
})
