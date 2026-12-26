import type { FastifyPluginAsync } from 'fastify'
export const registerSchema: FastifyPluginAsync = async (app) => {
  app.get('/ready', async () => ({ ready: true }))
}
