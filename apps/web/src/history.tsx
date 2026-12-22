import { useState } from 'react'
import type { Change, project } from '../../../packages/core/src/ledger'
import { formatMinor, parseMinor } from '../../../packages/core/src/money'
const money = (amount: string) => formatMinor(Number(amount))
const date = (at: string) => new Date(at).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })
const pageSize = 10
type Props = {
  ledger: ReturnType<typeof project>
  actor: string
  role: string
  online: boolean
  managers: number
  label: (id: string) => string
  conflict?: Change | undefined
  send: (data: Change, replace: boolean) => void
  discard: () => void
}
export function History({
  ledger,
  actor,
  role,
  online,
  managers,
  label,
  conflict,
  send,
  discard,
}: Props) {
  const [query, search] = useState(''),
    [filter, select] = useState('all'),
    [limit, show] = useState(pageSize)
  const [edit, setEdit] = useState<Change>(),
    [error, warn] = useState('')
  const manager = role === 'owner' || role === 'admin'
  const remote = ledger.versions.get(conflict?.target ?? '')?.at(-1)
  const original = ledger.versions.get(conflict?.target ?? '')?.[Number(conflict?.previous) - 1]
  const canWrite = online && !conflict && role !== 'viewer'
  const entries = ledger.value
    .slice()
    .reverse()
    .filter((e) => {
      const member = e.contributorId ?? e.recorderId
      return (
        (filter === 'all' || filter === e.type || (filter === 'mine' && member === actor)) &&
        [
          label(member),
          label(e.recorderId),
          member,
          e.note,
          e.reference,
          money(e.amountMinor),
          Number(e.amountMinor) / 100,
        ]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      )
    })
  function begin(data: Change) {
    warn('')
    setEdit(data)
  }
  return (
    <section aria-label="Jar history">
      {!online && <p role="status">Offline or waiting for sync. Changes need a connection.</p>}
      {role === 'viewer' && <p>View only</p>}
      {conflict && remote && original && (
        <article>
          <h4>Review competing changes</h4>
          <p>
            <strong>ORIGINAL</strong> · {money(original.amountMinor)} · {original.status}
          </p>
          <p>
            <strong>LOCAL</strong> · {conflict.kind}{' '}
            {money(conflict.amount ?? original.amountMinor)} · {conflict.reason}
          </p>
          <p>
            <strong>REMOTE</strong> · {money(remote.amountMinor)} · {remote.status}
          </p>
          <button type="button" onClick={discard}>
            Keep remote
          </button>
          <button
            type="button"
            disabled={!online || (!manager && (role !== 'member' || remote.recorderId !== actor))}
            onClick={() => send({ ...conflict, previous: String(remote.revision) }, true)}
          >
            Apply local edit
          </button>
        </article>
      )}
      {manager && (
        <div className="tools">
          <button
            type="button"
            disabled={!canWrite || (ledger.requireApproval && managers < 2)}
            onClick={() => begin({ kind: 'withdrawal' })}
          >
            Withdraw
          </button>
          <button
            type="button"
            disabled={!canWrite || (!ledger.requireApproval && managers < 2)}
            onClick={() => send({ kind: ledger.requireApproval ? 'direct' : 'dual' }, false)}
          >
            {ledger.requireApproval ? 'Switch to direct withdrawals' : 'Require a second approval'}
          </button>
          {managers < 2 && <small>Approval needs two active managers.</small>}
        </div>
      )}
      {ledger.pending.size > 0 && <h4>Awaiting approval</h4>}
      {Array.from(ledger.pending, ([id, { row, basis }]) => {
        const d = row.data,
          own = row.actor === actor
        const target = ledger.versions.get(d.target ?? '')?.at(-1)
        const stale = basis !== ledger.total || (target && String(target.revision) !== d.previous)
        return (
          <article key={id}>
            <p>
              {label(row.actor)} · {d.kind} {money(d.amount ?? target!.amountMinor)} · {d.reason}
            </p>
            {stale && <p>Balance or entry changed. Submit a fresh request.</p>}
            {(own ? ['cancel'] : manager ? ['approve', 'reject'] : []).map((kind) => (
              <button
                key={kind}
                type="button"
                disabled={!canWrite || (kind === 'approve' && stale)}
                onClick={() => send({ kind, target: id }, false)}
              >
                {kind}
              </button>
            ))}
          </article>
        )
      })}
      {edit && canWrite && (
        <form
          key={edit.kind + edit.target}
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            const change = { ...edit, reason: String(form.get('reason')).trim() }
            if (!change.reason) return warn('Enter a reason.')
            if (form.has('pesos')) {
              const parsed = parseMinor(String(form.get('pesos')))
              if (!parsed.ok) return warn('Enter a positive amount with up to two decimals.')
              change.amount = String(parsed.value)
            }
            send(change, false)
            setEdit(undefined)
          }}
        >
          <h4>
            {edit.kind}{' '}
            {edit.target && money(ledger.versions.get(edit.target)!.at(-1)!.amountMinor)}
          </h4>
          {['withdrawal', 'correct'].includes(edit.kind) && (
            <label>
              New amount in pesos
              <input name="pesos" required inputMode="decimal" />
            </label>
          )}
          <label>
            Reason
            <input name="reason" maxLength={250} required />
          </label>
          {error && <p role="alert">{error}</p>}
          <button>Confirm {edit.kind}</button>
          <button type="button" onClick={() => setEdit(undefined)}>
            Back
          </button>
        </form>
      )}
      <h4>Financial history</h4>
      <label>
        Search history
        <input
          type="search"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            show(pageSize)
          }}
        />
      </label>
      <label>
        Show
        <select
          value={filter}
          onChange={(e) => {
            select(e.target.value)
            show(pageSize)
          }}
        >
          <option value="all">All entries</option>
          <option value="mine">My entries</option>
          <option value="deposit">Deposits</option>
          <option value="withdrawal">Withdrawals</option>
        </select>
      </label>
      {!entries.length && <p>No matching entries.</p>}
      {entries.slice(0, limit).map((e) => (
        <article key={e.id}>
          <p>
            {e.type} · {money(e.amountMinor)} · {label(e.contributorId ?? e.recorderId)}{' '}
            {e.status === 'VOID' && '· Voided'} {e.note}
          </p>
          <small>
            {date(e.effectiveAt)} PHT · Recorded by {label(e.recorderId)}
          </small>
          {e.revision > 1 && (
            <details>
              <summary>Revisions</summary>
              {ledger.versions.get(e.id)!.map((v) => (
                <p key={v.revision}>
                  v{v.revision} · {money(v.amountMinor)} · {v.status}
                </p>
              ))}
            </details>
          )}
          {canWrite && (manager || (e.recorderId === actor && e.type === 'deposit')) && (
            <div className="tools">
              {(e.status === 'VOID' ? ['restore'] : ['correct', 'void']).map((kind) => (
                <button
                  type="button"
                  key={kind}
                  onClick={() => begin({ kind, target: e.id, previous: String(e.revision) })}
                >
                  {kind[0]!.toUpperCase() + kind.slice(1)}
                </button>
              ))}
            </div>
          )}
        </article>
      ))}
      {entries.length > limit && (
        <button type="button" onClick={() => show(limit + pageSize)}>
          Show more
        </button>
      )}
      <details>
        <summary>Activity ({ledger.activity.length})</summary>
        {ledger.activity
          .slice()
          .reverse()
          .map((r) => (
            <p key={r.id}>
              {date(new Date(Number(r.data.at)).toISOString())} PHT · {label(r.actor)} ·{' '}
              {r.data.kind} {r.data.reason} {r.data.target && '· ' + r.data.target.slice(0, 8)}
            </p>
          ))}
      </details>
    </section>
  )
}
