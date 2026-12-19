import { generateKeyPairSync, sign, randomUUID, randomBytes, type KeyObject } from 'node:crypto'
import type { buildServer } from '../apps/api/src/server'
type FastifyInstance = Awaited<ReturnType<typeof buildServer>>
import { digest, type Config } from '../apps/api/src/policy'
import { uid, database } from './database'
const issuer = 'http://localhost/auth/v1'
export function connection(db: Awaited<ReturnType<typeof database>>, key: KeyObject): Config {
  return {
    issuer,
    key,
    transaction: (fn) =>
      db.transaction(async (t) => {
        await t.exec('set local role hulog_api')
        return fn(async (sql, args) => (await t.query<Record<string, string>>(sql, args)).rows)
      }),
  }
}
export function identity(key: KeyObject, session: string, override = {}) {
  const now = Math.floor(Date.now() / 1000)
  const encode = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')
  const content =
    encode({ alg: 'EdDSA' }) +
    '.' +
    encode({
      sub: uid,
      role: 'authenticated',
      session_id: session,
      aud: 'authenticated',
      iss: issuer,
      iat: now,
      exp: now + 600,
      ...override,
    })
  return content + '.' + sign(null, Buffer.from(content), key).toString('base64url')
}
export function device(user = uid) {
  const id = randomUUID(),
    root = generateKeyPairSync('ed25519'),
    pair = generateKeyPairSync('ed25519')
  const signingPublic = pair.publicKey.export({ format: 'jwk' }).x!,
    boxPublic = randomBytes(32).toString('base64url')
  const certificate = sign(
    null,
    Buffer.from(JSON.stringify(['hulog-device-v1', user, id, signingPublic, boxPublic])),
    root.privateKey,
  ).toString('base64url')
  return {
    id,
    pair,
    bootstrap: {
      rootPublic: root.publicKey.export({ format: 'jwk' }).x!,
      recoveryBox: randomBytes(96).toString('base64url'),
      signingPublic,
      boxPublic,
      certificate,
    },
  }
}
export async function protectedRequest(
  app: FastifyInstance,
  token: string,
  d: ReturnType<typeof device>,
  method: 'GET' | 'POST' | 'DELETE' | 'PATCH',
  url: string,
  payload?: object,
  request = randomUUID(),
) {
  const authorization = 'Bearer ' + token
  const { nonce } = (
    await app.inject({ url: '/v1/devices/challenge', method: 'POST', headers: { authorization } })
  ).json()
  const proof = sign(
    null,
    Buffer.from(
      JSON.stringify([
        nonce,
        d.id,
        request,
        method,
        url,
        digest(payload ? JSON.stringify(payload) : ''),
      ]),
    ),
    d.pair.privateKey,
  ).toString('base64url')
  return {
    method,
    url,
    ...(payload ? { payload } : {}),
    headers: {
      authorization,
      'x-device': d.id,
      'x-challenge': nonce,
      'idempotency-key': request,
      'x-proof': proof,
    },
  }
}
