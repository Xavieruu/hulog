import { registerNotifications } from './notifications'
import { registerSnapshots } from './snapshots'
import { registerLifecycle } from './lifecycle'
import { registerEvents } from './events'
import Fastify from 'fastify'
import { decodeEvent } from '../../../contracts/wire'
import cors from '@fastify/cors'
import limit from '@fastify/rate-limit'
import swagger from '@fastify/swagger'
import { registerSchema } from './schema'
import { registerAuth } from './auth'
import { registerMembers } from './members'
import { connect, type Config } from './policy'
export async function buildServer(cfg?: Config) {
  const app = Fastify({
    logger: false,
    bodyLimit: 128 * 1024,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
  })
  const parse = app.getDefaultJsonParser('error', 'error')
  app.removeContentTypeParser('application/json')
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    if (req.method === 'POST' && req.url.split('?')[0]?.endsWith('/events')) {
      const parsed = decodeEvent(String(body))
      if (!parsed.ok) return done(Object.assign(Error('Invalid event'), { statusCode: 400 }))
      return done(null, parsed.value)
    }
    parse(req, String(body), done)
  })
  app.setErrorHandler((err: Error & { code?: string; statusCode?: number }, _, reply) => {
    const status = err.code === '23505' ? 409 : (err.statusCode ?? 500)
    reply.code(status).send({ error: status === 500 ? 'Unavailable' : 'Request refused' })
  })
  await app.register(swagger, {
    openapi: {
      info: { title: 'Hulog', version: '1' },
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
      security: [{ bearer: [] }],
    },
  })
  await app.register(registerSchema)
  if (cfg) {
    await app.register(cors, {
      origin: cfg.origin ?? false,
      methods: ['POST', 'GET', 'DELETE', 'PATCH'],
    })
    await app.register(limit, { max: 180, timeWindow: 60000 })
    registerAuth(app, cfg)
    registerMembers(app, cfg)
    registerLifecycle(app, cfg)
    registerSnapshots(app, cfg)
    registerNotifications(app, cfg)
    registerEvents(app, cfg)
  }
  return app
}
if (import.meta.main) {
  const { DATABASE_URL, SUPABASE_URL, WEB_ORIGIN } = process.env
  if (!DATABASE_URL || !SUPABASE_URL || !WEB_ORIGIN) throw Error('Missing API configuration')
  const { config, close } = connect(DATABASE_URL, SUPABASE_URL + '/auth/v1', WEB_ORIGIN)
  const app = await buildServer(config)
  app.addHook('onClose', close)
  await app.listen({ host: '127.0.0.1', port: 55330 })
}
