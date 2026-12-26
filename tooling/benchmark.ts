import { createHash } from 'node:crypto'
import { project } from '../packages/core/src/ledger'
import { stats } from './release'

// CPU-only regression fixture. Never substitute this for on-device UI timings.
const rows = Array.from({ length: 10000 }, (_, i) => {
  const actor = String(i % 20)
  return {
    id: String(i),
    actor,
    seq: i + 1,
    role: 'member',
    data: {
      kind: 'deposit',
      jar: 'fixture',
      credit: actor,
      amount: String(i + 1),
      at: String(1767225600000 + i),
    },
  }
})
const samples: number[] = []
let digest = ''
for (let i = 0; i < 30; i++) {
  const start = performance.now()
  const ledger = project(rows)
  samples.push(performance.now() - start)
  if (!ledger.ok || ledger.total !== 50005000 || ledger.value.length !== 10000)
    throw Error('Ledger mismatch')
  const state = ledger.value.map((e) => [e.id, e.contributorId, e.amountMinor, e.effectiveAt])
  const next = createHash('sha256').update(JSON.stringify(state)).digest('hex')
  if (digest && next !== digest) throw Error('State changed between runs')
  digest = next
}
console.log(
  JSON.stringify({ scope: 'node-replay', samples: samples.length, ms: stats(samples), digest }),
)
