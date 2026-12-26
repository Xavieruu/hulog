'use client'
import { useEffect, useState, useRef } from 'react'
import { X, Undo2 } from 'lucide-react'
import { parseMinor, formatMinor, isLarge, sumMinor } from '../../../packages/core/src/money'
import { today, type Guest, type PersonalJar } from './guest'
import { readDrafts, commitDraft, saveProfile, type Vault } from './vault'
import type { Entry } from '../../../contracts/models'

type Props = {
  ctx: Vault
  guest: Guest
  jar: PersonalJar
  entries: Entry[]
  withdraw?: boolean
  total: number
  onSave: (e: Entry) => void
  onPresets: (g: Guest) => void
  close: () => void
}
export function Deposit({
  ctx,
  guest,
  jar,
  entries,
  withdraw = false,
  total,
  onSave,
  onPresets,
  close,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const saving = useRef(false)
  const [id] = useState(() => crypto.randomUUID())
  const [stack, setStack] = useState<number[]>([])
  const [custom, type] = useState('')
  const [error, fail] = useState('')
  const [busy, working] = useState(false)
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [reference, setRef] = useState('')
  const [editing, edit] = useState(false)
  const [presets, change] = useState(() =>
    guest.presets.map((n) => formatMinor(n).slice(1).replaceAll(',', '')),
  )
  const [accepted, accept] = useState(false)
  useEffect(() => {
    const el = dialog.current!
    const trigger = document.activeElement
    el.showModal()
    return () => {
      el.close()
      if (trigger instanceof HTMLElement) trigger.focus()
    }
  }, [])
  const sum = sumMinor(stack)
  const recent = Array.from(new Set(entries.map((e) => Number(e.amountMinor)))).slice(0, 3)
  const repeated = entries.some(
    (e) =>
      e.jarId === jar.id &&
      (e.type === 'withdrawal') === withdraw &&
      Number(e.amountMinor) === sum &&
      Date.now() - Number(e.recordedAt) < 60000,
  )
  const warning = [
    isLarge(sum) && 'Large amount.',
    repeated && 'You just recorded this amount in this jar.',
  ]
    .filter(Boolean)
    .join(' ')
  function update(values: number[]) {
    if (sumMinor(values) > 99999999999) {
      fail('The maximum is ₱999,999,999.99.')
      return
    }
    setStack(values)
    fail('')
    accept(false)
  }
  function addCustom() {
    const parsed = parseMinor(custom.trim())
    if (!parsed.ok || sum + parsed.value > 99999999999) {
      fail('Enter a valid amount within the ₱999,999,999.99 limit, with up to two decimal places.')
      return
    }
    update([...stack, parsed.value])
    type('')
  }
  async function confirm() {
    if (saving.current) return
    if (!editing) {
      if (custom.trim()) {
        fail('Add the custom amount or clear it first.')
        return
      }
      if (!sum || !date || date < jar.opened || date > today()) {
        fail('Choose a date from the opening date through today.')
        return
      }
      if (warning && !accepted) {
        fail('Check the amount and acknowledge the warning.')
        return
      }
    }
    saving.current = true
    working(true)
    fail('')
    try {
      if (editing) {
        const amounts = presets.map((v) => {
          const result = parseMinor(v)
          if (!result.ok) throw Error()
          return result.value
        })
        if (new Set(amounts).size !== 6) {
          fail('Choose six different amounts.')
          return
        }
        const next = { ...guest, presets: amounts }
        await saveProfile(ctx, next)
        onPresets(next)
        edit(false)
        return
      }
      if (withdraw && sum > total) {
        fail('This amount exceeds the jar balance.')
        return
      }
      sumMinor([total, withdraw ? -sum : sum])
      const now = Date.now()
      const denominations: Record<string, number> = {}
      for (const n of stack) denominations[n] = (denominations[n] ?? 0) + 1
      const entry: Entry = {
        id,
        jarId: jar.id,
        type: withdraw ? 'withdrawal' : 'deposit',
        amountMinor: String(sum),
        recorderId: 'guest',
        ...(withdraw ? {} : { contributorId: 'guest' }),
        recordedAt: String(now),
        effectiveAt: String(
          withdraw || date === today() ? now : Date.parse(date + 'T00:00:00+08:00'),
        ),
        status: 'pending',
        revision: 1,
        denominations,
        note: note.trim(),
        reference: reference.trim(),
      }
      const result = withdraw
        ? await navigator.locks.request('hulog-withdraw', async () => {
            if ((await readDrafts(ctx)).length !== entries.length) return null
            return commitDraft(ctx, entry)
          })
        : await commitDraft(ctx, entry)
      if (!result) {
        fail('Balance changed. Reload before withdrawing.')
        return
      }
      if (!result.ok) {
        fail(
          result.error === 'QUOTA'
            ? 'Storage full. Keep a separate record and free space without clearing Hulog data.'
            : 'Could not save. Try again.',
        )
        return
      }
      onSave(entry)
    } catch {
      fail(
        editing
          ? 'Check all six amounts and try again.'
          : 'Could not save. Check the balance limit.',
      )
    } finally {
      saving.current = false
      working(false)
    }
  }
  return (
    <dialog
      className="deposit"
      aria-labelledby="deposit-title"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="tools">
        <h2 id="deposit-title">{editing ? 'Edit presets' : withdraw ? 'Withdraw' : 'Maghulog'}</h2>
        <button disabled={busy} onClick={close} aria-label="Close">
          <X />
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void confirm()
        }}
      >
        {editing ? (
          <>
            <div className="dates">
              {presets.map((p, i) => (
                <label key={i}>
                  Preset {i + 1} (₱)
                  <input
                    required
                    inputMode="decimal"
                    value={p}
                    onChange={(e) => change(presets.map((v, k) => (i === k ? e.target.value : v)))}
                  />
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                edit(false)
                fail('')
              }}
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <div className="target">
              {jar.name}
              <output>{formatMinor(sum)}</output>
            </div>
            <div className="quick">
              {guest.presets.map((n) => (
                <button key={n} type="button" onClick={() => update([...stack, n])}>
                  {formatMinor(n)}
                </button>
              ))}
            </div>
            <div className="tools">
              <button
                type="button"
                disabled={!stack.length}
                onClick={() => update(stack.slice(0, -1))}
              >
                <Undo2 size={16} />
                Undo
              </button>
              <button
                type="button"
                onClick={() => {
                  update([])
                  type('')
                }}
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  edit(true)
                  fail('')
                }}
              >
                Edit presets
              </button>
            </div>
            <div className="custom">
              <label>
                Custom amount (₱)
                <input
                  inputMode="decimal"
                  placeholder="0.00"
                  value={custom}
                  onChange={(e) => type(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addCustom()
                    }
                  }}
                />
              </label>
              <button type="button" onClick={addCustom}>
                Add
              </button>
            </div>
            {!!recent.length && (
              <div className="recentAmounts">
                Recent
                {recent.map((n) => (
                  <button
                    type="button"
                    key={n}
                    aria-label={'Recent ' + formatMinor(n)}
                    onClick={() => update([...stack, n])}
                  >
                    {formatMinor(n)}
                  </button>
                ))}
              </div>
            )}
            <details>
              <summary>Date, private note and reference</summary>
              <label>
                {withdraw ? 'Withdrawal date' : 'Contribution date'}
                <input
                  type="date"
                  disabled={withdraw}
                  required
                  min={jar.opened}
                  max={today()}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              <label>
                Private note
                <input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              <label>
                Reference
                <input maxLength={100} value={reference} onChange={(e) => setRef(e.target.value)} />
              </label>
            </details>
            {warning && (
              <label className="ack">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => accept(e.target.checked)}
                />
                {warning} Save anyway
              </label>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy || (!editing && !sum)}>
          {busy ? 'Saving…' : editing ? 'Save presets' : 'Confirm ' + formatMinor(sum)}
        </button>
      </form>
    </dialog>
  )
}
