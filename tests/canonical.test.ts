import { expect, test } from 'vitest'
import { decodeEvent, signingBytes, decodeUtf8 } from '../contracts/wire'

const id = '12345678-abcd-4567-8abc-123456789abc'
const event = {
  version: 1, space: id, event: id, device: id, actor: id,
  epoch: 1, policyVersion: 1, baseHead: '100',
  nonce: 'A'.repeat(32), ciphertext: 'A'.repeat(22), signature: 'A'.repeat(86),
}

test('canonical', () => {
  expect(['100', '01'].map(baseHead => {
    const result = decodeEvent(JSON.stringify({ ...event, baseHead }))
    return result.ok ? result.value.baseHead : result.error
  })).toEqual(['100', 'INVALID_INTEGER'])
})

test('orders signed fields independently of input key order', () => {
  const result = decodeEvent(JSON.stringify(Object.fromEntries(Object.entries(event).reverse())))
  if (!result.ok) throw Error(result.error)
  expect(new TextDecoder().decode(signingBytes(result.value))).toBe(
    JSON.stringify([1, id, id, id, id, 1, 1, '100', event.nonce, event.ciphertext]))
})

test.each([
  { baseHead: 9007199254740992 }, { epoch: 9007199254740992 }, { baseHead: '1\n' },
  { space: 'oops' }, { actor: id.toUpperCase() }, { version: 2 }, { extra: 1 },
  { nonce: event.nonce + '=' }, { signature: 'A'.repeat(85) + 'B' },
  { ciphertext: 'A'.repeat(21) }, { ciphertext: 'A'.repeat(25) },
])('rejects %j', patch => {
  expect(decodeEvent(JSON.stringify({ ...event, ...patch })).ok).toBe(false)
})

test('rejects duplicate keys including escaped spellings', () => {
  expect(decodeEvent('{"vers\\u0069on":1,' + JSON.stringify(event).slice(1)).ok).toBe(false)
})

test('rejects malformed UTF-8', () => {
  expect(decodeUtf8(Uint8Array.of(0xff))).toEqual({ ok: false, error: 'INVALID_UTF8' })
})
