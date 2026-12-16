import { beforeAll, test, expect } from 'vitest'
import s from 'libsodium-wrappers'
import data from '../contracts/crypto.json'
import { signingBytes } from '../contracts/wire'
import { openEvent, sealEvent, type Header, type Keys } from '../packages/core/src/crypto'

const f = data.cross_open
const header = f.header as Header
let keys: Keys
beforeAll(async () => {
  await s.ready
  keys = {
    spaceKey: s.from_base64(f.spaceKey),
    verifyKey: s.from_base64(f.verifyKey),
    signingKey: s.crypto_sign_seed_keypair(s.from_base64(f.seed)).privateKey,
  }
})

async function run(name: 'cross_open') {
  const { nonce, ciphertext, signature, badTag, badTagSignature, wrongSigner } = data[name].vectors[1]!
  const box = { ...header, nonce, ciphertext, signature }
  const outcomes = []
  for (const input of [
    box,
    { ...box, ciphertext: badTag, signature: badTagSignature },
    { ...box, signature: wrongSigner },
  ]) {
    const result = await openEvent(input, keys)
    if (result.ok) expect(result.value.payload).toEqual(f.payload)
    outcomes.push(result.ok ? result.value.payload.amountMinor : result.error)
  }
  return outcomes
}

function fixture(message: Uint8Array, nonce: Uint8Array) {
  const bytes = s.crypto_aead_xchacha20poly1305_ietf_encrypt(
    message, JSON.stringify(Object.values(header)), null, nonce, keys.spaceKey,
  )
  const box = { ...header, nonce: s.to_base64(nonce), ciphertext: s.to_base64(bytes), signature: '' }
  box.signature = s.to_base64(s.crypto_sign_detached(signingBytes(box), keys.signingKey!))
  return box
}

test('cross_open', async () => {
  expect(await run('cross_open')).toEqual(['50000', 'BAD_TAG', 'BAD_SIGNATURE'])
})

test('JS produces exact Dart-readable bytes', () => {
  const v = f.vectors[0]!
  const box = fixture(s.from_string(JSON.stringify(f.payload)), s.from_base64(v.nonce))
  expect(box.ciphertext).toBe(v.ciphertext)
  expect(box.signature).toBe(v.signature)
})

test('production sealing uses fresh nonces', async () => {
  const event = { header, payload: f.payload }
  const box = await sealEvent(event, keys)
  expect(box).toEqual(fixture(s.from_string(JSON.stringify(event.payload)), s.from_base64(box.nonce)))
  expect(box.nonce).not.toBe((await sealEvent(event, keys)).nonce)
  expect(await openEvent(box, keys)).toEqual({ ok: true, value: event })
})

test('reject ambiguous authenticated payloads', async () => {
  for (const bytes of [...data.invalidPayloads.map(raw => s.from_string(raw)), Uint8Array.of(123,34,255,34,58,49,125)]) {
    const box = fixture(bytes, s.randombytes_buf(24))
    expect(await openEvent(box, keys)).toEqual({ ok: false, error: 'INVALID_JSON' })
  }
})

test('refuse unsafe nested values before sealing', async () => {
  for (const raw of data.invalidPayloads.slice(2)) {
    await expect(sealEvent({ header, payload: JSON.parse(raw) }, keys)).rejects.toThrow('Invalid payload')
  }
})
