import sodium from 'libsodium-wrappers'
import type { Envelope, Result } from '../../../contracts/models'
import { decodeEvent, signingBytes } from '../../../contracts/wire'

export type Header = Omit<Envelope, 'nonce' | 'ciphertext' | 'signature'>
export type Event = { header: Header; payload: Record<string, unknown> }
export type Keys = {
  spaceKey: Uint8Array
  verifyKey: Uint8Array
  signingKey?: Uint8Array
}

function aad(h: Header) {
  return new TextEncoder().encode(JSON.stringify([
    h.version, h.space, h.event, h.device, h.actor, h.epoch, h.policyVersion, h.baseHead,
  ]))
}

export async function sealEvent(event: Event, keys: Keys): Promise<Envelope> {
  await sodium.ready
  if (!keys.signingKey) throw new Error('Signing key required')
  const nonce = sodium.randombytes_buf(24)
  const cipher = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    JSON.stringify(event.payload), aad(event.header), null, nonce, keys.spaceKey,
  )
  const box = {
    ...event.header, nonce: sodium.to_base64(nonce),
    ciphertext: sodium.to_base64(cipher), signature: '',
  }
  box.signature = sodium.to_base64(sodium.crypto_sign_detached(signingBytes(box), keys.signingKey))
  if (!decodeEvent(JSON.stringify(box)).ok) throw new Error('Invalid header')
  return box
}

export async function openEvent(box: Envelope, keys: Keys): Promise<Result<Event>> {
  await sodium.ready
  const decoded = decodeEvent(JSON.stringify(box))
  if (!decoded.ok) return decoded
  const { signature, nonce, ciphertext, ...header } = decoded.value
  if (!sodium.crypto_sign_verify_detached(
    sodium.from_base64(signature), signingBytes(decoded.value), keys.verifyKey,
  )) return { ok: false, error: 'BAD_SIGNATURE' }

  let bytes: Uint8Array
  try {
    bytes = sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null, sodium.from_base64(ciphertext), aad(header), sodium.from_base64(nonce), keys.spaceKey,
    )
  } catch {
    return { ok: false, error: 'BAD_TAG' }
  }
  try {
    const text = new TextDecoder('utf8', { fatal: true, ignoreBOM: true }).decode(bytes)
    const payload = JSON.parse(text)
    if (payload && typeof payload === 'object' && !Array.isArray(payload) && JSON.stringify(payload) === text) {
      return { ok: true, value: { header, payload } }
    }
  } catch {
    return { ok: false, error: 'INVALID_JSON' }
  }
  return { ok: false, error: 'INVALID_JSON' }
}
