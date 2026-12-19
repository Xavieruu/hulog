import { createHash, randomBytes } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { authorize, deny, uuid, type Config, type Query } from './policy'
import { object } from './auth'

const path = '/v1/spaces/:space'
const params = object({ space: { type: 'string', pattern: uuid } })
const member = object({
  member: { type: 'string', pattern: uuid },
  role: { enum: ['admin', 'member', 'viewer'] },
})
const code = () => randomBytes(18).toString('base64url')
const hash = (value: string) => createHash('sha256').update(value).digest('hex')

async function membership(q: Query, space: string, user: string, write = false) {
  const [row] = await q(
    `select m.id,m.role from hulog.memberships m where m.space=$1 and m.user_id=$2 and m.left_seq is null${write ? ' for update' : ''}`,
    [space, user],
  )
  return row
}
function canManage(row: { id?: string; role?: string } | undefined) {
  if (!row || !['owner', 'admin'].includes(row.role ?? '')) deny()
  return row
}

export function registerMembers(app: FastifyInstance, cfg: Config) {
  app.get<{ Params: { space: string } }>(path + '/members', { schema: { params } }, async (req) => {
    const auth = await authorize(req, cfg)
    return cfg.transaction(async (q) => {
      const current = await membership(q, req.params.space, auth.user)
      if (!current) deny()
      return {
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
        const owner = canManage(await membership(q, req.params.space, auth.user, true))
        const [space] = await q(
          'select id from hulog.spaces where id=$1 and trashed_at is null for update',
          [req.params.space],
        )
        if (!space) deny(404)
        const invitation = code()
        const [row] = await q(
          `insert into hulog.invites(id,space,code_hash,created_by,expires_at) values($1,$2,decode($3,'hex'),$4,now()+make_interval(hours => $5::int)) returning id,expires_at`,
          [
            crypto.randomUUID(),
            req.params.space,
            hash(invitation),
            owner.id!,
            String(req.body.expiresInHours ?? 24),
          ],
        )
        reply.code(201)
        return { id: row?.id!, code: invitation, expiresAt: row?.expires_at! }
      })
    },
  )

  app.delete<{ Params: { id: string } }>(
    '/v1/invites/:id',
    { schema: { params: object({ id: { type: 'string', pattern: uuid } }) } },
    async (req, reply) => {
      const auth = await authorize(req, cfg)
      await cfg.transaction(async (q) => {
        const [row] = await q('select i.space from hulog.invites i where i.id=$1 for update', [
          req.params.id,
        ])
        if (!row) deny(404)
        canManage(await membership(q, row.space!, auth.user))
        await q('update hulog.invites set revoked_at=coalesce(revoked_at,now()) where id=$1', [
          req.params.id,
        ])
      })
      reply.code(204)
    },
  )

  app.post<{ Body: { code: string; confirm: boolean } }>(
    '/v1/join-requests',
    {
      schema: {
        body: object({
          code: { type: 'string', pattern: '^[A-Za-z0-9_-]{24}$' },
          confirm: { type: 'boolean' },
        }),
      },
    },
    async (req, reply) => {
      const auth = await authorize(req, cfg)
      if (!req.body.confirm) deny(400)
      return cfg.transaction(async (q) => {
        const [invite] = await q(
          `select id,space from hulog.invites where code_hash=decode($1,'hex') and revoked_at is null and used_at is null and expires_at>now() for update`,
          [hash(req.body.code)],
        )
        if (!invite) deny(404)
        const existing = await membership(q, invite.space!, auth.user)
        if (existing) deny(409)
        const [request] = await q(
          `insert into hulog.join_requests(id,space,invite,user_id) values($1,$2,$3,$4) on conflict(invite,user_id) do update set status='pending',requested_at=now() returning id,space,status`,
          [crypto.randomUUID(), invite.space!, invite.id!, auth.user],
        )
        reply.code(201)
        return request
      })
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
          items: await q(
            `select id,user_id as "userId",status,requested_at as "requestedAt" from hulog.join_requests where space=$1 order by requested_at,id`,
            [req.params.space],
          ),
        }
      })
    },
  )

  app.post<{ Params: { id: string }; Body: { accept: boolean; role?: string } }>(
    '/v1/join-requests/:id/decision',
    {
      schema: {
        params: object({ id: { type: 'string', pattern: uuid } }),
        body: object({
          accept: { type: 'boolean' },
          role: { enum: ['admin', 'member', 'viewer'] },
        }),
      },
    },
    async (req, reply) => {
      const auth = await authorize(req, cfg)
      return cfg.transaction(async (q) => {
        const [request] = await q('select * from hulog.join_requests where id=$1 for update', [
          req.params.id,
        ])
        if (!request || request.status !== 'pending') deny(409)
        canManage(await membership(q, request.space!, auth.user, true))
        if (!req.body.accept) {
          await q("update hulog.join_requests set status='denied',decided_at=now() where id=$1", [
            req.params.id,
          ])
          return { status: 'denied' }
        }
        const slots = await q(
          'select color_slot from hulog.memberships where space=$1 and left_seq is null order by color_slot',
          [request.space!],
        )
        if (slots.length >= 20) deny(409)
        const used = new Set(slots.map((r) => Number(r.color_slot)))
        const color = Array.from({ length: 20 }, (_, i) => i).find((i) => !used.has(i))
        if (color === undefined) deny(409)
        const id = crypto.randomUUID()
        await q(
          'insert into hulog.memberships(id,space,user_id,role,color_slot) values($1,$2,$3,$4,$5)',
          [id, request.space!, request.user_id!, req.body.role ?? 'member', String(color)],
        )
        await q(
          "update hulog.join_requests set status='accepted',decided_at=now(),decided_by=(select id from hulog.memberships where space=$1 and user_id=$2 and left_seq is null) where id=$3",
          [request.space!, auth.user, req.params.id],
        )
        await q('update hulog.invites set used_at=now() where id=$1', [request.invite!])
        reply.code(201)
        return { status: 'accepted', member: id, colorSlot: color }
      })
    },
  )
}
