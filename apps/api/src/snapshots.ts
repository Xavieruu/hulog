import type { FastifyInstance } from 'fastify'
import { access, eventPage } from './events'
import { authorize, connect, deny, digest, uuid, type Query, type Config } from './policy'
import { object } from './auth'

async function read(q: Query, space: string, head: string) {
  const rows = await q('select wire from hulog.chunks where space=$1 and seq<=$2 order by seq', [
    space,
    head,
  ])
  if (rows.length !== Number(head)) throw Error('Incomplete snapshot')
  return '[' + rows.map((r) => r.wire).join(',') + ']'
}
export async function daily(cfg: Config, now = new Date()) {
  const day = now.toISOString().slice(0, 10)
  const spaces = await cfg.transaction(async (q) => {
    await q('select hulog.purge_due()')
    await q("delete from hulog.inbox where created_at<now()-interval '30 days'")
    await q("delete from hulog.feedback where created_at<now()-interval '30 days'")
    return q('select id from hulog.spaces where trashed_at is null order by id')
  })
  for (const { id } of spaces)
    await cfg.transaction(async (q) => {
      const space = id!
      const [state] = await q(
        'select head::text from hulog.spaces where id=$1 and trashed_at is null for update',
        [space],
      )
      if (!state) return
      const head = state.head!
      const [last] = await q(
        'select coalesce(max(seq),0)::text n from hulog.chunks where space=$1',
        [space],
      )
      let n = Number(last!.n)
      while (n < Number(head)) {
        const page = await eventPage(q, space, String(n), head)
        if (!page.length) throw Error('Missing page')
        for (const row of page) {
          if (Number(row.seq) !== ++n) throw Error('Gap')
          await q('insert into hulog.chunks values($1,$2,$3)', [
            space,
            String(n),
            JSON.stringify(row),
          ])
        }
      }
      const archive = await read(q, space, head)
      const checkpoint = JSON.parse(archive).at(-1)?.box?.signature ?? null
      if (Number(head) > 0 && !checkpoint) throw Error('Invalid manifest')
      await q('insert into hulog.snapshots values($1,$2,$3,$4,$5) on conflict do nothing', [
        space,
        day,
        head,
        digest(archive),
        checkpoint,
      ])
      const seen = new Map<string, string>()
      for (const m of await q('select head::text,digest from hulog.snapshots where space=$1', [
        space,
      ])) {
        const h = m.head!
        if (!seen.has(h)) seen.set(h, digest(await read(q, space, h)))
        if (seen.get(h) !== m.digest) throw Error('Invalid manifest')
      }
      await q('delete from hulog.snapshots where space=$1 and day<=$2::date-30', [space, day])
      await q(
        'delete from hulog.chunks where space=$1 and seq>(select coalesce(max(head),0) from hulog.snapshots where space=$1)',
        [space],
      )
    })
}
export function registerSnapshots(app: FastifyInstance, cfg: Config) {
  const path = '/v1/spaces/:space/snapshots',
    spaceId = { type: 'string', pattern: uuid }
  app.get<{ Params: { space: string } }>(
    path,
    { schema: { params: object({ space: spaceId }) } },
    async (req) => {
      const auth = await authorize(req, cfg),
        space = req.params.space
      return cfg.transaction(async (q) => {
        await access(q, space, auth)
        return {
          items: await q(
            "select day::text,head::text,digest,checkpoint from hulog.snapshots where space=$1 and day>(now() at time zone 'UTC')::date-30 order by day desc",
            [space],
          ),
        }
      })
    },
  )
  app.get<{ Params: { space: string; day: string } }>(
    path + '/:day',
    {
      schema: {
        params: object({
          space: spaceId,
          day: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
        }),
      },
    },
    async (req) => {
      const auth = await authorize(req, cfg),
        { space, day } = req.params
      return cfg.transaction(async (q) => {
        const state = await access(q, space, auth)
        const [m] = await q(
          "select head::text,digest from hulog.snapshots where space=$1 and day=$2 and day>(now() at time zone 'UTC')::date-30",
          [space, day],
        )
        if (!m) deny(404)
        const archive = await read(q, space, m.head!)
        if (digest(archive) !== m.digest) deny(503)
        return {
          account: auth.user,
          space,
          archive,
          digest: m.digest,
          head: m.head,
          currentHead: state.head,
          hidden: (await q('select marker from hulog.tombstones where space=$1', [space])).map(
            (r) => r.marker,
          ),
        }
      })
    },
  )
}
if (import.meta.main) {
  const { DATABASE_URL, SUPABASE_URL } = process.env
  if (!DATABASE_URL || !SUPABASE_URL) throw Error('Missing configuration')
  const { config, close } = connect(DATABASE_URL, SUPABASE_URL + '/auth/v1', '')
  try {
    await daily(config)
  } catch {
    console.error('Hulog backup failed')
    process.exitCode = 1
  } finally {
    await close()
  }
}
