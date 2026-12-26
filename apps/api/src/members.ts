import { createHmac, randomInt } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { authorize, deny, uuid, b64, hex, signed, type Config, type Query } from './policy'
import { object } from './auth'

const path = '/v1/spaces/:space'
const params = object({ space: { type: 'string', pattern: uuid } })
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code = () => Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join('')
async function hash(q: Query, value: string) {
  const [key] = await q('select secret from hulog.invite_secret where singleton')
  if (!key?.secret) deny(503)
  return createHmac('sha256', key.secret).update(value.toUpperCase().replace('-', '')).digest('hex')
}
async function shared(q: Query, space: string) {
  const [row] = await q(
    "select head::text,epoch,policy_version,rotation_pending::text from hulog.spaces where id=$1 and kind='shared' and trashed_at is null and archived_at is null for update",
    [space],
  )
  if (!row) deny(404)
  return row
}

async function membership(q: Query, space: string, user: string) {
  const [row] = await q(
    `select m.id,m.role from hulog.memberships m join hulog.spaces s on s.id=m.space where m.space=$1 and m.user_id=$2 and m.left_seq is null and s.kind='shared' and s.trashed_at is null and s.archived_at is null`,
    [space, user],
  )
  return row
}
function canManage(row: { id?: string; role?: string } | undefined) {
  if (!row || !['owner', 'admin'].includes(row.role ?? '')) deny()
  return row
}

async function directory(q: Query, space: string, pending = false) {
  const rows = await q(
    `select m.id as member,m.user_id as "user", d.id device,encode(d.signing_public,'hex') pub,encode(d.box_public,'hex') box,encode(a.root_public,'hex') root,encode(d.certificate,'hex') cert,
 (d.revoked_at is not null)::text revoked
 from hulog.${pending ? 'join_requests' : 'memberships'} m join hulog.accounts a on m.user_id=a.id join hulog.devices d on d.user_id=m.user_id
 where m.space=$1 ${pending ? "and m.status='pending' and d.revoked_at is null" : ''} order by m.id,d.id`,
    [space],
  )
  return rows.map((r) => ({
    user: r.user,
    member: r.member,
    device: r.device,
    rootPublic: b64(r.root!),
    signingPublic: b64(r.pub!),
    boxPublic: b64(r.box!),
    certificate: b64(r.cert!),
    revoked: r.revoked === 'true',
  }))
}
type Grant = { epoch: number; device: string; box: string; signature: string }
const grants = {
  type: 'array',
  maxItems: 400,
  items: object({
    epoch: { type: 'integer', minimum: 1 },
    device: { type: 'string', pattern: uuid },
    box: { type: 'string', pattern: '^[A-Za-z0-9_-]{107}$' },
    signature: { type: 'string', pattern: '^[A-Za-z0-9_-]{86}$' },
  }),
}
async function distribute(
  q: Query,
  space: string,
  member: string,
  auth: Awaited<ReturnType<typeof authorize>>,
  epoch: number,
  items: Grant[],
) {
  const devices = (await directory(q, space)).filter((d) => d.member === member && !d.revoked)
  if (!devices.length || items.length !== devices.length * epoch) deny(409)
  for (const d of devices)
    for (let n = 1; n <= epoch; n++) {
      const g = items.find((g) => g.epoch === n && g.device === d.device)
      if (!g) deny(409)
      signed(
        auth.key,
        JSON.stringify(['hulog-rotation-v1', space, n, member, g.device, g.box]),
        g.signature,
      )
      await q(
        "insert into hulog.grants(space,member,epoch,key_version,sealed_key,sender_device,signature,recipient_device) values($1,$2,$3,(select coalesce(max(key_version),0)+1 from hulog.grants where space=$1 and member=$2 and epoch=$3),decode($4,'hex'),$5,decode($6,'hex'),$7) on conflict do nothing",
        [space, member, String(n), hex(g.box), auth.device, hex(g.signature), g.device],
      )
    }
}
export function registerMembers(app: FastifyInstance, cfg: Config) {
  app.post<{ Params: { space: string }; Body: { member: string; grants: Grant[] } }>(
    path + '/history-keys',
    { schema: { params, body: object({ member: { type: 'string', pattern: uuid }, grants }) } },
    async (req) => {
      const auth = await authorize(req, cfg),
        space = req.params.space
      return cfg.transaction(async (q) => {
        const state = await shared(q, space)
        const actor = await membership(q, space, auth.user)
        if (!actor || state.rotation_pending === 'true') deny()
        if (actor.id !== req.body.member) canManage(actor)
        if (
          !(
            await q(
              'select 1 from hulog.memberships where space=$1 and id=$2 and left_seq is null',
              [space, req.body.member],
            )
          ).length
        )
          deny()
        await distribute(q, space, req.body.member, auth, Number(state.epoch), req.body.grants)
        return { ok: true }
      })
    },
  )
  app.get('/v1/my-requests', async (req) => {
    const auth = await authorize(req, cfg)
    return cfg.transaction(async (q) => ({
      items: await q(
        "select r.id,case when i.revoked_at is not null or i.expires_at<=now() then 'expired' else r.status end as status,encode(a.root_public,'hex') as fingerprint from hulog.join_requests r join hulog.invites i on i.id=r.invite join hulog.accounts a on a.id=r.user_id where r.user_id=$1 and r.status<>'accepted' order by requested_at desc limit 5",
        [auth.user],
      ),
    }))
  })
  app.delete<{ Params: { space: string; member: string } }>(
    path + '/members/:member',
    {
      schema: {
        params: object({
          space: { type: 'string', pattern: uuid },
          member: { type: 'string', pattern: uuid },
        }),
      },
    },
    async (req) => {
      const auth = await authorize(req, cfg)
      const { space, member } = req.params
      return cfg.transaction(async (q) => {
        const state = await shared(q, space)
        const actor = await membership(q, space, auth.user)
        const [target] = await q(
          'select role from hulog.memberships where space=$1 and id=$2 and left_seq is null',
          [space, member],
        )
        if (!actor || !target || target.role === 'owner') deny()
        if (
          actor.id !== member &&
          actor.role !== 'owner' &&
          !(actor.role === 'admin' && target.role !== 'admin')
        )
          deny()
        await q('update hulog.memberships set left_seq=$3 where space=$1 and id=$2', [
          space,
          member,
          state.head!,
        ])
        await q(
          'update hulog.invites set revoked_at=now() where space=$1 and created_by=$2 and used_at is null',
          [space, member],
        )
        const [next] = await q(
          'update hulog.spaces set rotation_pending=true,epoch=epoch+case when rotation_pending then 0 else 1 end,policy_version=policy_version+1 where id=$1 returning epoch',
          [space],
        )
        return { member, epoch: next!.epoch, rotating: true }
      })
    },
  )
  app.patch<{
    Params: { space: string; member: string }
    Body: { version: number; slot?: number; role?: string }
  }>(
    path + '/members/:member',
    {
      schema: {
        params: object({
          space: { type: 'string', pattern: uuid },
          member: { type: 'string', pattern: uuid },
        }),
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            version: { type: 'integer', minimum: 1 },
            slot: { type: 'integer', minimum: 0, maximum: 19 },
            role: { enum: ['admin', 'member', 'viewer'] },
          },
          required: ['version'],
          oneOf: [{ required: ['slot'] }, { required: ['role'] }],
        },
      },
    },
    async (req) => {
      const auth = await authorize(req, cfg)
      const { space, member } = req.params
      return cfg.transaction(async (q) => {
        const state = await shared(q, space)
        const actor = await membership(q, space, auth.user)
        if (!actor) deny()
        const { version, role, slot } = req.body
        if (
          role !== undefined ? actor.role !== 'owner' || actor.id === member : actor.id !== member
        )
          deny()
        if (Number(state.policy_version) !== version) deny(409)
        const [row] = await q(
          'update hulog.memberships set ' +
            (role !== undefined ? 'role' : 'color_slot') +
            '=$3 where space=$1 and id=$2 and left_seq is null returning id,role,color_slot as "colorSlot"',
          [space, member, role ?? String(slot)],
        )
        if (!row) deny(404)
        await q('update hulog.spaces set policy_version=policy_version+1 where id=$1', [space])
        return { ...row, policyVersion: version + 1 }
      })
    },
  )
  app.get<{ Params: { space: string } }>(path + '/members', { schema: { params } }, async (req) => {
    const auth = await authorize(req, cfg)
    return cfg.transaction(async (q) => {
      const current = await membership(q, req.params.space, auth.user)
      if (!current) deny()
      return {
        hidden: (
          await q('select marker from hulog.tombstones where space=$1', [req.params.space])
        ).map((r) => r.marker),
        devices: await directory(q, req.params.space),
        former: await q(
          'select id,user_id as "userId",role,color_slot as "colorSlot",joined_seq::text as "joinedSeq",left_seq::text as "leftSeq" from hulog.memberships where space=$1 and left_seq is not null order by left_seq,id',
          [req.params.space],
        ),
        items: await q(
          `select id,user_id as "userId",role,color_slot as "colorSlot",joined_seq as "joinedSeq" from hulog.memberships where space=$1 and left_seq is null order by joined_seq,id`,
          [req.params.space],
        ),
      }
    })
  })

  app.post<{ Params: { space: string }; Body: { expiresInHours?: number } }>(
    path + '/invites',
    {
      schema: {
        params,
        body: object({ expiresInHours: { type: 'integer', minimum: 1, maximum: 24 } }),
      },
    },
    async (req, reply) => {
      const auth = await authorize(req, cfg)
      return cfg.transaction(async (q) => {
        await shared(q, req.params.space)
        const owner = canManage(await membership(q, req.params.space, auth.user))
        const invitation = code()
        const [row] = await q(
          `insert into hulog.invites(id,space,code_hash,created_by,expires_at) values($1,$2,decode($3,'hex'),$4,now()+make_interval(hours => $5::int)) returning id,expires_at`,
          [
            crypto.randomUUID(),
            req.params.space,
            await hash(q, invitation),
            owner.id!,
            String(req.body.expiresInHours ?? 24),
          ],
        )
        if (!row) deny(503)
        reply.code(201)
        return { id: row.id, code: invitation, expiresAt: row.expires_at }
      })
    },
  )

  app.delete<{ Params: { id: string } }>(
    '/v1/invites/:id',
    { schema: { params: object({ id: { type: 'string', pattern: uuid } }) } },
    async (req, reply) => {
      const auth = await authorize(req, cfg)
      await cfg.transaction(async (q) => {
        const [row] = await q('select i.space from hulog.invites i where i.id=$1', [req.params.id])
        if (!row) deny(404)
        await shared(q, row.space!)
        canManage(await membership(q, row.space!, auth.user))
        await q('update hulog.invites set revoked_at=coalesce(revoked_at,now()) where id=$1', [
          req.params.id,
        ])
        await q(
          "update hulog.join_requests set status='expired' where invite=$1 and status='pending'",
          [req.params.id],
        )
      })
      reply.code(204)
    },
  )

  app.post<{ Body: { code: string; confirm: boolean } }>(
    '/v1/join-requests',
    {
      schema: {
        body: object({
          code: { type: 'string', pattern: '^[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}$' },
          confirm: { type: 'boolean' },
        }),
      },
    },
    async (req, reply) => {
      const auth = await authorize(req, cfg)
      if (!req.body.confirm) deny(400)
      const result = await cfg.transaction(async (q) => {
        const ip = await hash(q, 'ip:' + req.ip)
        await q('select pg_advisory_xact_lock(hashtext($1)),pg_advisory_xact_lock(hashtext($2))', [
          ip,
          auth.user,
        ])
        await q(
          "delete from hulog.invite_attempts where attempted_at<=clock_timestamp()-interval '15 minutes'",
        )
        const [counts] = await q(
          'select count(*) filter(where user_id=$1) as account,count(*) filter(where ip_hash=$2) as ip from hulog.invite_attempts',
          [auth.user, ip],
        )
        if (Number(counts?.account) >= 5 || Number(counts?.ip) >= 5) deny(429)
        const [invite] = await q(
          `select i.id,i.space from hulog.invites i join hulog.spaces s on s.id=i.space where s.kind='shared' and s.trashed_at is null and s.archived_at is null and i.code_hash=decode($1,'hex') and i.revoked_at is null and i.used_at is null and i.expires_at>clock_timestamp() for update of i`,
          [await hash(q, req.body.code)],
        )
        if (!invite) {
          await q('insert into hulog.invite_attempts(user_id,ip_hash) values($1,$2)', [
            auth.user,
            ip,
          ])
          return null
        }
        const existing = await membership(q, invite.space!, auth.user)
        if (existing) deny(409)
        const [request] = await q(
          `insert into hulog.join_requests(id,space,invite,user_id) values($1,$2,$3,$4) returning id,space,status`,
          [crypto.randomUUID(), invite.space!, invite.id!, auth.user],
        )
        reply.code(201)
        return request
      })
      return result ?? deny(404)
    },
  )

  app.get<{ Params: { space: string } }>(
    '/v1/spaces/:space/join-requests',
    { schema: { params } },
    async (req) => {
      const auth = await authorize(req, cfg)
      return cfg.transaction(async (q) => {
        canManage(await membership(q, req.params.space, auth.user))
        return {
          devices: await directory(q, req.params.space, true),
          items: await q(
            `select r.id,r.user_id as "userId",r.status,r.requested_at as "requestedAt" from hulog.join_requests r join hulog.invites i on i.id=r.invite where r.space=$1 and r.status='pending' and i.used_at is null and i.revoked_at is null and i.expires_at>now() order by r.requested_at,r.id`,
            [req.params.space],
          ),
        }
      })
    },
  )

  app.post<{
    Params: { id: string }
    Body: { accept: boolean; role?: string; verifiedKey?: string; grants?: Grant[] }
  }>(
    '/v1/join-requests/:id/decision',
    {
      schema: {
        params: object({ id: { type: 'string', pattern: uuid } }),
        body: {
          ...object({
            accept: { type: 'boolean' },
            role: { enum: ['admin', 'member', 'viewer'] },
            verifiedKey: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' },
            grants,
          }),
          required: ['accept', 'role'],
        },
      },
    },
    async (req, reply) => {
      const auth = await authorize(req, cfg)
      return cfg.transaction(async (q) => {
        const [scope] = await q('select space from hulog.join_requests where id=$1', [
          req.params.id,
        ])
        if (!scope) deny(404)
        const state = await shared(q, scope.space!)
        const manager = canManage(await membership(q, scope.space!, auth.user))
        const [request] = await q('select * from hulog.join_requests where id=$1 for update', [
          req.params.id,
        ])
        if (!request || request.status !== 'pending') deny(409)
        if (!req.body.accept) {
          await q(
            "update hulog.join_requests set status='denied',decided_at=now(),decided_by=$2 where id=$1",
            [req.params.id, manager.id!],
          )
          return { status: 'denied' }
        }
        if (req.body.role === 'admin' && manager.role !== 'owner') deny()
        if (state.rotation_pending === 'true') deny(409)
        const claimed = await q(
          'update hulog.invites set used_at=clock_timestamp() where id=$1 and space=$2 and used_at is null and revoked_at is null and expires_at>clock_timestamp() returning id',
          [request.invite!, request.space!],
        )
        if (!claimed.length) deny(409)
        const slots = await q(
          'select color_slot from hulog.memberships where space=$1 and left_seq is null order by color_slot',
          [request.space!],
        )
        if (slots.length >= 20) deny(409)
        const used = new Set(slots.map((r) => Number(r.color_slot)))
        const color = Array.from({ length: 20 }, (_, i) => i).find((i) => !used.has(i))
        if (color === undefined) deny(409)
        const id = req.params.id
        await q(
          'insert into hulog.memberships(id,space,user_id,role,color_slot,joined_seq) values($1,$2,$3,$4,$5,$6)',
          [
            id,
            request.space!,
            request.user_id!,
            req.body.role ?? 'member',
            String(color),
            state.head!,
          ],
        )
        if (
          state.head !== '0' ||
          (await q('select 1 from hulog.grants where space=$1 limit 1', [request.space!])).length
        ) {
          const [recipient] = (await directory(q, request.space!)).filter((d) => d.member === id)
          if (!recipient || recipient.rootPublic !== req.body.verifiedKey || !req.body.grants)
            deny(409)
          await distribute(q, request.space!, id, auth, Number(state.epoch), req.body.grants)
        }
        await q(
          "update hulog.join_requests set status='accepted',decided_at=now(),decided_by=(select id from hulog.memberships where space=$1 and user_id=$2 and left_seq is null) where id=$3",
          [request.space!, auth.user, req.params.id],
        )
        await q(
          "update hulog.join_requests set status='expired' where invite=$1 and status='pending'",
          [request.invite!],
        )
        reply.code(201)
        return { status: 'accepted', member: id, colorSlot: color }
      })
    },
  )
}
