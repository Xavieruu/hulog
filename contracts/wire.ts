import Ajv from 'ajv'
import schema from './event.schema.json' with { type: 'json' }
import type { Envelope, Result } from './models'

const valid = new Ajv().compile<Envelope>(schema)

export function signingBytes(e: Envelope): Uint8Array {
  return new TextEncoder().encode(JSON.stringify([
    e.version, e.space, e.event, e.device, e.actor, e.epoch,
    e.policyVersion, e.baseHead, e.nonce, e.ciphertext,
  ]))
}

export function decodeEvent(raw: string): Result<Envelope> {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { ok: false, error: 'INVALID_JSON' }
  }
  if (!valid(value)) {
    const integer = valid.errors?.some(e => e.instancePath === '/baseHead')
    return { ok: false, error: integer ? 'INVALID_INTEGER' : 'INVALID_ENVELOPE' }
  }
  // The v1 schema is flat and every legal string contains only ASCII word
  // characters or hyphens. Compare its compact spelling to catch duplicates,
  // escaped keys and rounded numeric literals before signing.
  if (JSON.stringify(value) !== raw.replace(/[ \t\n\r]/g, '')) {
    return { ok: false, error: 'NONCANONICAL' }
  }
  return { ok: true, value }
}

export function decodeUtf8(bytes: Uint8Array): Result<Envelope> {
  let raw: string
  try {
    raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    return { ok: false, error: 'INVALID_UTF8' }
  }
  return decodeEvent(raw)
}
