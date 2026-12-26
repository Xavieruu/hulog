import { createHash, verify, createPublicKey, type KeyObject } from 'node:crypto'
import type { FastifyRequest } from 'fastify'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import postgres from 'postgres'

export type Query = (sql: string, params?: string[]) => Promise<Record<string, string>[]>
export interface Config {
  issuer: string
  key: KeyObject | ReturnType<typeof createRemoteJWKSet>
  transaction: <T>(fn: (q: Query) => Promise<T>) => Promise<T>
  origin?: string
}
export function connect(url: string, issuer: string, origin: string) {
  const sql = postgres(url, { max: 5, prepare: false })
  const config: Config = {
    issuer,
    origin,
    key: createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json')),
    transaction: async <T>(fn: (q: Query) => Promise<T>) =>
      sql.begin(async (tx) => {
        await tx.unsafe('set local role hulog_api')
        return fn(async (text, params = []) => tx.unsafe<Record<string, string>[]>(text, params))
      }) as Promise<T>,
  }
  return { config, close: () => sql.end() }
}
export function deny(statusCode = 403): never {
  throw Object.assign(Error('Request refused'), { statusCode })
}
export const uuid = '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
export const digest = (s: string) => createHash('sha256').update(s).digest('base64url')
export const hex = (s: string) => Buffer.from(s, 'base64url').toString('hex')
export const b64 = (s: string) => Buffer.from(s, 'hex').toString('base64url')
export function signed(key: string, data: Uint8Array | string, signature: string) {
  const der = Buffer.concat([
    Buffer.from('302a300506032b6570032100', 'hex'),
    Buffer.from(key, 'base64url'),
  ])
  if (
    der.length !== 44 ||
    !verify(
      null,
      Buffer.from(data),
      createPublicKey({ key: der, type: 'spki', format: 'der' }),
      Buffer.from(signature, 'base64url'),
    )
  )
    deny()
}
export async function identity(req: FastifyRequest, config: Config) {
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1] ?? deny(401)
  try {
    const opts = {
      issuer: config.issuer,
      audience: 'authenticated',
      algorithms: ['ES256', 'RS256', 'EdDSA'],
      requiredClaims: ['sub', 'exp', 'iat', 'session_id'],
    }
    const { payload: p } =
      typeof config.key === 'function'
        ? await jwtVerify(token, config.key, opts)
        : await jwtVerify(token, config.key, opts)
    if (
      p.role !== 'authenticated' ||
      p.is_anonymous === true ||
      !new RegExp(uuid).test(p.sub ?? '') ||
      !new RegExp(uuid).test(String(p.session_id))
    )
      deny(401)
    const user = p.sub!,
      session = String(p.session_id)
    const [row] = await config.transaction((q) =>
      q(
        "select (created_at>now()-interval '5 minutes')::text fresh from hulog.live_sessions where id=$1 and user_id=$2 and not exists(select 1 from hulog.revoked_sessions where session_id=$1)",
        [session, user],
      ),
    )
    if (!row) deny(401)
    return { user, session, fresh: row.fresh === 'true' }
  } catch {
    deny(401)
  }
}

export async function authorize(req: FastifyRequest, cfg: Config, enrollingKey?: string) {
  const auth = await identity(req, cfg)
  const { user, session } = auth
  function header(name: string, pattern = uuid) {
    const v = req.headers[name]
    return typeof v === 'string' && new RegExp(pattern).test(v) ? v : deny()
  }
  const device = header('x-device'),
    nonce = header('x-challenge'),
    request = header('idempotency-key')
  const proof = header('x-proof', '^[A-Za-z0-9_-]{86}$')
  const key = await cfg.transaction(async (q) => {
    const used = await q(
      'delete from hulog.challenges where nonce=$1 and session_id=$2 and user_id=$3 and expires_at>now() returning nonce',
      [nonce, session, user],
    )
    if (!used.length) deny()
    if (enrollingKey) return enrollingKey
    const [d] = await q(
      "select encode(signing_public,'hex') as key from hulog.devices d join hulog.accounts a on a.id=d.user_id where d.id=$1 and d.user_id=$2 and revoked_at is null and a.status='active' and d.session_id=$3",
      [device, user, session],
    )
    return d ? b64(d.key!) : deny()
  })
  signed(
    key,
    JSON.stringify([
      nonce,
      device,
      request,
      req.method,
      req.url,
      digest(req.body === undefined ? '' : JSON.stringify(req.body)),
    ]),
    proof,
  )
  return { ...auth, device, request, key }
}
