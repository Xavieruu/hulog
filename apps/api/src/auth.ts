import type { FastifyInstance } from 'fastify'
import { authorize, b64, deny, hex, identity, signed, uuid, type Config } from './policy'
const text = (pattern: string) => ({ type: 'string', pattern })
const pub = text('^[A-Za-z0-9_-]{43}$')
const enrollment = { signingPublic: pub, boxPublic: pub, certificate: text('^[A-Za-z0-9_-]{86}$') }
const recoveryBox = text('^[A-Za-z0-9_-]{64,5461}$')
export const object = (properties: Record<string, unknown>) => ({
  type: 'object',
  additionalProperties: false,
  properties,
  required: Object.keys(properties),
})
export function registerAuth(app: FastifyInstance, cfg: Config) {
  app.post('/v1/devices/challenge', async (req) => {
    const { user, session } = await identity(req, cfg)
    return cfg.transaction(async (q) => {
      await q('delete from hulog.challenges where expires_at<=now()')
      return (
        await q('insert into hulog.challenges(user_id,session_id) values ($1,$2) returning nonce', [
          user,
          session,
        ])
      )[0]
    })
  })
  app.get('/v1/accounts/me', async (req) => {
    const { user, fresh } = await identity(req, cfg)
    const [a] = await cfg.transaction((q) =>
      q(
        "select encode(root_public,'hex') root, encode(recovery_box,'hex') box,version from hulog.accounts where id=$1 and status='active'",
        [user],
      ),
    )
    if (!a) deny(404)
    return { user, rootPublic: b64(a.root!), recoveryBox: b64(a.box!), version: a.version, fresh }
  })
  for (const bootstrap of [true, false]) {
    const body = object(bootstrap ? { ...enrollment, rootPublic: pub, recoveryBox } : enrollment)
    app.post<{ Body: Record<string, string> }>(
      bootstrap ? '/v1/accounts/bootstrap' : '/v1/devices',
      { schema: { body } },
      async (req, reply) => {
        const b = req.body
        const { device, user, session, key, fresh } = await authorize(req, cfg, b.signingPublic!)
        if (!fresh) deny()
        return cfg.transaction(async (q) => {
          if (bootstrap)
            await q(
              "insert into hulog.accounts(id,root_public,recovery_box) values($1,decode($2,'hex'),decode($3,'hex'))",
              [user, hex(b.rootPublic!), hex(b.recoveryBox!)],
            )
          const [a] = await q(
            "select encode(root_public,'hex') root from hulog.accounts where id=$1 and status='active' for update",
            [user],
          )
          if (!a) deny()
          signed(
            b64(a.root!),
            JSON.stringify(['hulog-device-v1', user, device, key, b.boxPublic]),
            b.certificate!,
          )
          await q(
            "insert into hulog.devices(id,user_id,signing_public,box_public,certificate,session_id) values($1,$2,decode($3,'hex'),decode($4,'hex'),decode($5,'hex'),$6)",
            [device, user, hex(key), hex(b.boxPublic!), hex(b.certificate!), session],
          )
          reply.code(201)
          return { device }
        })
      },
    )
  }
  app.get('/v1/devices', async (req) => {
    const { user, device, session } = await authorize(req, cfg)
    return cfg.transaction(async (q) => {
      await q('update hulog.devices set last_seen=now() where id=$1', [device])
      return {
        items: await q(
          'select id,last_seen,revoked_at,session_id=$2 as current_session from hulog.devices where user_id=$1 order by last_seen desc',
          [user, session],
        ),
      }
    })
  })
  app.delete<{ Params: { id: string }; Body: { version: number; recoveryBox: string } }>(
    '/v1/devices/:id',
    {
      schema: {
        params: object({ id: text(uuid) }),
        body: object({ version: { type: 'integer', minimum: 1 }, recoveryBox }),
      },
    },
    async (req, reply) => {
      const { user, fresh, device, session } = await authorize(req, cfg)
      if (!fresh || device === req.params.id) deny()
      await cfg.transaction(async (q) => {
        const [account] = await q(
          'select personal_epoch from hulog.accounts where id=$1 and version=$2 for update',
          [user, String(req.body.version)],
        )
        if (!account) deny(409)
        const epoch = Number(account.personal_epoch) + 1
        if (Buffer.from(req.body.recoveryBox, 'base64url').length !== 40 + 32 * (epoch + 1))
          deny(400)
        const spaces = await q(
          'select s.id,s.kind from hulog.spaces s join hulog.memberships m on m.space=s.id where m.user_id=$1 and m.left_seq is null order by s.id for update of s',
          [user],
        )
        const [target] = await q(
          'update hulog.devices set revoked_at=now() where id=$1 and user_id=$2 and revoked_at is null returning session_id',
          [req.params.id, user],
        )
        if (!target) deny(404)
        if (target.session_id === session) deny(409)
        if (target.session_id) {
          await q('insert into hulog.revoked_sessions values($1,$2) on conflict do nothing', [
            target.session_id,
            user,
          ])
          await q('delete from hulog.challenges where session_id=$1', [target.session_id])
        }
        await q(
          "update hulog.accounts set recovery_box=decode($1,'hex'),personal_epoch=$2,version=version+1 where id=$3",
          [hex(req.body.recoveryBox), String(epoch), user],
        )
        for (const s of spaces)
          await q(
            "update hulog.spaces set epoch=epoch+case when rotation_pending then 0 else 1 end,rotation_pending=(kind='shared') where id=$1",
            [s.id!],
          )
      })
      reply.code(204)
    },
  )
  app.post<{ Body: { recoveryBox: string; version: number } }>(
    '/v1/accounts/recovery',
    { schema: { body: object({ recoveryBox, version: { type: 'integer', minimum: 1 } }) } },
    async (req) => {
      const { user, fresh } = await authorize(req, cfg)
      if (!fresh) deny()
      const [row] = await cfg.transaction((q) =>
        q(
          "update hulog.accounts set recovery_box=decode($1,'hex'),version=version+1 where id=$2 and version=$3 and octet_length(decode($1,'hex'))=40+32*(personal_epoch+1) returning version",
          [hex(req.body.recoveryBox), user, String(req.body.version)],
        ),
      )
      return row ?? deny(409)
    },
  )
  app.post(
    '/v1/accounts/reset/check',
    { schema: { body: object({ confirmation: { const: 'RESET MY EMPTY ACCOUNT' } }) } },
    async (req) => {
      const { user, fresh } = await authorize(req, cfg)
      if (!fresh) deny()
      const rows = await cfg.transaction((q) =>
        q(
          'select id from hulog.accounts where id=$1 and not exists(select 1 from hulog.memberships where user_id=$1)',
          [user],
        ),
      )
      if (!rows.length) deny(409)
      return { eligible: true }
    },
  )
}
