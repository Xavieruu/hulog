import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
export const limits = {
  confirm: 300,
  dashboard: 1000,
  propagation: 3000,
  search: 500,
  coldStart: 3000,
}
export const checks = [
  'isolatedProjects',
  'syntheticAccounts',
  'privateStorage',
  'releaseBuilds',
  'signedInstall',
  'upgrade',
  'keystore',
  'encryptedDatabase',
  'wrongKeyDenied',
  'noPlaintext',
  'browserKeyProtection',
  'offlineRestart',
  'installableWeb',
  'keyboard',
  'screenReader',
  'contrast',
  'reducedMotion',
  'text200',
  'chartParity',
  'responsive',
  'safari',
  'deviceRevocation',
  'accessIsolation',
  'conflicts',
  'accountDeletion',
  'backupRestore',
  'scheduledBackups',
  'recovery',
  'pushPrivacy',
  'feedbackPrivacy',
  'secretsScan',
  'dependencyReview',
  'rollbackDrill',
  'smtp',
  'quotaAlerts',
  'compatibleApi',
  'phase7Ready',
] as const
export function stats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  const percentile = (p: number) => sorted[Math.ceil(sorted.length * p) - 1]!
  return { p50: percentile(0.5), p95: percentile(0.95), worst: percentile(1) }
}
type RecordData = Record<string, unknown>
const object = (value: unknown): RecordData =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as RecordData) : {}
const ms = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
const label = (v: unknown) => typeof v === 'string' && v.trim().length > 0
const hash = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)
export function evaluate(evidence: unknown, commit: string) {
  const e = object(evidence),
    a = object(e.android),
    w = object(e.web),
    s = object(e.samples),
    j = object(e.journey),
    r = object(e.rollback)
  const failures: string[] = [],
    report: Record<string, ReturnType<typeof stats>> = {}
  function requireCheck(ok: boolean, name: string) {
    if (!ok) failures.push(name)
  }
  requireCheck(e.environment === 'staging', 'staging')
  requireCheck(/^[0-9a-f]{40}$/.test(commit) && e.commit === commit, 'commit')
  requireCheck(hash(e.apkSha256) && hash(e.signerSha256), 'signed APK identity')
  requireCheck(a.physical === true && a.api === 29 && a.ramGB === 4, 'Android 10 baseline')
  requireCheck(w.cores === 4 && w.ramGB === 8 && label(w.browser), 'browser baseline')
  requireCheck(hash(a.digest) && w.digest === a.digest, 'matching end state')
  requireCheck(s.members === 20 && s.eventsPerJar === 10000, 'fixture size')
  requireCheck(s.rttMs === 80 && s.mbps === 10 && ms(s.coldWakeMs), 'network profile')
  requireCheck(s.duplicates === 0 && s.lost === 0 && s.centavoErrors === 0, 'money integrity')
  requireCheck(
    j.forward === 1 &&
      j.reverse === 1 &&
      j.amountMinor === '50000' &&
      j.revoked === 403 &&
      j.staleSession === 401,
    'two clients',
  )
  requireCheck(ms(r.recoveryMs) && ms(r.unconfirmedWindowMs), 'rollback measurements')
  for (const key of checks) requireCheck(object(e.checks)[key] === true, key)
  for (const [name, client] of [
    ['android', a],
    ['web', w],
  ] as const) {
    requireCheck(label(client.model) && label(client.os), name + ' hardware')
    for (const [metric, max] of Object.entries(limits)) {
      const key = name + '.' + metric,
        values = object(client.timings)[metric]
      if (
        !Array.isArray(values) ||
        values.length !== 30 ||
        !Array.from(values).every((v) => ms(v) && v > 0)
      ) {
        failures.push(key + ' samples')
        continue
      }
      const summary = stats(values)
      report[key] = summary
      requireCheck(summary.p95 <= max, key + ' p95')
    }
  }
  return { status: failures.length ? 'FAIL' : 'PASS', failures, report }
}
if (import.meta.main) {
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  if (process.argv[2] === '--template') {
    const client = {
      model: '',
      os: '',
      digest: '',
      timings: Object.fromEntries(Object.keys(limits).map((key) => [key, []])),
    }
    const template = {
      environment: 'staging',
      commit,
      apkSha256: '',
      signerSha256: '',
      android: { ...client, physical: false, api: null, ramGB: null },
      web: { ...client, browser: '', cores: null, ramGB: null },
      samples: {
        members: null,
        eventsPerJar: null,
        rttMs: null,
        mbps: null,
        coldWakeMs: null,
        duplicates: null,
        lost: null,
        centavoErrors: null,
      },
      journey: { forward: null, reverse: null, amountMinor: '', revoked: null, staleSession: null },
      checks: Object.fromEntries(checks.map((key) => [key, false])),
      rollback: { recoveryMs: null, unconfirmedWindowMs: null },
    }
    console.log(JSON.stringify(template, null, 2))
    process.exit(0)
  }
  let evidence: unknown
  try {
    evidence = JSON.parse(readFileSync(process.argv[2] ?? 0, 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    console.error('Missing or malformed staging evidence')
  }
  const result = evaluate(evidence, commit)
  if (process.env.GITHUB_ACTIONS === 'true') {
    const data = object(evidence)
    if (
      !hash(process.env.HULOG_SIGNER) ||
      !hash(process.env.HULOG_APK) ||
      data.signerSha256 !== process.env.HULOG_SIGNER ||
      data.apkSha256 !== process.env.HULOG_APK
    ) {
      result.status = 'FAIL'
      result.failures.push('approved staging artifact')
    }
  }
  console.log(JSON.stringify(result, null, 2))
  if (result.status !== 'PASS') process.exitCode = 1
}
