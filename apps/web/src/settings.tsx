'use client'
import { useRef, useState, useEffect, type ReactNode } from 'react'
import { Bell, Settings as Gear } from 'lucide-react'
import { backup, unpack } from '../../../packages/core/src/restore'
import { nextDates, type Schedule } from '../../../packages/core/src/schedule'
import { clearAccount, syncStore } from './deviceKeys'
import { importGuest, readDrafts, readProfile, type Vault } from './vault'
import help from '../../../contracts/help.en.json'
type FilePair = { data: string; key: string }
export async function safeExit(
  user: string,
  confirm: (file: FilePair) => Promise<boolean>,
  blocked?: () => void,
) {
  if (!(await clearAccount(user))) {
    blocked?.()
    const db = await syncStore()
    try {
      const logs = []
      for (const scope of await db.getAllKeys('log')) {
        if (typeof scope !== 'string' || !scope.startsWith(user + '/')) continue
        const state = await db.get('log', scope)
        if (state?.pending) logs.push({ scope, state })
      }
      if (!logs.length || !(await confirm(await backup('pending', { user, logs }))))
        return 'BLOCKED'
      await clearAccount(user, true)
    } finally {
      db.close()
    }
  }
  return 'LOCKED'
}
export function download(data: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type: 'text/plain' })),
    a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
export function Restore({ ctx }: { ctx: Vault }) {
  const [error, set] = useState('')
  return (
    <details>
      <summary>Restore backup</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const fields = new FormData(e.currentTarget)
          try {
            await importGuest(
              ctx,
              await unpack('guest', {
                data: String(fields.get('data')),
                key: String(fields.get('key')),
              }),
            )
            location.reload()
          } catch {
            set('Check the backup and key. Restore requires an empty guest profile.')
          }
        }}
      >
        <label>
          Encrypted guest backup
          <textarea required name="data" />
        </label>
        <label>
          Recovery key
          <input required type="password" name="key" />
        </label>
        <button>Restore</button>
        {error && <p role="alert">{error}</p>}
      </form>
    </details>
  )
}
const patterns = [
  'Off',
  'Daily',
  'Weekly',
  'Fortnightly',
  'Monthly',
  '15th and 30th',
  '15th and month end',
  'Custom dates',
]
const store = 'hulog.reminder'
type Reminder = Schedule & { pattern: number; next: number }
export function Settings({
  ctx,
  appearance,
  hidden,
  toggle,
  save,
}: {
  ctx: Vault
  appearance: ReactNode
  hidden: boolean
  toggle: () => void
  save: (() => void) | undefined
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [inbox, show] = useState(false),
    [query, search] = useState(''),
    [message, note] = useState(''),
    [key, reveal] = useState('')
  const [rule, set] = useState<Reminder>(),
    [pattern, choose] = useState(0),
    [now, tick] = useState(0)
  useEffect(() => {
    try {
      const r = JSON.parse(localStorage.getItem(store) ?? 'null')
      set(r)
      choose(r?.pattern ?? 0)
    } catch {}
    tick(Date.now())
    const timer = setInterval(() => tick(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])
  const due = rule && rule.next <= now
  function commit(r?: Reminder) {
    try {
      if (r) localStorage.setItem(store, JSON.stringify(r))
      else localStorage.removeItem(store)
      set(r)
      tick(Date.now())
      note(r ? 'Reminder updated' : 'Reminders off')
    } catch {
      note('Unable to save preferences')
    }
  }
  function open(b: boolean) {
    show(b)
    note('')
    ref.current?.showModal()
  }
  const api = process.env.NEXT_PUBLIC_HULOG_API
  return (
    <>
      <button aria-label={due ? 'Inbox, new reminder' : 'Inbox'} onClick={() => open(true)}>
        <Bell />
        {due ? ' •' : ''}
      </button>
      <button aria-label="Settings" onClick={() => open(false)}>
        <Gear />
      </button>
      <dialog
        ref={ref}
        onClose={() => reveal('')}
        style={{
          width: 'min(94vw,460px)',
          maxHeight: '85dvh',
          border: 0,
          borderRadius: 20,
          padding: 24,
          color: 'inherit',
          background: 'Canvas',
        }}
      >
        <button onClick={() => ref.current?.close()}>Close</button>
        {inbox ? (
          <>
            <h2>Inbox</h2>
            {due ? (
              <>
                <p>Time for a hulog. Review the jar and amount before confirming.</p>
                {save && (
                  <button
                    className="primary"
                    onClick={() => {
                      commit({ ...rule, next: nextDates(rule, Date.now())[0]! })
                      ref.current?.close()
                      save()
                    }}
                  >
                    Choose jar and amount
                  </button>
                )}
                <button onClick={() => commit({ ...rule, next: Date.now() + 3600000 })}>
                  Snooze 1 hour
                </button>
                <button onClick={() => commit({ ...rule, next: nextDates(rule, Date.now())[0]! })}>
                  Skip this time
                </button>
              </>
            ) : (
              <p>You’re all caught up.</p>
            )}
          </>
        ) : (
          <>
            <h2>Settings</h2>
            <details>
              <summary>Account</summary>
              <p>
                {api
                  ? 'Use Account on Home for devices, sync, recovery and shared spaces.'
                  : 'Guest · Savings stay on this device.'}
              </p>
            </details>
            <details>
              <summary>Appearance</summary>
              {appearance}
            </details>
            <details>
              <summary>Notifications</summary>
              <p>In-app reminders · Manila time</p>
              <form
                key={rule?.next ?? 0}
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!pattern) {
                    commit()
                    return
                  }
                  const f = new FormData(e.currentTarget),
                    time = String(f.get('time')).split(':').map(Number),
                    anchor = new Date(Date.now() + 28800000).toISOString().slice(0, 10)
                  const days =
                    pattern === 4
                      ? [Number(anchor.slice(-2))]
                      : pattern === 5
                        ? [15, 30]
                        : pattern === 6
                          ? [15, 31]
                          : String(f.get('days')).split(',').map(Number)
                  if (pattern === 7 && days.some((n) => !Number.isInteger(n) || n < 1 || n > 31)) {
                    note('Enter days from 1 to 31')
                    return
                  }
                  const r = {
                    pattern,
                    hour: time[0]!,
                    minute: time[1]!,
                    anchor,
                    ...(pattern <= 3 ? { interval: [0, 1, 7, 14][pattern]! } : { days }),
                    ...(f.has('quiet') ? { quiet: [22, 7] } : {}),
                  }
                  commit({ ...r, next: nextDates(r, Date.now())[0]! })
                }}
              >
                <select
                  aria-label="Frequency"
                  value={pattern}
                  onChange={(e) => choose(+e.target.value)}
                >
                  {patterns.map((p, i) => (
                    <option value={i} key={p}>
                      {p}
                    </option>
                  ))}
                </select>
                {pattern === 7 && (
                  <input
                    aria-label="Days"
                    name="days"
                    defaultValue={rule?.days?.join(',') ?? '5,20'}
                  />
                )}
                {pattern > 0 && (
                  <>
                    <input
                      aria-label="Reminder time"
                      required
                      type="time"
                      name="time"
                      defaultValue={[rule?.hour ?? 9, rule?.minute ?? 0]
                        .map((n) => String(n).padStart(2, '0'))
                        .join(':')}
                    />
                    <label>
                      <input name="quiet" type="checkbox" defaultChecked={!!rule?.quiet} />
                      Quiet from 10 PM to 7 AM
                    </label>
                  </>
                )}
                <button>Save reminder</button>
                {rule && (
                  <p>
                    Next ·{' '}
                    {new Date(rule.next).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}
                  </p>
                )}
              </form>
            </details>
            <details>
              <summary>Privacy &amp; Security</summary>
              <button onClick={toggle}>{hidden ? 'Show' : 'Hide'} amounts</button>
              <p>Notification previews exclude financial details.</p>
            </details>
            <details>
              <summary>Data &amp; Storage</summary>
              <p>Restore from the welcome screen on a fresh installation.</p>
              <button
                onClick={async () => {
                  try {
                    const file = await backup('guest', {
                      profile: await readProfile(ctx),
                      entries: await readDrafts(ctx),
                    })
                    download(file.data, 'hulog-guest.txt')
                    reveal(file.key)
                  } catch {
                    note('Backup failed')
                  }
                }}
              >
                Export guest backup
              </button>
              {key && (
                <p>
                  Save this key separately <code style={{ overflowWrap: 'anywhere' }}>{key}</code>
                </p>
              )}
            </details>
            <details>
              <summary>Help &amp; About</summary>
              <input
                type="search"
                aria-label="Search offline help"
                placeholder="Search offline help"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {Object.entries(help)
                .filter((e) => e.join(' ').toLowerCase().includes(query.toLowerCase()))
                .map(([q, a]) => (
                  <details key={q}>
                    <summary>{q}</summary>
                    <p>{a}</p>
                  </details>
                ))}
              {api && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    const fields = new FormData(e.currentTarget)
                    try {
                      const res = await fetch(api + '/v1/feedback', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          category: fields.get('category'),
                          message: fields.get('message'),
                          contact: fields.get('contact'),
                          diagnostics: fields.has('diagnostics') ? 'web' : '',
                        }),
                      })
                      note(res.ok ? 'Feedback sent' : 'Could not send feedback')
                    } catch {
                      note('Could not connect')
                    }
                  }}
                >
                  <select aria-label="Category" name="category">
                    <option>general</option>
                    <option>feature</option>
                    <option>bug</option>
                  </select>
                  <textarea
                    required
                    name="message"
                    maxLength={1200}
                    placeholder="Feedback · omit private details"
                  />
                  <input name="contact" placeholder="Optional contact" maxLength={160} />
                  <label>
                    <input name="diagnostics" type="checkbox" /> Include platform name
                  </label>
                  <button>Send feedback</button>
                </form>
              )}
            </details>
          </>
        )}
        <p role="status">{message}</p>
      </dialog>
    </>
  )
}
