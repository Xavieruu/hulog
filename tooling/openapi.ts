import { writeFileSync } from 'node:fs'
import { buildServer } from '../apps/api/src/server'
import { generateKeyPairSync } from 'node:crypto'
const app = await buildServer({
  issuer: 'http://localhost/auth/v1',
  key: generateKeyPairSync('ed25519').publicKey,
  transaction: async () => {
    throw Error('Offline')
  },
})
await app.ready()
writeFileSync('contracts/openapi.yaml', app.swagger({ yaml: true }))
await app.close()
