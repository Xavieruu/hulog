import type { FastifyInstance } from 'fastify'
import { decodeEvent, signingBytes } from '../../../contracts/wire'
import type { Envelope } from '../../../contracts/models'
import { authorize, b64, deny, digest, hex, signed, uuid, type Config, type Query } from './policy'
import { object } from './auth'
const id = { type: 'string', pattern: uuid }
const params = object({ space: id })
const path = '/v1/spaces/:space'
type Scope = { Params: { space: string } }
type Auth = Awaited<ReturnType<typeof authorize>>

export async function access(q: Query, space: string, auth: Auth, write = false) {
  const [s] = await q(
    `select kind,head::text,epoch,policy_version,rotation_pending::text from hulog.spaces where id=$1 and trashed_at is null and archived_at is null${write ? ' for update' : ''}`,
    [space],
  )
  if (!s) deny()
  const [m] = await q(
    `select m.id,m.role from hulog.memberships m join hulog.devices d on d.user_id=m.user_id
 where m.space=$1 and m.user_id=$2 and m.left_seq is null and d.id=$3 and d.revoked_at is null${write ? ' for share of d' : ''}`,
    [space, auth.user, auth.device],
  )
  if (!m?.role || (write && m.role === 'viewer')) deny()
  return {
    head: s.head!,
    epoch: Number(s.epoch),
    policyVersion: Number(s.policy_version),
    actor: m.id!,
    role: m.role,
    rotating: s.rotation_pending === 'true',
    kind: s.kind,
  }
}
async function recipients(q: Query, space: string) {
  const rows = await q(
    `select m.id as member,m.user_id as "user",d.id as device,encode(d.signing_public,'hex') pub,encode(d.box_public,'hex') box,encode(a.root_public,'hex') root,encode(d.certificate,'hex') cert
 from hulog.memberships m join hulog.accounts a on a.id=m.user_id
 left join hulog.devices d on d.user_id=m.user_id and d.revoked_at is null
 where m.space=$1 and m.left_seq is null order by m.id,d.id`,
    [space],
  )
  return rows.map((r) => {
    if (!r.device) deny(409)
    return {
      member: r.member!,
      user: r.user!,
      device: r.device,
      signingPublic: b64(r.pub!),
      boxPublic: b64(r.box!),
      rootPublic: b64(r.root!),
      certificate: b64(r.cert!),
    }
  })
}
async function canRotate(q: Query, space: string, state: Awaited<ReturnType<typeof access>>) {
  if (state.kind !== 'shared' || state.role !== 'owner') deny()
  if (
    !state.rotating &&
    (state.head !== '0' ||
      (await q('select 1 from hulog.grants where space=$1 limit 1', [space])).length)
  )
    deny(409)
}
export function registerEvents(app: FastifyInstance, cfg: Config) {
  app.post<Scope & { Body: { epoch: number; personal: number; sealed: string } }>(
    path + '/key-backup',
    {
      schema: {
        params,
        body: object({
          epoch: { type: 'integer', minimum: 1 },
          personal: { type: 'integer', minimum: 1 },
          sealed: { type: 'string', pattern: '^[A-Za-z0-9_-]{96}$' },
        }),
      },
    },
    async (req) => {
      const auth = await authorize(req, cfg),
        space = req.params.space
      return cfg.transaction(async (q) => {
        const state = await access(q, space, auth)
        const { epoch, personal, sealed } = req.body
        if (epoch > state.epoch || state.kind !== 'shared') deny()
        const [account] = await q('select personal_epoch from hulog.accounts where id=$1', [
          auth.user,
        ])
        if (Number(account?.personal_epoch) !== personal) deny(409)
        await q(
          'insert into hulog.shared_recovery(space,member,epoch,personal_epoch,sealed) values($1,$2,$3,$4,$5) on conflict do nothing',
          [space, state.actor, String(epoch), String(personal), sealed],
        )
        return { epoch }
      })
    },
  )
  app.get<Scope>(path + '/rotation', { schema: { params } }, async (req) => {
    const auth = await authorize(req, cfg),
      space = req.params.space
    return cfg.transaction(async (q) => {
      const state = await access(q, space, auth)
      await canRotate(q, space, state)
      return { epoch: state.epoch, items: await recipients(q, space) }
    })
  })
  app.post<
    Scope & { Body: { epoch: number; items: { device: string; box: string; signature: string }[] } }
  >(
    path + '/rotation',
    {
      schema: {
        params,
        body: object({
          epoch: { type: 'integer', minimum: 1 },
          items: {
            type: 'array',
            minItems: 1,
            maxItems: 400,
            items: object({
              device: id,
              box: { type: 'string', pattern: '^[A-Za-z0-9_-]{107}$' },
              signature: { type: 'string', pattern: '^[A-Za-z0-9_-]{86}$' },
            }),
          },
        }),
      },
    },
    async (req) => {
      const auth = await authorize(req, cfg),
        space = req.params.space
      return cfg.transaction(async (q) => {
        const state = await access(q, space, auth, true)
        const { epoch, items } = req.body
        await canRotate(q, space, state)
        if (state.epoch !== epoch) deny(409)
        const targets = await recipients(q, space)
        if (items.length !== targets.length) deny(409)
        for (const [index, target] of targets.entries()) {
          const item = items[index]!
          if (item.device !== target.device) deny(409)
          signed(
            auth.key,
            JSON.stringify([
              'hulog-rotation-v1',
              space,
              epoch,
              target.member,
              item.device,
              item.box,
            ]),
            item.signature,
          )
          await q(
            "insert into hulog.grants(space,epoch,member,key_version,sealed_key,sender_device,signature,recipient_device) values($1,$2,$3,$4,decode($5,'hex'),$6,decode($7,'hex'),$8)",
            [
              space,
              String(epoch),
              target.member,
              String(index + 1),
              hex(item.box),
              auth.device,
              hex(item.signature),
              item.device,
            ],
          )
        }
        await q('update hulog.spaces set rotation_pending=false where id=$1', [space])
        return { epoch }
      })
    },
  )
  app.get('/v1/spaces', async (req) => {
    const auth = await authorize(req, cfg)
    return cfg.transaction(async (q) => ({
      items: await q(
        `select s.id,s.kind,s.head::text,s.epoch,s.policy_version as "policyVersion",s.rotation_pending as rotating,m.id actor,m.role from hulog.spaces s join hulog.memberships m on m.space=s.id where m.user_id=$1 and m.left_seq is null and s.trashed_at is null and s.archived_at is null order by s.id`,
        [auth.user],
      ),
    }))
  })
  app.post<{ Body: { space: string; actor: string; kind: string } }>(
    '/v1/spaces',
    { schema: { body: object({ space: id, actor: id, kind: { enum: ['personal', 'shared'] } }) } },
    async (req, reply) => {
      const { user } = await authorize(req, cfg)
      const { space, actor, kind } = req.body
      const epoch = await cfg.transaction(async (q) => {
        const [account] = await q(
          'select personal_epoch from hulog.accounts where id=$1 and deleted_at is null for update',
          [user],
        )
        if (!account) deny()
        const initial = kind === 'personal' ? Number(account!.personal_epoch) : 1
        await q(
          'insert into hulog.spaces(id,owner_id,owner_member,kind,epoch) values ($1,$2,$3,$4,$5)',
          [space, user, actor, kind, String(initial)],
        )
        await q(
          "insert into hulog.memberships(id,space,user_id,role,color_slot) values($1,$2,$3,'owner',0)",
          [actor, space, user],
        )
        return initial
      })
      reply.code(201)
      return { id: space, actor, kind, head: '0', epoch, policyVersion: 1 }
    },
  )
  app.get<Scope>(path + '/grants', { schema: { params } }, async (req) => {
    const auth = await authorize(req, cfg),
      space = req.params.space
    return cfg.transaction(async (q) => {
      const { actor } = await access(q, space, auth)
      const rows = await q(
        "select epoch,key_version,encode(sealed_key,'hex') box,encode(signature,'hex') sig,sender_device,recipient_device from hulog.grants where space=$1 and member=$2 and (recipient_device is null or recipient_device=$3) order by epoch,key_version",
        [space, actor, auth.device],
      )
      return {
        backups: await q(
          'select epoch,personal_epoch as personal,sealed from hulog.shared_recovery where space=$1 and member=$2',
          [space, actor],
        ),
        items: rows.map((r) => ({
          epoch: r.epoch,
          version: r.key_version,
          box: b64(r.box!),
          signature: b64(r.sig!),
          device: r.sender_device,
          recipient: r.recipient_device,
        })),
      }
    })
  })
  app.post<
    Scope & {
      Body: { member: string; epoch: number; version: number; box: string; signature: string }
    }
  >(
    path + '/grants',
    {
      schema: {
        params,
        body: object({
          member: id,
          epoch: { type: 'integer', minimum: 1 },
          version: { type: 'integer', minimum: 1 },
          box: { type: 'string', pattern: '^[A-Za-z0-9_-]{64,1024}$' },
          signature: { type: 'string', pattern: '^[A-Za-z0-9_-]{86}$' },
        }),
      },
    },
    async (req, reply) => {
      const auth = await authorize(req, cfg),
        space = req.params.space
      const { member, epoch, version, box, signature } = req.body
      signed(
        auth.key,
        JSON.stringify(['hulog-grant-v1', space, member, epoch, version, box]),
        signature,
      )
      await cfg.transaction(async (q) => {
        const state = await access(q, space, auth, true)
        if (state.role !== 'owner' || epoch !== state.epoch || state.rotating) deny()
        const [target] = await q(
          'select id from hulog.memberships where id=$1 and space=$2 and left_seq is null',
          [member, space],
        )
        if (!target) deny()
        await q(
          "insert into hulog.grants(space,epoch,member,key_version,sealed_key,sender_device,signature) values($1,$2,$3,$4,decode($5,'hex'),$6,decode($7,'hex'))",
          [space, String(epoch), member, String(version), hex(box), auth.device, hex(signature)],
        )
      })
      reply.code(201)
      return { member, epoch }
    },
  )
  app.post<Scope & { Body: Envelope }>(
    path + '/events',
    { schema: { params, body: { type: 'object' } } },
    async (req, reply) => {
      const auth = await authorize(req, cfg),
        space = req.params.space
      const result = decodeEvent(JSON.stringify(req.body))
      if (!result.ok) deny(400)
      const e = result.value
      if (e.device !== auth.device || e.space !== space || e.baseHead.length > 19) deny()
      if (e.ciphertext.length > 87382) deny(413)
      signed(auth.key, signingBytes(e), e.signature)
      const hash = hex(
        digest(JSON.stringify([Buffer.from(signingBytes(e)).toString('base64url'), e.signature])),
      )
      return cfg.transaction(async (q) => {
        const state = await access(q, space, auth, true)
        if (e.actor !== state.actor) deny()
        const [prior] = await q(
          `select seq::text,encode(request_digest,'hex') digest from hulog.receipts where device=$1 and request_id=$2
 union all select seq::text,encode(digest,'hex') digest from hulog.events where event=$3`,
          [auth.device, auth.request, e.event],
        )
        if (prior) {
          if (prior.digest !== hash) deny(409)
          return { seq: prior.seq, event: e.event }
        }
        if (
          state.kind === 'shared' &&
          !(
            await q(
              'select 1 from hulog.grants where space=$1 and member=$2 and epoch=$3 and recipient_device=$4 union all select 1 from hulog.shared_recovery where space=$1 and member=$2 and epoch=$3',
              [space, state.actor, String(state.epoch), auth.device],
            )
          ).length
        )
          deny(403)
        if (
          state.rotating ||
          state.head !== e.baseHead ||
          state.epoch !== e.epoch ||
          state.policyVersion !== e.policyVersion
        )
          deny(409)
        const seq = String(BigInt(state.head) + 1n)
        await q(
          `insert into hulog.events(space,seq,event,device,actor,epoch,policy_version,base_head,nonce,ciphertext,signature,digest,actor_role)
 values($1,$2,$3,$4,$5,$6,$7,$8,decode($9,'hex'),decode($10,'hex'),decode($11,'hex'),decode($12,'hex'),$13)`,
          [
            space,
            seq,
            e.event,
            e.device,
            e.actor,
            String(e.epoch),
            String(e.policyVersion),
            e.baseHead,
            hex(e.nonce),
            hex(e.ciphertext),
            hex(e.signature),
            hash,
            state.role,
          ],
        )
        await q(
          "insert into hulog.receipts(device,request_id,request_digest,space,seq,response_code) values ($1,$2,decode($3,'hex'),$4,$5,201)",
          [e.device, auth.request, hash, space, seq],
        )
        await q('update hulog.spaces set head=$2 where id=$1', [space, seq])
        reply.code(201)
        return { seq, event: e.event }
      })
    },
  )
  app.get<Scope & { Querystring: { after?: string } }>(
    path + '/events',
    {
      schema: {
        params,
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: { after: { type: 'string', pattern: '^(0|[1-9][0-9]{0,17})$' } },
        },
      },
    },
    async (req) => {
      const auth = await authorize(req, cfg),
        space = req.params.space
      return cfg.transaction(async (q) => {
        const state = await access(q, space, auth)
        const items = await eventPage(q, space, req.query.after ?? '0', state.head)
        return { items, head: state.head, nextCursor: items.at(-1)?.seq ?? req.query.after ?? '0' }
      })
    },
  )
}

export async function eventPage(q: Query, space: string, after: string, head: string) {
  const rows = await q(
    `select e.seq::text,e.event,e.device,e.actor,e.epoch,e.policy_version,e.base_head::text,e.actor_role,
 encode(e.nonce,'hex') nonce,encode(e.ciphertext,'hex') cipher,encode(e.signature,'hex') sig,
 d.user_id,encode(d.signing_public,'hex') pub,encode(d.box_public,'hex') box_pub,encode(d.certificate,'hex') cert
 from hulog.events e join hulog.devices d on d.id=e.device where e.space=$1 and e.seq>$2 and e.seq<=$3 order by e.seq limit 50`,
    [space, after, head],
  )
  const items = rows.map((r) => ({
    seq: r.seq,
    role: r.actor_role,
    user: r.user_id,
    signingPublic: b64(r.pub!),
    boxPublic: b64(r.box_pub!),
    certificate: b64(r.cert!),
    box: {
      version: 1,
      space,
      event: r.event,
      device: r.device,
      actor: r.actor,
      epoch: r.epoch,
      policyVersion: r.policy_version,
      baseHead: r.base_head,
      nonce: b64(r.nonce!),
      ciphertext: b64(r.cipher!),
      signature: b64(r.sig!),
    },
  }))
  return items
}
