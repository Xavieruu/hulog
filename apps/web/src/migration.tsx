import { useEffect, useState, useRef } from 'react'
import { openDB } from 'idb'
import { rotate } from './rotation'
import sodium from 'libsodium-wrappers'
import type { Envelope } from '../../../contracts/models'
import { openEvent, sealEvent } from '../../../packages/core/src/crypto'
import { formatMinor, sumMinor } from '../../../packages/core/src/money'
import { flush, type Snapshot } from '../../../packages/core/src/sync'
import { ApiError, decode, epochKey } from './deviceKeys'
import type { Unlocked } from './recovery'

type RecordData = {
  id: string
  name?: string
  opening?: number
  opened?: string
  jarId?: string
  type?: string
  amountMinor?: string
  effectiveAt?: string
  note?: string
}
export type Source = { source: RecordData[]; archive: () => Promise<void> }
type Space = {
  id: string
  kind: string
  actor: string
  epoch: number
  policyVersion: number
  rotating: boolean
  role: string
}
type Row = {
  seq: string
  box: Envelope
  user: string
  signingPublic: string
  boxPublic: string
  certificate: string
}

export function preview(source: RecordData[], remote: RecordData[]) {
  const index = new Map(remote.map((item) => [item.id, item]))
  if (index.size !== remote.length || new Set(source.map((item) => item.id)).size !== source.length)
    throw Error('Duplicate record')
  const pending = source.filter((item) => {
    const old = index.get(item.id)
    if (old && JSON.stringify(old) !== JSON.stringify(item)) throw Error('Conflicting record')
    return !old
  })
  return {
    pending,
    count: source.filter((r) => r.jarId).length,
    total: sumMinor(
      source.map((r) => r.opening ?? (r.type === 'withdrawal' ? -1 : 1) * Number(r.amountMinor)),
    ),
    verified: source.length > 0 && !pending.length,
  }
}

export async function sync(
  { client, device, secrets }: Unlocked,
  source: RecordData[],
  confirm: boolean,
  alive: () => boolean,
) {
  const path = '/v1/spaces'
  const spaces = await client.call<{ items: Space[] }>(path, 'GET', undefined, device)
  for (const item of spaces.items) {
    if (item.rotating && item.role === 'owner' && alive()) {
      // A missing shared recipient must not block unrelated personal deposits.
      try {
        await rotate(client, device, item.id, alive)
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 409)) throw e
      }
    }
  }
  let space = spaces.items.find((s) => s.kind === 'personal')
  if (!space) {
    if (!confirm) return []
    space = await client.call<Space>(
      path,
      'POST',
      { space: crypto.randomUUID(), actor: crypto.randomUUID(), kind: 'personal' },
      device,
    )
  }
  const { id, actor, epoch, policyVersion } = space
  const endpoint = path + '/' + id + '/events'
  const scope = [client.user, id, device.id].join('/')
  const db = await openDB('hulog-sync', 1, { upgrade: (db) => db.createObjectStore('log') })
  const root = sodium.crypto_sign_seed_keypair(secrets.slice(0, 32))
  sodium.memzero(root.privateKey)
  const key = sodium.crypto_sign_seed_keypair(decode(device.seed))
  const spaceKey = epochKey(secrets, epoch)
  try {
    let disk: Snapshot<Envelope, Row> = (await db.get('log', scope)) ?? { rows: [], pending: null }
    const records = new Map<string, RecordData>()
    // Reuse checks only for identical in-memory rows during this one merge.
    const verified = new WeakSet<Row>()
    async function verify(row: Row) {
      if (verified.has(row)) return alive()
      const { box, user, signingPublic, boxPublic, certificate } = row
      if (
        !alive() ||
        box.space !== id ||
        box.actor !== actor ||
        user !== client.user ||
        box.epoch > epoch ||
        box.policyVersion !== policyVersion
      )
        return false
      const signed = JSON.stringify(['hulog-device-v1', user, box.device, signingPublic, boxPublic])
      const verifyKey = decode(signingPublic)
      if (!sodium.crypto_sign_verify_detached(decode(certificate), signed, root.publicKey))
        return false
      const historical = epochKey(secrets, box.epoch)
      const result = await openEvent(box, { verifyKey, spaceKey: historical }).finally(() =>
        sodium.memzero(historical),
      )
      if (!result.ok || result.value.payload.kind !== 'guest-v1') return false
      const r: RecordData = JSON.parse(String(result.value.payload.data))
      if (r.id !== box.event) return false
      if (r.type === 'deposit' || r.type === 'withdrawal') {
        if (
          !r.jarId ||
          !records.get(r.jarId)?.name ||
          !/^\d+$/.test(r.effectiveAt ?? '') ||
          !/^\d+$/.test(r.amountMinor ?? '')
        )
          return false
      } else if (!r.name || typeof r.opening !== 'number' || !r.opened) return false
      verified.add(row)
      records.set(r.id, r)
      return true
    }
    async function deliver(next?: Envelope) {
      disk = await flush<Envelope, Row>(
        {
          verify,
          save: async (state) => {
            const tx = db.transaction('log', 'readwrite', { durability: 'strict' })
            await tx.store.put(state, scope)
            await tx.done
          },
          pull: (after) => client.call(endpoint + '?after=' + after, 'GET', undefined, device),
          send: async (box) => {
            if (!alive()) throw Error('Locked')
            try {
              return await client.call<{ event: string; seq: string }>(
                endpoint,
                'POST',
                box,
                device,
                box.event,
              )
            } catch (e) {
              if (e instanceof ApiError && e.status === 409) {
                // A receipt is checked before the epoch. A refused old draft can be
                // re-imported from the untouched guest copy after explicit review.
                if (box.epoch < epoch)
                  await db.put('log', { rows: disk.rows, pending: null }, scope)
                return null
              }
              throw e
            }
          },
        },
        disk,
        next,
      )
    }
    await deliver()
    if (confirm) {
      for (const item of preview(source, [...records.values()]).pending) {
        if (!alive()) throw Error('Locked')
        if (!preview([item], [...records.values()]).pending.length) continue
        await deliver(
          await sealEvent(
            {
              header: {
                version: 1,
                space: id,
                device: device.id,
                actor,
                epoch,
                policyVersion,
                event: item.id,
                baseHead: String(disk.rows.length),
              },
              payload: { kind: 'guest-v1', data: JSON.stringify(item) },
            },
            { spaceKey, signingKey: key.privateKey, verifyKey: key.publicKey },
          ),
        )
      }
    }
    const result = [...records.values()]
    preview(result, result)
    return result
  } finally {
    sodium.memzero(spaceKey)
    sodium.memzero(key.privateKey)
    db.close()
  }
}

export function Migration({ active, source, archive }: Source & { active: Unlocked }) {
  const [remote, setRemote] = useState<RecordData[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const running = useRef(false),
    mounted = useRef(false)
  async function refresh(confirm = false) {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError('')
    try {
      const rows = await navigator.locks.request('hulog-sync', () =>
        sync(active, source, confirm, () => mounted.current),
      )
      preview(source, rows)
      if (mounted.current) setRemote(rows)
    } catch {
      setError('Sync paused. Check your connection and retry. Your guest copy is safe.')
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  useEffect(() => {
    mounted.current = true
    const pull = () => void refresh()
    pull()
    const poll = setInterval(() => {
      if (!document.hidden && navigator.onLine) pull()
    }, 30000)
    window.addEventListener('online', pull)
    window.addEventListener('focus', pull)
    return () => {
      clearInterval(poll)
      mounted.current = false
      window.removeEventListener('online', pull)
      window.removeEventListener('focus', pull)
    }
  }, [active, source])
  const plan = preview(source, remote)
  return (
    <section>
      <h2>Account jars</h2>
      {remote
        .filter((r) => r.name)
        .map((j) => {
          const deposits = remote.filter((e) => e.jarId === j.id)
          return (
            <details key={j.id}>
              <summary>
                {j.name} ·{' '}
                {formatMinor(
                  sumMinor([
                    j.opening!,
                    ...deposits.map(
                      (e) => (e.type === 'withdrawal' ? -1 : 1) * Number(e.amountMinor),
                    ),
                  ]),
                )}
              </summary>
              <p>
                Opened {j.opened} · {formatMinor(j.opening!)}
              </p>
              {deposits.map((e) => (
                <p key={e.id}>
                  {new Date(Number(e.effectiveAt)).toLocaleDateString('en-PH', {
                    timeZone: 'Asia/Manila',
                  })}{' '}
                  · {e.type === 'withdrawal' && '−'}
                  {formatMinor(Number(e.amountMinor))} {e.note}
                </p>
              ))}
            </details>
          )
        })}
      {!remote.length && !busy && !error && <p>No account jars yet.</p>}
      <button disabled={busy} onClick={() => refresh()}>
        {busy ? 'Syncing…' : 'Sync now'}
      </button>
      {error && <p role="alert">{error}</p>}
      {!!source.length && (
        <>
          <h3>{plan.verified ? 'Guest copy verified' : 'Merge preview'}</h3>
          <p>
            {source.length - plan.count} jars · {plan.count} entries · {formatMinor(plan.total)}{' '}
            including opening balances
          </p>
          {plan.verified ? (
            <button
              disabled={busy || !!error}
              onClick={() =>
                archive().catch(() => setError('Could not archive. Reload and retry.'))
              }
            >
              Archive guest copy on this device
            </button>
          ) : (
            <>
              <p>
                Copy {plan.pending.length} new records to this account. Existing records stay in
                place.
              </p>
              <button className="primary" disabled={busy || !!error} onClick={() => refresh(true)}>
                Confirm merge
              </button>
            </>
          )}
        </>
      )}
    </section>
  )
}
