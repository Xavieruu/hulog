import { test, expect } from 'vitest'
import {
  createCode,
  createSecrets,
  wrap,
  unlock,
  rotateSecrets,
  epochKey,
} from '../apps/web/src/deviceKeys'
test('lost_device', async () => {
  const secrets = await createSecrets()
  const code = await createCode()
  const box = await wrap('user', code, secrets)
  const next = rotateSecrets(secrets),
    replacement = await createCode()
  const newBox = await wrap('user', replacement, next)
  expect(await unlock('user', replacement, newBox)).toEqual(next)
  await expect(unlock('user', code, newBox)).rejects.toThrow()
  expect(epochKey(next, 1)).toEqual(epochKey(secrets, 1))
  expect(epochKey(next, 2)).not.toEqual(epochKey(secrets, 1))
  expect(() => epochKey(secrets, 2)).toThrow()
  expect(await unlock('user', '', box)).toBeNull()
  expect(await unlock('user', code, box)).toEqual(secrets)
  await expect(unlock('user', await createCode(), box)).rejects.toThrow('BAD_KEY')
  await expect(unlock('another', code, box)).rejects.toThrow('BAD_KEY')
  expect(await unlock('user', code, box)).toEqual(secrets)
})
