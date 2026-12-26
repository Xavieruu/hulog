import sodium from 'libsodium-wrappers'
import { ApiError, decode, encode, epochKey, syncStore } from './deviceKeys'
import type { Unlocked } from './recovery'
import { rotate, type Recipient } from './rotation'
import { openEvent, sealEvent } from '../../../packages/core/src/crypto'
import { project as history, type Row, type Change } from '../../../packages/core/src/ledger'
import { deliverShared } from '../../../packages/core/src/rotation'
import type { Envelope } from '../../../contracts/models'

export type Space = {
  id: string
  actor: string
  role: string
  head: string
  epoch: number
  policyVersion: number
  rotating: boolean
  kind: string
}
export type Member = {
  id: string
  userId: string
  role: string
  colorSlot: number
  joinedSeq: string
  leftSeq?: string
}
export type Target = Recipient & { revoked: boolean }
export type Data = Change & { name?: string }
export class LedgerError extends Error {}
type Grant = { device: string; recipient: string; signature: string; epoch: number; box: string }
type Draft = {
  member: string
  sealed: string
  pending: Envelope
  personal: number
  rejected?: boolean
}
type Directory = { hidden?: string[]; items: Member[]; former: Member[]; devices: Target[] }
export const manage = (role: string) => role === 'owner' || role === 'admin'
export const accessLabel = (m?: { leftSeq: string | null }) =>
  !m ? 'PENDING' : m.leftSeq != null ? 'FORMER' : 'FULL_HISTORY'
export function project(
  events: (Row & { data: Data })[],
  members: { id: string; joinedSeq: string; leftSeq?: string }[],
) {
  const jars: { id: string; name: string; rows: Row[] }[] = [],
    activity: Row[] = []
  let name = 'Shared space'
  for (const row of events) {
    const { data: d, role, actor, seq } = row
    if ((d.kind === 'jar' || d.kind === 'space') && manage(role) && d.name?.trim()) {
      if (d.kind === 'space') name = d.name
      else jars.push({ id: row.id, name: d.name, rows: [] })
      continue
    }
    const jar = jars.find((j) => j.id === d.jar)
    if (!jar) throw Error('Unknown jar')
    jar.rows.push(row)
    if (d.kind !== 'deposit') continue
    const person = members.find((m) => m.id === d.credit)
    if (
      !person ||
      Number(person.joinedSeq) >= seq ||
      (person.leftSeq != null && Number(person.leftSeq) < seq) ||
      (!manage(role) && (role !== 'member' || actor !== d.credit)) ||
      !/^[1-9][0-9]{0,10}$/.test(d.amount ?? '') ||
      !/^\d{1,15}$/.test(d.at ?? '')
    )
      throw Error('Invalid shared record')
    activity.push(row)
  }
  return {
    name,
    jars: jars.map(({ id, name, rows }) => {
      const ledger = history(rows)
      return { id, name, ledger, total: ledger.total }
    }),
    activity: activity.reverse(),
  }
}
export const fingerprint = (key: string) => sodium.to_hex(decode(key)).slice(0, 16).toUpperCase()
function verify(t: Target) {
  if (
    !sodium.crypto_sign_verify_detached(
      decode(t.certificate),
      JSON.stringify(['hulog-device-v1', t.user, t.device, t.signingPublic, t.boxPublic]),
      decode(t.rootPublic),
    )
  )
    throw Error('Uncertified device')
}
const message = (space: string, epoch: number, member: string, device: string, box: string) =>
  JSON.stringify(['hulog-rotation-v1', space, epoch, member, device, box])
function protect(key: Uint8Array, label: string, data: Uint8Array) {
  const nonce = sodium.randombytes_buf(24)
  return encode(
    Uint8Array.from([
      ...nonce,
      ...sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(data, label, null, nonce, key),
    ]),
  )
}
function recover(key: Uint8Array, label: string, sealed: string) {
  const raw = decode(sealed)
  return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
    null,
    raw.slice(24),
    label,
    raw.slice(0, 24),
    key,
  )
}
export function shared(active: Unlocked) {
  const { device, client, secrets } = active
  const scope = client.user + '/shared/' + device.id
  const personal = secrets.length / 32 - 1
  const call = <T>(path: string, data?: object, method = data ? 'POST' : 'GET') =>
    client.call<T>(path, method, data, device)
  async function list() {
    return (await call<{ items: Space[] }>('/v1/spaces')).items.filter((s) => s.kind === 'shared')
  }
  async function store(value?: Draft | null) {
    const db = await syncStore()
    try {
      if (value === null) await db.delete('log', scope)
      else if (value) await db.put('log', value, scope)
      return (await db.get('log', scope)) as Draft | undefined
    } finally {
      db.close()
    }
  }
  async function discard(event: string) {
    const prior = await store()
    if (!prior?.rejected || prior.pending.event !== event)
      throw new LedgerError('Draft changed. Refresh before continuing.')
    await store(null)
  }

  // Verify connectivity first. Once saved, only drain may send this identity.
  async function stage(draft: Draft, conflict: boolean) {
    const active = (await list()).find((s) => s.id === draft.pending.space)
    if (!active || active.actor !== draft.member)
      throw new LedgerError('Access changed. Refresh your spaces.')
    await store({ ...draft, rejected: conflict })
  }
  async function drain(spaces: Space[]) {
    const draft = await store()
    if (!draft) return
    if (!draft.rejected) {
      const s = spaces.find((s) => s.id === draft.pending.space)
      try {
        await deliverShared(
          draft,
          s?.actor,
          async () => {
            const receipt = await client.call<{ seq: string }>(
              '/v1/spaces/' + draft.pending.space + '/events',
              'POST',
              draft.pending,
              device,
              draft.pending.event,
            )
            if (s && Number(receipt.seq) > Number(s.head)) s.head = receipt.seq
            await store(null)
          },
          async () => {
            draft.rejected = true
            await store(draft)
          },
        )
      } catch (e) {
        if (!(e instanceof ApiError && [403, 409].includes(e.status))) throw e
        draft.rejected = true
        await store(draft)
      }
    }
    if (draft.rejected)
      return sodium.to_string(recover(epochKey(secrets, draft.personal), scope, draft.sealed))
  }
  async function read(s: Space, snapshot = false) {
    const base = '/v1/spaces/' + s.id
    if (s.rotating && s.role === 'owner') {
      await rotate(client, device, s.id, () => true)
      s = { ...s, rotating: false }
    }
    const dir = await call<Directory>(base + '/members')
    const members = [...dir.items, ...dir.former]
    const grants = await call<{
      items: Grant[]
      backups: { epoch: number; personal: number; sealed: string }[]
    }>(base + '/grants')
    const keys = new Map<number, Uint8Array>()
    const label = (epoch: number) => JSON.stringify(['shared-key', s.id, s.actor, epoch])
    for (const b of grants.backups)
      keys.set(b.epoch, recover(epochKey(secrets, b.personal), label(b.epoch), b.sealed))
    const pair = sodium.crypto_box_seed_keypair(decode(device.box))
    try {
      for (const g of grants.items) {
        if (g.recipient !== device.id || keys.has(g.epoch)) continue
        const signer = dir.devices.find((d) => d.device === g.device)
        if (!signer) throw Error('Unknown signer')
        verify(signer)
        if (
          !sodium.crypto_sign_verify_detached(
            decode(g.signature),
            message(s.id, g.epoch, s.actor, device.id, g.box),
            decode(signer.signingPublic),
          )
        )
          throw Error('Invalid signature')
        const key = sodium.crypto_box_seal_open(decode(g.box), pair.publicKey, pair.privateKey)
        await call(base + '/key-backup', {
          epoch: g.epoch,
          personal,
          sealed: protect(epochKey(secrets, personal), label(g.epoch), key),
        })
        keys.set(g.epoch, key)
      }
    } finally {
      sodium.memzero(pair.privateKey)
    }
    const events: Row[] = []
    const head = Number(s.head)
    type Wire = { seq: string; role: string; user: string; box: Envelope }
    let prefix: Wire[] = []
    if (snapshot) {
      const path = base + '/snapshots'
      const [latest] = (
        await call<{ items: { day: string; digest: string; head: string }[] }>(path)
      ).items
      if (!latest) throw Error('No backup')
      const b = await call<{
        account: string
        space: string
        archive: string
        currentHead: string
      }>(path + '/' + latest.day)
      if (
        b.account !== client.user ||
        b.space !== s.id ||
        b.currentHead !== s.head ||
        encode(
          new Uint8Array(
            await crypto.subtle.digest('SHA-256', new TextEncoder().encode(b.archive)),
          ),
        ) !== latest.digest
      )
        throw Error('Invalid snapshot')
      prefix = JSON.parse(b.archive)
      if (prefix.length !== Number(latest.head) || prefix.length > head)
        throw Error('Invalid snapshot')
    }
    while (events.length < head) {
      const page =
        events.length === 0 && prefix.length
          ? { items: prefix }
          : await call<{
              items: Wire[]
            }>(base + '/events?after=' + events.length)
      if (!page.items.length) throw Error('Missing records')
      for (const row of page.items) {
        const b = row.box
        const signer = dir.devices.find(
          (d) => d.device === b.device && d.member === b.actor && d.user === row.user,
        )
        if (
          !signer ||
          b.space !== s.id ||
          b.baseHead !== String(events.length) ||
          row.seq !== String(events.length + 1)
        )
          throw Error('Invalid history')
        verify(signer)
        const spaceKey = keys.get(b.epoch)
        if (!spaceKey) throw Error('Ask a manager to share history with this device.')
        const opened = await openEvent(b, { spaceKey, verifyKey: decode(signer.signingPublic) })
        if (!opened.ok) throw Error('Invalid record')
        events.push({
          id: b.event,
          seq: Number(row.seq),
          role: row.role,
          policy: b.policyVersion,
          actor: b.actor,
          data: opened.value.payload as Data,
        })
      }
    }
    const ledger = project(events, members)
    const hidden = new Set(dir.hidden)
    ledger.jars = ledger.jars.filter((j) => !hidden.has(j.id))
    ledger.activity = ledger.activity.filter((r) => !hidden.has(r.data.jar ?? ''))
    if (snapshot) {
      const live = (await list()).find((i) => i.id === s.id)
      if (
        !live ||
        live.actor !== s.actor ||
        live.policyVersion !== s.policyVersion ||
        live.head !== s.head
      )
        throw Error('Access changed')
    }
    const queue = manage(s.role)
      ? await call<{ items: { id: string }[]; devices: Target[] }>(base + '/join-requests')
      : { items: [], devices: [] }
    function grant(targets: Target[]) {
      const signer = sodium.crypto_sign_seed_keypair(decode(device.seed))
      try {
        return targets
          .filter((t) => !t.revoked)
          .flatMap((t) => {
            verify(t)
            return [...keys].map(([epoch, key]) => {
              const box = encode(sodium.crypto_box_seal(key, decode(t.boxPublic)))
              return {
                epoch,
                device: t.device,
                box,
                signature: encode(
                  sodium.crypto_sign_detached(
                    message(s.id, epoch, t.member, t.device, box),
                    signer.privateKey,
                  ),
                ),
              }
            })
          })
      } finally {
        sodium.memzero(signer.privateKey)
      }
    }
    async function post(data: Data, replaceId?: string) {
      const draft = await store()
      if (
        replaceId
          ? !(draft?.rejected && replaceId === draft.pending.event && draft.pending.space === s.id)
          : draft
      )
        throw Error('Resolve the previous draft first.')
      const spaceKey = keys.get(s.epoch)
      if (!spaceKey || s.rotating) throw Error('Waiting for shared keys')
      let conflict = false
      const immediate = !['space', 'jar', 'deposit'].includes(data.kind)
      if (immediate) {
        if (!navigator.onLine) throw new LedgerError('Offline. Reconnect before making changes.')
        const managers = dir.items.filter((m) => manage(m.role))
        const candidate = project(
          [
            ...events,
            {
              actor: s.actor,
              role: s.role,
              id: 'preview',
              seq: events.length + 1,
              policy: s.policyVersion,
              data,
            },
          ],
          members,
        ).jars.find((j) => j.id === data.jar)
        const failure = candidate?.ledger.errors.preview
        conflict = failure === 'CONFLICT'
        if (!candidate || (failure && !conflict))
          throw new LedgerError(
            failure === 'NEGATIVE_AT_WITHDRAWAL'
              ? 'This change would leave a negative balance at withdrawal ' +
                candidate?.ledger.affected?.slice(0, 8) +
                '.'
              : 'Change declined. ' + (failure ?? 'Unknown jar'),
          )
        if (
          (data.kind === 'dual' || candidate.ledger.pending.has('preview')) &&
          managers.length < 2
        )
          throw new LedgerError('Approval needs two managers.')
      }
      const signer = sodium.crypto_sign_seed_keypair(decode(device.seed))
      const pending = await sealEvent(
        {
          header: {
            version: 1,
            space: s.id,
            event: crypto.randomUUID(),
            actor: s.actor,
            device: device.id,
            epoch: s.epoch,
            policyVersion: s.policyVersion,
            baseHead: String(events.length),
          },
          payload: data,
        },
        { spaceKey, verifyKey: signer.publicKey, signingKey: signer.privateKey },
      ).finally(() => sodium.memzero(signer.privateKey))
      const sealed = protect(
        epochKey(secrets, personal),
        scope,
        sodium.from_string(JSON.stringify({ space: s.id, event: pending.event, ...data })),
      )
      if (immediate) return stage({ member: s.actor, personal, sealed, pending }, conflict)
      await store({ member: s.actor, personal, sealed, pending })
    }
    return {
      ...ledger,
      s,
      dir,
      members,
      queue,
      base,
      grant,
      post,
      ready: keys.has(s.epoch) && !s.rotating,
    }
  }
  async function create(name: string) {
    const s = await call<Space>('/v1/spaces', {
      space: crypto.randomUUID(),
      actor: crypto.randomUUID(),
      kind: 'shared',
    })
    await rotate(client, device, s.id, () => true)
    const view = await read({ ...s, role: 'owner', rotating: false })
    await view.post({ kind: 'space', name })
    return s.id
  }
  return { call, list, read, create, drain, store, stage, discard }
}
export type View = Awaited<ReturnType<ReturnType<typeof shared>['read']>>
