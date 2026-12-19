import Fastify from 'fastify'
import { registerSchema } from './schema'
export async function buildServer() {
  const app = Fastify({
    logger: false,
    bodyLimit: 128 * 1024,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
  })
  await app.register(registerSchema)
  return app
}
