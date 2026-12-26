import type { FastifyInstance } from 'fastify'
import { authorize, deny, uuid, type Config } from './policy'
import { object } from './auth'
const id = { type: 'string', pattern: uuid }
const actions = [
  'nominate',
  'transfer',
  'cancel',
  'accept',
  'archive',
  'trash',
  'restore',
  'purge',
  'hide',
  'unhide',
]
export function registerLifecycle(app: FastifyInstance, cfg: Config) {
  app.get('/v1/lifecycle', async (req) => {
    const { user } = await authorize(req, cfg)
    return cfg.transaction(async (q) => ({
      items: await q(
        `select s.id,s.archived_at,s.trashed_at,s.purge_at,m.role,m.id actor,t.nominee,t.eligible_at
   from hulog.spaces s join hulog.memberships m on m.space=s.id left join hulog.successions t on t.space=s.id
   where m.user_id=$1 and m.left_seq is null and s.kind='shared' and (s.owner_id=$1 or t.nominee=m.id) order by s.id`,
        [user],
      ),
    }))
  })
  app.post<{ Params: { space: string }; Body: { action: string; member: string } }>(
    '/v1/spaces/:space/lifecycle',
    {
      schema: {
        params: object({ space: id }),
        body: object({ action: { enum: actions }, member: id }),
      },
    },
    async (req) => {
      const { user, fresh } = await authorize(req, cfg),
        { space } = req.params,
        { action, member } = req.body
      return cfg.transaction(async (q) => {
        const [s] = await q(
          `select s.owner_id,s.owner_member,s.archived_at,s.trashed_at,(s.purge_at<=now())::text expired,m.id actor,m.role
   from hulog.spaces s join hulog.memberships m on m.space=s.id
   where s.id=$1 and s.kind='shared' and m.user_id=$2 and m.left_seq is null for update of s`,
          [space, user],
        )
        if (!s || (action !== 'accept' && s.owner_id !== user)) deny()
        if (s.expired === 'true' || (s.trashed_at && !['restore', 'purge'].includes(action)))
          deny(409)
        if (action === 'accept') {
          const [offer] = await q(
            'select nominee from hulog.successions where space=$1 and nominee=$2 and eligible_at<=now()',
            [space, s.actor!],
          )
          if (!offer || s.role !== 'admin' || member !== s.actor) deny(409)
          await q("update hulog.memberships set role='admin' where id=$1", [s.owner_member!])
          await q("update hulog.memberships set role='owner' where id=$1", [member])
          await q(
            'update hulog.spaces set owner_id=$2,owner_member=$3,policy_version=policy_version+1 where id=$1',
            [space, user, member],
          )
          await q('delete from hulog.successions where space=$1', [space])
          return { state: 'TRANSFERRED' }
        }
        if (action === 'cancel') {
          await q('delete from hulog.successions where space=$1', [space])
          return { state: 'CANCELLED' }
        }
        if (action === 'nominate' || action === 'transfer') {
          if (!fresh || s.archived_at) deny()
          if (
            !(
              await q(
                "select 1 from hulog.memberships where space=$1 and id=$2 and left_seq is null and role='admin'",
                [space, member],
              )
            ).length
          )
            deny(409)
          await q('insert into hulog.successions values($1,$2,now()+$3::interval)', [
            space,
            member,
            action === 'transfer' ? '0 days' : '7 days',
          ])
          return { state: 'PENDING' }
        }
        if (action === 'hide' || action === 'unhide') {
          if (action === 'hide')
            await q(
              'insert into hulog.tombstones(space,marker) values($1,$2) on conflict do nothing',
              [space, member],
            )
          else if (
            !(
              await q(
                "delete from hulog.tombstones where space=$1 and marker=$2 and deleted_at>now()-interval '30 days' returning marker",
                [space, member],
              )
            ).length
          )
            deny(409)
          await q('update hulog.spaces set policy_version=policy_version+1 where id=$1', [space])
          return { state: action === 'hide' ? 'HIDDEN' : 'RESTORED' }
        }
        if (
          (
            await q(
              'select 1 from hulog.memberships where space=$1 and left_seq is null and id<>$2',
              [space, s.actor!],
            )
          ).length
        )
          deny(409)
        if (action === 'archive')
          await q(
            'update hulog.spaces set archived_at=now(),policy_version=policy_version+1 where id=$1',
            [space],
          )
        if (action === 'trash') {
          if (!s.archived_at || !fresh) deny(409)
          await q(
            "update hulog.spaces set trashed_at=now(),purge_at=now()+interval '30 days' where id=$1",
            [space],
          )
        }
        if (action === 'restore')
          await q(
            'update hulog.spaces set archived_at=null,trashed_at=null,purge_at=null,policy_version=policy_version+1 where id=$1',
            [space],
          )
        if (action === 'purge') {
          if (!fresh || !s.trashed_at || member !== s.owner_member) deny()
          await q('update hulog.spaces set purge_at=now() where id=$1', [space])
          await q('select hulog.purge_due()')
        }
        return { state: action.toUpperCase() }
      })
    },
  )
  app.post(
    '/v1/account/delete',
    { schema: { body: object({ confirm: { const: 'DELETE' } }) } },
    async (req, reply) => {
      const { fresh, user } = await authorize(req, cfg)
      if (!fresh) deny()
      const [result] = await cfg.transaction((q) =>
        q('select hulog.erase_account($1)::text ok', [user]),
      )
      if (result?.ok !== 'true') return reply.code(409).send({ state: 'BLOCKED' })
      return { state: 'DELETED' }
    },
  )
}
