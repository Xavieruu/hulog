import type { FastifyInstance } from 'fastify'
import { authorize, type Config } from './policy'
import { object } from './auth'
const visible = `(i.space is null or exists(select 1 from hulog.memberships m join hulog.spaces s on s.id=m.space
 where m.user_id=i.recipient and m.space=i.space and m.left_seq is null and s.trashed_at is null
 and (i.kind<>'approval' or m.role in ('admin','owner'))))`
type Sender = (
  provider: string,
  token: string,
  payload: { hint: string },
) => Promise<'ok' | 'invalid' | 'retry'>
export async function deliver(cfg: Config, send: Sender) {
  const tasks = await cfg.transaction(async (q) => {
    await q("delete from hulog.inbox where created_at<now()-interval '30 days'")
    await q("delete from hulog.feedback where created_at<now()-interval '30 days'")
    await q('delete from hulog.delivery where attempts>=5')
    const rows = await q(`select j.hint,j.device,t.provider,t.token from hulog.delivery j
 join hulog.inbox i on i.id=j.hint join hulog.push_tokens t on t.device=j.device
 join hulog.devices d on d.id=j.device and d.user_id=i.recipient
 where j.due<=now() and i.read_at is null and d.revoked_at is null and ${visible}
 order by j.due limit 50 for update of j skip locked`)
    for (const row of rows)
      await q(
        "update hulog.delivery set attempts=attempts+1,due=now()+interval '5 minutes' where hint=$1 and device=$2",
        [row.hint!, row.device!],
      )
    return rows
  })
  for (const r of tasks) {
    const result = await send(r.provider!, r.token!, { hint: r.hint! }).catch(() => 'retry')
    if (result === 'invalid')
      await cfg.transaction((q) =>
        q('delete from hulog.push_tokens where device=$1 and token=$2', [r.device!, r.token!]),
      )
    if (result === 'ok')
      await cfg.transaction((q) =>
        q('delete from hulog.delivery where hint=$1 and device=$2', [r.hint!, r.device!]),
      )
  }
}
export function registerNotifications(app: FastifyInstance, cfg: Config) {
  app.get('/v1/inbox', async (req) => {
    const { user } = await authorize(req, cfg)
    return cfg.transaction(async (q) => ({
      items: await q(
        `select i.id,i.space,i.kind,i.created_at,i.read_at from hulog.inbox i where i.recipient=$1 and ${visible} order by i.created_at desc limit 100`,
        [user],
      ),
    }))
  })
  app.post(
    '/v1/inbox/read',
    { schema: { body: object({ all: { const: true } }) } },
    async (req) => {
      const { user } = await authorize(req, cfg)
      await cfg.transaction((q) =>
        q('update hulog.inbox set read_at=now() where recipient=$1 and read_at is null', [user]),
      )
      return { ok: true }
    },
  )
  app.post<{ Body: { provider: string; token: string } }>(
    '/v1/push',
    {
      schema: {
        body: object({
          provider: { enum: ['fcm', 'web'] },
          token: { type: 'string', minLength: 24, maxLength: 4096 },
        }),
      },
    },
    async (req) => {
      const { device } = await authorize(req, cfg)
      await cfg.transaction((q) =>
        q(
          'insert into hulog.push_tokens values($1,$2,$3) on conflict(device) do update set provider=excluded.provider,token=excluded.token',
          [device, req.body.provider, req.body.token],
        ),
      )
      return { ok: true }
    },
  )
  app.delete('/v1/push', async (req) => {
    const { device } = await authorize(req, cfg)
    await cfg.transaction((q) => q('delete from hulog.push_tokens where device=$1', [device]))
    return { ok: true }
  })
  app.post<{ Body: { category: string; message: string; contact: string; diagnostics: string } }>(
    '/v1/feedback',
    {
      config: { rateLimit: { max: 3, timeWindow: 3600000 } },
      schema: {
        security: [],
        body: object({
          category: { enum: ['feature', 'bug', 'general'] },
          message: { type: 'string', minLength: 1, maxLength: 1200 },
          contact: { type: 'string', maxLength: 160 },
          diagnostics: { enum: ['', 'android', 'web'] },
        }),
      },
    },
    async (req) => {
      const { category, message, contact, diagnostics } = req.body
      await cfg.transaction((q) =>
        q('insert into hulog.feedback(category,body,contact,diagnostics) values($1,$2,$3,$4)', [
          category,
          message,
          contact,
          diagnostics,
        ]),
      )
      return { ok: true }
    },
  )
}
