import { beforeAll, expect, test } from 'vitest'
import sodium from 'libsodium-wrappers'
import { cross_open as f } from '../contracts/crypto.json'
import fixtures from '../contracts/replay.json'
import { sealEvent, type Keys } from '../packages/core/src/crypto'
import { Replay } from '../packages/core/src/replay'

let keys: Keys
beforeAll(async () => {
  await sodium.ready
  keys = {
    spaceKey: sodium.from_base64(f.spaceKey),
    verifyKey: sodium.from_base64(f.verifyKey),
    signingKey: sodium.crypto_sign_seed_keypair(sodium.from_base64(f.seed)).privateKey,
  }
})
const h = f.header
function policy() {
  return { ...h, keys, role: 'member', granted: true }
}
async function post(n: number, amountMinor: string) {
  const box = await sealEvent({
    header: { ...h, version: 1, event: h.event.slice(0, -2) + (10 + n), baseHead: String(n - 1) },
    payload: { type: 'deposit', amountMinor },
  }, keys)
  return { seq: String(n), box }
}
async function run(name: keyof typeof fixtures) {
  const fixture = fixtures[name]
  const [one, two, three] = await Promise.all(fixture.amounts.map((a, i) => post(i + 1, a)))
  const client = new Replay(h.space, policy)
  const first = await client.replay([one!, three!], '0')
  if (!first.ok) throw Error(first.error)
  expect(first.value.balanceMinor).toBe('10000')
  const next = await client.replay([two!], '1')
  if (!next.ok) throw Error(next.error)
  expect(next.value.digest).toBe(fixture.digest)
  const last = await client.replay([three!], '3')
  expect(last).toEqual(next)
  return [first.value.status, next.value.balanceMinor]
}
test('gap', async () => {
  expect(await run('gap')).toEqual(['WAIT_FOR_2', '50000'])
})
test('signed invalid amounts and revoked or viewer grants advance without money', async () => {
  const client = new Replay(h.space, seq => ({
    ...policy(), granted: seq !== '3', role: seq === '4' ? 'viewer' : 'member',
  }))
  const amounts = ['01', '100000000000', '1', '1', '99999999999']
  const result = await client.replay(await Promise.all(amounts.map((a, i) => post(i + 1, a))), '0')
  expect(result).toMatchObject({
    value: {
      appliedSeq: '5', balanceMinor: '99999999999', quarantine: [
        ['1', 'INVALID_AMOUNT'], ['2', 'INVALID_AMOUNT'], ['3', 'UNAUTHORIZED'], ['4', 'UNAUTHORIZED']
      ]
    }
  })
})
test('missing keys and unsupported versions pause', async () => {
  const one = await post(1, '1')
  expect(await new Replay(h.space, () => undefined).replay([one], '0'))
    .toMatchObject({ value: { appliedSeq: '0', status: 'MISSING_KEYS' } })
  expect(await new Replay(h.space, policy).replay([{ seq: '1', box: { ...one.box, version: 2 } }], '0'))
    .toMatchObject({ value: { appliedSeq: '0', status: 'UNSUPPORTED_VERSION' } })
})
test('overflow from a checkpoint preserves the previous balance', async () => {
  const client = new Replay(h.space, policy, { id: h.space, appliedSeq: '0', balanceMinor: '9007199254740990', quarantine: [] })
  const result = await client.replay([await post(1, '1'), await post(2, '1')], '0')
  expect(result).toMatchObject({ value: { balanceMinor: '9007199254740991', quarantine: [['2', 'OVERFLOW']] } })
})
