import { expect, test } from 'vitest'
import { decodeEvent, signingBytes, decodeUtf8 } from '../contracts/wire'

const id = '12345678-abcd-4567-8abc-123456789abc'
const event = {
  version: 1, space: id, event: '2' + id.slice(1), device: '3' + id.slice(1), actor: '4' + id.slice(1),
  epoch: 2, policyVersion: 3, baseHead: '100',
  nonce: 'A'.repeat(32), ciphertext: 'A'.repeat(22), signature: 'A'.repeat(86),
}

async function run(scenario: 'canonical') {
  const inputs = { canonical: ['100', '01'] }
  return inputs[scenario].map(baseHead => {
    const result = decodeEvent(JSON.stringify({ ...event, baseHead }))
    return result.ok ? result.value.baseHead : result.error
  })
}

test('canonical', async () => {
  expect(await run('canonical')).toEqual(['100', 'INVALID_INTEGER'])
})

test('orders signed fields independently of input key order', () => {
  const result = decodeEvent(JSON.stringify(Object.fromEntries(Object.entries(event).reverse())))
  if (!result.ok) throw Error(result.error)
  expect(new TextDecoder().decode(signingBytes(result.value))).toBe(
    JSON.stringify([1, event.space, event.event, event.device, event.actor, 2, 3, '100', event.nonce, event.ciphertext]))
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

test('rejects deeply nested JSON without throwing', () => {
  const raw = '['.repeat(100000) + '0' + ']'.repeat(100000)
  expect(decodeEvent(raw)).toEqual({ ok: false, error: 'INVALID_ENVELOPE' })
})
