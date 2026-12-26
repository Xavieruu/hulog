'use client'
import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Users, RefreshCw } from 'lucide-react'
import { ApiError } from './deviceKeys'
import type { Unlocked } from './recovery'
import { Stats, cash } from './dashboard'
import { History } from './history'
import {
  LedgerError,
  type Data,
  shared,
  manage,
  fingerprint,
  type Space,
  type View,
  type Member,
} from './shared'
import { formatMinor, parseMinor } from '../../../packages/core/src/money'
const roles = ['member', 'viewer', 'admin']
const short = (id: string) => id.slice(0, 8)
export function Spaces({ active }: { active: Unlocked }) {
  const api = shared(active)
  type Action = { member: string; action: string; title: string }
  type Panel = {
    items: { id: string; actions: Action[]; eligible_at: string }[]
    backups: { space: string; day: string }[]
  }
  const [controls, panel] = useState<Panel>()
  const [inbox, bell] = useState<{ id: string; kind: string; space: string; read_at: string }[]>([])
  async function refreshControls() {
    panel(await api.call<Panel>('/v1/lifecycle'))
    bell((await api.call<{ items: typeof inbox }>('/v1/inbox')).items)
  }
  function control(id: string, { member, action, title }: Action) {
    return (
      <button
        key={action + member}
        disabled={busy}
        onClick={() => {
          if (
            confirm(
              title +
                '? Space ' +
                id.slice(0, 8) +
                (action === 'purge' ? ' will be permanently deleted. This cannot be undone.' : ''),
            )
          )
            run(async () => {
              await api.call('/v1/spaces/' + id + '/lifecycle', { member, action })
              await refreshControls()
            }, 'Updated')
        }}
      >
        {title}
      </button>
    )
  }
  const [spaces, setSpaces] = useState<Space[]>([]),
    [view, setView] = useState<View>(),
    [busy, setBusy] = useState(false)
  const [requests, setRequests] = useState<{ id: string; fingerprint: string; status: string }[]>(
      [],
    ),
    [invite, setInvite] = useState<{ id: string; code: string; space: string }>()
  const [note, setNote] = useState(''),
    [draft, setDraft] = useState<string>(),
    [code, setCode] = useState(''),
    [name, setName] = useState(''),
    [jar, setJar] = useState('')
  const current = useRef(''),
    locked = useRef(false),
    alive = useRef(false)
  const local: (Data & { space: string; event: string }) | undefined = draft
    ? JSON.parse(draft)
    : undefined
  const v = view,
    s = v?.s
  async function run(
    action?: () => Promise<unknown>,
    message = '',
    inviteOnly = false,
    snapshot = false,
  ) {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    try {
      await navigator.locks.request('hulog-sync', async () => {
        if (!alive.current) return
        await action?.()
        if (!alive.current) return
        if (inviteOnly) {
          setNote(message)
          return
        }
        const list = await api.list()
        setSpaces(list)
        const rejected = await api.drain(list)
        setDraft(rejected)
        const selected = list.find((i) => i.id === current.current) ?? list[0]
        if (!selected || selected.id !== current.current) setView(undefined)
        current.current = selected?.id ?? ''
        if (!action || code)
          setRequests((await api.call<{ items: typeof requests }>('/v1/my-requests')).items)
        if (selected) {
          const staged = await api.read(selected, snapshot)
          if (
            snapshot &&
            view?.s.id === selected.id &&
            view.s.head === selected.head &&
            view.s.policyVersion === selected.policyVersion &&
            String(view.jars.map((j) => j.total)) !== String(staged.jars.map((j) => j.total))
          )
            throw Error('Balance mismatch')
          if (alive.current) setView(staged)
        }
        if (rejected) setNote('Unsent change saved as a private draft.')
        else if (snapshot || action || !message) setNote(message)
      })
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) setView(undefined)
      setNote(
        e instanceof ApiError
          ? ((
              {
                404: 'Code unavailable. Ask for a new invitation.',
                409: 'The space changed. Refresh and check before retrying.',
                403: 'Access changed. Refresh your spaces.',
                429: 'Too many attempts. Try again later.',
              } as Record<number, string>
            )[e.status] ?? 'Could not sync. Try again.')
          : e instanceof LedgerError ||
              (e instanceof Error && e.message.startsWith('Ask a manager'))
            ? e.message
            : 'Sync paused. Saved drafts stay on this device. Retry when connected.',
      )
    } finally {
      locked.current = false
      setBusy(false)
    }
  }
  useEffect(() => {
    alive.current = true
    setCode(sessionStorage.getItem('hulog.join') ?? '')
    const pull = () => {
      if (!document.hidden && navigator.onLine) void run(undefined, 'quiet')
    }
    void run()
    const timer = setInterval(pull, 30000)
    window.addEventListener('online', pull)
    return () => {
      alive.current = false
      clearInterval(timer)
      window.removeEventListener('online', pull)
    }
  }, [active])
  const label = (id: string) =>
    id === s?.actor
      ? 'You'
      : (v?.dir.former.some((m) => m.id === id) ? 'Former · ' : 'Member · ') + short(id)
  const link = invite ? location.origin + '/#join=' + invite.code : ''
  function change(m: Member, patch: object) {
    if (v)
      void run(
        () =>
          api.call(v.base + '/members/' + m.id, { version: v.s.policyVersion, ...patch }, 'PATCH'),
        'Member updated.',
      )
  }
  return (
    <section className="sharedPanel">
      <div className="tools">
        <h2>
          <Users size={21} aria-hidden /> Shared spaces
        </h2>
        <button disabled={busy} onClick={() => run()}>
          <RefreshCw size={16} aria-hidden /> Refresh
        </button>
      </div>
      <details
        onToggle={(e) => {
          if (e.currentTarget.open) refreshControls().catch(() => setNote('Reconnect and retry'))
        }}
      >
        <summary>Inbox {inbox.some((i) => !i.read_at) ? '•' : ''} · Ownership &amp; Trash</summary>
        {inbox.map((i) => (
          <button
            key={i.id}
            disabled={!i.space}
            onClick={() => {
              current.current = i.space
              run()
            }}
          >
            {i.read_at ? '' : '• '}
            {i.kind} {i.space?.slice(0, 8)}
          </button>
        ))}
        {!!inbox.length && (
          <button
            onClick={() =>
              run(async () => {
                await api.call('/v1/inbox/read', { all: true })
                await refreshControls()
              })
            }
          >
            Mark all read
          </button>
        )}
        {controls?.backups.map((b) => (
          <p key={b.space}>
            Backup · {b.space.slice(0, 8)} · {b.day ?? 'Waiting for first backup'}
          </p>
        ))}
        {controls?.items.map((i) => (
          <section key={i.id}>
            <h3>Space {i.id.slice(0, 8)}</h3>
            {i.eligible_at && <p>Eligible from {new Date(i.eligible_at).toLocaleString()}</p>}
            {i.actions.map((a) => control(i.id, a))}
          </section>
        ))}
      </details>
      {view && (
        <button disabled={busy} onClick={() => run(undefined, 'Restored and synced', false, true)}>
          Restore latest shared backup
        </button>
      )}
      {note && <p role="status">{note}</p>}
      {draft && (
        <div className="fund">
          <strong>Private draft · upload declined</strong>
          <p>Access or the balance changed. Check history before recording it again.</p>
          <a
            download="hulog-private-draft.json"
            href={'data:application/json;charset=utf-8,' + encodeURIComponent(draft)}
          >
            Export private draft
          </a>
          <button
            onClick={() => {
              if (confirm('Delete this local draft?')) void run(() => api.discard(local!.event))
            }}
          >
            Discard
          </button>
        </div>
      )}
      <fieldset disabled={busy}>
        <details open={!!code || !spaces.length}>
          <summary>Create or join a space</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void run(async () => {
                current.current = await api.create(name.trim())
                setName('')
              }, 'Space created.')
            }}
          >
            <label>
              Space name
              <input
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Family savings"
              />
            </label>
            <button className="primary" disabled={!name.trim() || !!draft}>
              Create space
            </button>
          </form>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (confirm('Request access to this shared space?'))
                void run(async () => {
                  await api.call('/v1/join-requests', { code: code.trim(), confirm: true })
                  sessionStorage.removeItem('hulog.join')
                  setCode('')
                }, 'Request sent. Share your fingerprint with the approver.')
            }}
          >
            <label>
              Invite code
              <input
                required
                value={code}
                placeholder="XXXX-XXXX"
                onChange={(e) => setCode(e.target.value.split('#join=').at(-1) ?? '')}
              />
            </label>
            <button>Request to join</button>
          </form>
        </details>
        {requests.map((r) => (
          <p key={r.id}>
            Request {short(r.id)} · {r.status}
            {r.status === 'pending' && (
              <>
                <br />
                Your fingerprint <code>{r.fingerprint.slice(0, 16).toUpperCase()}</code>
              </>
            )}
          </p>
        ))}
        {spaces.length > 0 && (
          <label>
            Current space
            <select
              value={current.current}
              onChange={(e) => {
                current.current = e.target.value
                setView(undefined)
                void run()
              }}
            >
              {spaces.map((item) => (
                <option key={item.id} value={item.id}>
                  {v?.s.id === item.id ? v.name : 'Space ' + short(item.id)} · {item.role}
                </option>
              ))}
            </select>
          </label>
        )}
        {v && s && (
          <>
            <div className="fund">
              <small>
                {v.name} · {v.dir.items.length}/20 members
              </small>
              <small>Collective balance</small>
              <h3>{formatMinor(v.jars.reduce((n, j) => n + j.total, 0))}</h3>
              <p>
                My gross contributions ·{' '}
                {cash(
                  v.jars
                    .flatMap((j) => j.ledger.value)
                    .reduce(
                      (sum, e) =>
                        sum +
                        (e.status === 'POSTED' &&
                        e.type === 'deposit' &&
                        e.contributorId === s.actor
                          ? Number(e.amountMinor)
                          : 0),
                      0,
                    ),
                )}
              </p>
              {!v.ready && <p>Waiting for the owner to refresh the shared keys.</p>}
            </div>
            {manage(s.role) && (
              <>
                <button
                  onClick={() =>
                    run(
                      async () =>
                        setInvite({
                          ...(await api.call<{ id: string; code: string }>(v.base + '/invites', {
                            expiresInHours: 24,
                          })),
                          space: s.id,
                        }),
                      '',
                      true,
                    )
                  }
                >
                  Create invitation
                </button>
                {invite?.space === s.id && (
                  <div className="invitation">
                    <QRCodeSVG value={link} size={148} marginSize={4} />
                    <strong>{invite.code}</strong>
                    <small>Single use · expires in 24 hours</small>
                    <button
                      onClick={() =>
                        navigator.clipboard.writeText(link).then(
                          () => setNote('Link copied.'),
                          () => setNote(link),
                        )
                      }
                    >
                      Copy link
                    </button>
                    <button
                      onClick={() =>
                        run(
                          async () => {
                            await api.call('/v1/invites/' + invite.id, undefined, 'DELETE')
                            setInvite(undefined)
                          },
                          'Invitation revoked.',
                          true,
                        )
                      }
                    >
                      Revoke invitation
                    </button>
                  </div>
                )}
                {v.queue.items.map((r) => {
                  const targets = v.queue.devices.filter((t) => t.member === r.id),
                    root = targets[0]?.rootPublic
                  return (
                    <form
                      className="fund"
                      key={r.id}
                      onSubmit={(e) => {
                        e.preventDefault()
                        const form = new FormData(e.currentTarget)
                        if (
                          !root ||
                          !confirm('Grant full access to all past and future jar records?')
                        )
                          return
                        void run(
                          () =>
                            api.call('/v1/join-requests/' + r.id + '/decision', {
                              role: form.get('role'),
                              verifiedKey: root,
                              accept: true,
                              grants: v.grant(targets),
                            }),
                          'Member approved.',
                        )
                      }}
                    >
                      <strong>Request {short(r.id)}</strong>
                      <p>
                        Approval shares the full history. Compare this fingerprint with the
                        applicant.
                      </p>
                      <label>
                        <input type="checkbox" required /> I verified {root && fingerprint(root)}
                      </label>
                      <select aria-label="New member role" name="role">
                        {roles
                          .filter((role) => role !== 'admin' || s.role === 'owner')
                          .map((role) => (
                            <option key={role}>{role}</option>
                          ))}
                      </select>
                      <button className="primary" disabled={!root || !v.ready}>
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          run(() =>
                            api.call('/v1/join-requests/' + r.id + '/decision', {
                              role: 'member',
                              accept: false,
                            }),
                          )
                        }
                      >
                        Decline
                      </button>
                    </form>
                  )
                })}
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    void run(async () => {
                      await v.post({ kind: 'jar', name: jar.trim() })
                      setJar('')
                    })
                  }}
                >
                  <label>
                    New shared jar
                    <input
                      maxLength={80}
                      required
                      value={jar}
                      onChange={(e) => setJar(e.target.value)}
                    />
                  </label>
                  <button disabled={!jar.trim() || !v.ready || !!draft}>Add jar</button>
                </form>
              </>
            )}
            {v.jars.map((j) => (
              <details key={j.id}>
                <summary>
                  {j.name} · {formatMinor(j.total)}
                </summary>
                {s.role === 'owner' &&
                  control(s.id, {
                    member: j.id,
                    action: 'hide',
                    title: 'Move jar to Trash for 30 days',
                  })}
                {s.role !== 'viewer' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      const form = e.currentTarget,
                        data = new FormData(form),
                        amount = parseMinor(String(data.get('amount')))
                      if (!amount.ok) {
                        setNote('Enter a positive peso amount with up to two decimals.')
                        return
                      }
                      const credit = String(data.get('credit') ?? s.actor)
                      if (
                        !confirm(
                          'Record ' + formatMinor(amount.value) + ' for ' + label(credit) + '?',
                        )
                      )
                        return
                      void run(async () => {
                        await v.post({
                          kind: 'deposit',
                          jar: j.id,
                          credit,
                          amount: String(amount.value),
                          at: String(Date.now()),
                        })
                        form.reset()
                      }, 'Deposit recorded.')
                    }}
                  >
                    <label>
                      Amount in pesos
                      <input name="amount" inputMode="decimal" required />
                    </label>
                    {manage(s.role) && (
                      <label>
                        Credit to
                        <select name="credit" defaultValue={s.actor}>
                          {v.dir.items.map((m) => (
                            <option key={m.id} value={m.id}>
                              {label(m.id)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <button className="primary" disabled={!v.ready || !!draft}>
                      Maghulog
                    </button>
                  </form>
                )}
                <details>
                  <summary>Jar stats</summary>
                  <Stats entries={j.ledger.value} actor={s.actor} label={label} />
                </details>
                <History
                  ledger={j.ledger}
                  actor={s.actor}
                  role={s.role}
                  label={label}
                  online={v.ready && navigator.onLine && (!draft || local?.jar === j.id)}
                  managers={v.dir.items.filter((m) => manage(m.role)).length}
                  conflict={
                    local?.space === s.id &&
                    local.jar === j.id &&
                    ['correct', 'void', 'restore'].includes(local.kind)
                      ? local
                      : undefined
                  }
                  discard={() => void run(() => api.discard(local!.event))}
                  send={(change, replace) =>
                    void run(() =>
                      v.post(
                        {
                          kind: change.kind,
                          jar: j.id,
                          at: String(Date.now()),
                          ...(change.target ? { target: change.target } : {}),
                          ...(change.previous ? { previous: change.previous } : {}),
                          ...(change.reason ? { reason: change.reason } : {}),
                          ...(change.amount ? { amount: change.amount } : {}),
                        },
                        replace ? local?.event : undefined,
                      ),
                    )
                  }
                />
              </details>
            ))}
            <details>
              <summary>Members and permissions</summary>
              {v.dir.items.map((m) => (
                <div className="tools" key={m.id}>
                  <span>
                    <i style={{ background: 'hsl(' + m.colorSlot * 137.5 + ' 60% 48%)' }} />
                    {label(m.id)} · {m.role}
                  </span>
                  {m.id === s.actor && (
                    <select
                      aria-label="My color"
                      value={m.colorSlot}
                      onChange={(e) => change(m, { slot: Number(e.target.value) })}
                    >
                      {Array.from({ length: 20 }, (_, i) => (
                        <option
                          key={i}
                          value={i}
                          disabled={v.dir.items.some((x) => x.id !== m.id && x.colorSlot === i)}
                        >
                          Color {i + 1}
                        </option>
                      ))}
                    </select>
                  )}
                  {s.role === 'owner' && m.id !== s.actor && (
                    <select
                      aria-label={'Role for ' + short(m.id)}
                      value={m.role}
                      onChange={(e) => change(m, { role: e.target.value })}
                    >
                      {roles.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  )}
                  {manage(s.role) && v.ready && (
                    <button
                      onClick={() =>
                        run(
                          () =>
                            api.call(v.base + '/history-keys', {
                              member: m.id,
                              grants: v.grant(v.dir.devices.filter((d) => d.member === m.id)),
                            }),
                          'History keys shared.',
                        )
                      }
                    >
                      Share history with devices
                    </button>
                  )}
                  {m.role !== 'owner' &&
                    (m.id === s.actor ||
                      s.role === 'owner' ||
                      (s.role === 'admin' && m.role !== 'admin')) && (
                      <button
                        onClick={() => {
                          if (confirm('End membership? Past contributions stay in the jars.'))
                            void run(() =>
                              api.call(v.base + '/members/' + m.id, undefined, 'DELETE'),
                            )
                        }}
                      >
                        {m.id === s.actor ? 'Leave space' : 'Remove'}
                      </button>
                    )}
                </div>
              ))}
            </details>
            <h3>Deposit notifications</h3>
            {!v.activity.length && <p>No deposits yet.</p>}
            {v.activity.map((r) => (
              <div key={r.id}>
                {r.data.credit === s.actor && r.actor !== s.actor && (
                  <strong>You were credited · </strong>
                )}
                {label(r.data.credit!)} · {formatMinor(Number(r.data.amount))} ·{' '}
                {v.jars.find((j) => j.id === r.data.jar)?.name}
                <br />
                <small>
                  Recorded by {label(r.actor)} ·{' '}
                  {new Date(Number(r.data.at)).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}
                </small>
              </div>
            ))}
          </>
        )}
      </fieldset>
    </section>
  )
}
