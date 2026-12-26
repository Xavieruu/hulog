import { test, expect } from 'vitest'
import { evaluate, limits, checks, stats } from '../tooling/release'
const sha = '1'.repeat(40)
const digest = '2'.repeat(64)
function fixture() {
  const platform = () => ({
    model: 'Synthetic test',
    os: 'Synthetic OS 1',
    digest,
    timings: Object.fromEntries(
      Object.entries(limits).map(([name, max]) => [name, Array<number>(30).fill(max)]),
    ),
  })
  return {
    environment: 'staging',
    commit: sha,
    apkSha256: digest,
    signerSha256: '3'.repeat(64),
    android: { ...platform(), physical: true, api: 29, ramGB: 4 },
    web: { ...platform(), browser: 'Synthetic browser 1', cores: 4, ramGB: 8 },
    samples: {
      members: 20,
      eventsPerJar: 10000,
      rttMs: 80,
      mbps: 10,
      coldWakeMs: 155,
      duplicates: 0,
      lost: 0,
      centavoErrors: 0,
    },
    journey: { forward: 1, reverse: 1, amountMinor: '50000', revoked: 403, staleSession: 401 },
    checks: Object.fromEntries(checks.map((k) => [k, true])),
    rollback: { recoveryMs: 1000, unconfirmedWindowMs: 0 },
  }
}
test('beta_gate', () => {
  const pass = fixture()
  expect([evaluate({}, sha).status, evaluate(pass, sha).status]).toEqual(['FAIL', 'PASS'])
  for (const key of checks)
    expect(evaluate({ ...pass, checks: { ...pass.checks, [key]: false } }, sha).status).toBe('FAIL')
  for (const bad of [
    null,
    [],
    { ...pass, environment: 'local' },
    { ...pass, commit: '4'.repeat(40) },
    { ...pass, android: { ...pass.android, physical: false } },
    { ...pass, web: { ...pass.web, digest: '5'.repeat(64) } },
    { ...pass, samples: { ...pass.samples, duplicates: 1 } },
    { ...pass, journey: { ...pass.journey, reverse: 2 } },
  ])
    expect(evaluate(bad, sha).status).toBe('FAIL')
  for (const [name, max] of Object.entries(limits)) {
    const values = pass.android.timings[name]!
    values[0] = max + 1
    expect(evaluate(pass, sha).status).toBe('PASS')
    values[1] = max + 1
    expect(evaluate(pass, sha).status).toBe('FAIL')
    values.fill(max)
    values[0] = 0
    expect(evaluate(pass, sha).status).toBe('FAIL')
    values[0] = NaN
    expect(evaluate(pass, sha).status).toBe('FAIL')
    values.fill(max)
    values.pop()
    expect(evaluate(pass, sha).status).toBe('FAIL')
    values.push(max)
  }
  expect(stats(Array.from({ length: 30 }, (_, i) => 30 - i))).toEqual({
    p50: 15,
    p95: 29,
    worst: 30,
  })
})
