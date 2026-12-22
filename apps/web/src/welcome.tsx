'use client'
import { Recovery, enabled } from './recovery'
import { Deposit } from './deposit'
import type { Entry } from '../../../contracts/models'
import type { PersonalJar } from './guest'
import { readDrafts } from './vault'
import { useEffect, useState, useRef, type ReactNode } from 'react'
import {
  ArrowLeft,
  Plus,
  LockKeyhole,
  ShieldCheck,
  Plane,
  Smartphone,
  Heart,
  Gift,
  PiggyBank,
  Eye,
  EyeOff,
} from 'lucide-react'
import { formatMinor, sumMinor } from '../../../packages/core/src/money'
import { makeJar, newProfile, templates, today, type Guest } from './guest'
import {
  openGuestVault,
  readProfile,
  saveProfile,
  requestGuestPersistence,
  type Vault,
} from './vault'

function dayLabel(day: string) {
  return new Date(day + 'T00:00:00+08:00').toLocaleDateString('en-PH', {
    timeZone: 'Asia/Manila',
    dateStyle: 'medium',
  })
}
const symbols = [ShieldCheck, Plane, Smartphone, Heart, Gift, PiggyBank]
type Step = 'welcome' | 'setup' | 'jar' | 'home'
type Props = {
  brand: ReactNode
  art: ReactNode
  hidden: boolean
  toggle: () => void
  theme: string
  change: (v: string) => void
}

export function Welcome({ brand, art, hidden, toggle, theme, change }: Props) {
  const [accountOpen, showAccount] = useState(
    () => enabled && new URLSearchParams(location.search).has('code'),
  )
  const accountButton = enabled && <button onClick={() => showAccount(true)}>Account</button>
  useEffect(() => {
    function join() {
      if (!enabled || !/^#join=[A-Z0-9]{8}$/i.test(location.hash)) return
      sessionStorage.setItem('hulog.join', location.hash.slice(6))
      history.replaceState(null, '', location.pathname + location.search)
      showAccount(true)
    }
    join()
    window.addEventListener('hashchange', join)
    return () => window.removeEventListener('hashchange', join)
  }, [])
  const [entries, setEntries] = useState<Entry[]>([])
  const [withdraw, setWithdraw] = useState(false)
  const [dest, select] = useState<PersonalJar>()
  const balance = (j: PersonalJar) =>
    sumMinor([
      j.opening,
      ...entries
        .filter((e) => e.jarId === j.id)
        .reverse()
        .map((e) => (e.type === 'withdrawal' ? -1 : 1) * Number(e.amountMinor)),
    ])
  const [step, setStep] = useState<Step>('welcome')
  const [ctx, setCtx] = useState<Vault>()
  const [guest, setGuest] = useState<Guest>()
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const [choice, pick] = useState(5)
  const [name, rename] = useState('')
  const [persistent, persist] = useState(true)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    let ended = false
    let handle: Vault | undefined
    async function load() {
      const db = await openGuestVault()
      if (ended) {
        db.db.close()
        return
      }
      handle = db
      const existing = await readProfile(db)
      const rows = await readDrafts(db)
      if (!ended) setEntries(rows.sort((a, b) => Number(b.recordedAt) - Number(a.recordedAt)))
      if (ended) return
      if (existing) {
        setGuest(existing)
        setStep('home')
      }
      setCtx(db)
    }
    load().catch(() =>
      fail(
        'Could not open local storage. Check browser permissions and reload. Do not clear site data.',
      ),
    )
    return () => {
      ended = true
      handle?.db.close()
    }
  }, [])
  useEffect(() => {
    heading.current?.focus()
    window.scrollTo?.(0, 0)
  }, [step])
  function go(next: Step) {
    fail('')
    setStep(next)
    rename('')
    pick(5)
  }
  async function submit(data: FormData) {
    if (!ctx || busy) return
    const field = (key: string) => String(data.get(key) ?? '').trim()
    setBusy(true)
    fail('')
    try {
      let next: Guest
      if (step === 'setup') {
        if (!field('nickname')) {
          fail('Enter a nickname.')
          return
        }
        next = newProfile(field('nickname'))
        persist(await requestGuestPersistence())
      } else {
        if (!guest) return
        const jar = makeJar(
          name,
          field('goal'),
          field('opening'),
          field('opened'),
          field('deadline'),
        )
        next = { ...guest, jars: [...guest.jars, jar] }
        sumMinor(next.jars.map(balance))
      }
      await saveProfile(ctx, next)
      setGuest(next)
      go(step === 'setup' ? 'jar' : 'home')
    } catch (e) {
      fail(
        e instanceof Error && !(e instanceof DOMException)
          ? e.message
          : 'Could not save. Check available space and try again.',
      )
    } finally {
      setBusy(false)
    }
  }
  const alert = error && <p role="alert">{error}</p>
  if (!ctx)
    return (
      <main className="welcome">
        {brand}
        {alert || <p role="status">Opening Hulog…</p>}
      </main>
    )
  const archive = async (archived: boolean) => {
    if (!guest) return
    const current = await readDrafts(ctx)
    if (current.length !== entries.length) throw Error('Reload changes')
    const next = { ...guest, archived }
    await saveProfile(ctx, next)
    setGuest(next)
  }
  if (accountOpen)
    return (
      <Recovery
        source={guest && !guest.archived ? [...guest.jars, ...entries.slice().reverse()] : []}
        archive={() => archive(true)}
        back={() => showAccount(false)}
      />
    )
  if (guest?.archived)
    return (
      <main className="welcome">
        {brand}
        <h1>Guest copy archived</h1>
        {accountButton}
        <button
          onClick={() => archive(false).catch(() => fail('Could not restore. Reload and retry.'))}
        >
          Restore guest copy
        </button>
        {alert}
      </main>
    )
  if (step === 'welcome')
    return (
      <main className="welcome">
        {brand}
        {art}
        <h1>One hulog at a time.</h1>
        <p>Track your savings in Ipon Jars and see how close you are to each goal.</p>
        <button className="primary" onClick={() => go('setup')}>
          Get started
        </button>
        <small>Save on this device without an account</small>
        {accountButton}
      </main>
    )
  const show = (n: number) => (hidden ? '••••' : formatMinor(n))
  const warning = !persistent && (
    <p role="status">
      Your browser may remove local data when space runs low. Keep a separate record of your
      savings.
    </p>
  )
  if (step === 'home' && guest) {
    const total = sumMinor(guest.jars.map(balance))
    return (
      <main className="personal">
        <div className="tools">
          {brand}
          {accountButton}
          <select aria-label="Appearance" value={theme} onChange={(e) => change(e.target.value)}>
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
        <h1 ref={heading} tabIndex={-1}>
          Hi, {guest.nickname}
        </h1>
        {warning}
        <section className="fund">
          <div className="tools">
            <span>Personal balance</span>
            <button aria-label={hidden ? 'Show amounts' : 'Hide amounts'} onClick={toggle}>
              {hidden ? <EyeOff /> : <Eye />}
            </button>
          </div>
          <strong>{show(total)}</strong>
        </section>
        <div className="tools">
          <h2>Ipon Jars</h2>
          {guest.jars.length > 0 && (
            <button onClick={() => go('jar')}>
              <Plus size={18} />
              New jar
            </button>
          )}
        </div>
        {!guest.jars.length && (
          <>
            <p>Create your first jar to start recording savings.</p>
            <button className="primary" onClick={() => go('jar')}>
              Create a jar
            </button>
          </>
        )}
        <div className="jarList">
          {guest.jars.map((j) => {
            const Icon = symbols[templates.indexOf(j.name)] ?? PiggyBank
            return (
              <section className="personalJar" key={j.id}>
                <div className="tools">
                  <i>
                    <Icon aria-hidden />
                  </i>
                  <h2>{j.name}</h2>
                </div>
                <b>{show(balance(j))}</b>
                {j.goal > 0 ? (
                  <>
                    {!hidden && (
                      <progress
                        aria-label={j.name + ' progress'}
                        max={j.goal}
                        value={Math.min(j.goal, balance(j))}
                      />
                    )}
                    <small>Goal {show(j.goal)}</small>
                  </>
                ) : (
                  <small>Open-ended</small>
                )}
                {j.deadline && <small>Target date · {dayLabel(j.deadline)}</small>}
                <button
                  className="primary"
                  onClick={() => {
                    setWithdraw(false)
                    select(j)
                  }}
                >
                  Maghulog
                </button>
                <button
                  disabled={!balance(j)}
                  onClick={() => {
                    setWithdraw(true)
                    select(j)
                  }}
                >
                  Withdraw
                </button>
                <details>
                  <summary>Activity</summary>
                  {entries
                    .filter((e) => e.jarId === j.id)
                    .map((e) => (
                      <p key={e.id}>
                        {e.type === 'withdrawal' ? '−' : '+'}
                        {show(Number(e.amountMinor))}
                        <small>
                          {new Date(Number(e.effectiveAt)).toLocaleDateString('en-PH', {
                            timeZone: 'Asia/Manila',
                            dateStyle: 'medium',
                          })}
                        </small>
                        {e.note && <small>{e.note}</small>}
                        {e.reference && <small>Ref · {e.reference}</small>}
                      </p>
                    ))}
                  <p>
                    Opening balance · {show(j.opening)}
                    <small>{dayLabel(j.opened)}</small>
                  </p>
                </details>
              </section>
            )
          })}
        </div>
        {dest && (
          <Deposit
            ctx={ctx}
            guest={guest}
            jar={dest}
            entries={entries}
            withdraw={withdraw}
            total={withdraw ? balance(dest) : total}
            close={() => select(undefined)}
            onPresets={setGuest}
            onSave={(entry) => {
              setEntries([entry, ...entries])
              select(undefined)
            }}
          />
        )}
      </main>
    )
  }
  const setup = step === 'setup'
  return (
    <main className="personal narrow">
      <div className="tools">
        {brand}
        <button disabled={busy} onClick={() => go(setup ? 'welcome' : 'home')}>
          <ArrowLeft size={18} />
          {setup ? 'Back' : 'Skip for now'}
        </button>
      </div>
      <h1 ref={heading} tabIndex={-1}>
        {setup ? 'Set up your Personal space' : 'Create an Ipon Jar'}
      </h1>
      <form
        key={step}
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          void submit(new FormData(e.currentTarget))
        }}
      >
        {setup ? (
          <>
            <div className="localNote">
              <LockKeyhole aria-hidden size={22} />
              <div>
                <b>Saved on this device</b>
                <p>
                  Your records stay in this browser. Clearing site data or losing this device can
                  erase them permanently.
                </p>
              </div>
            </div>
            <label>
              Nickname
              <input
                name="nickname"
                required
                maxLength={36}
                placeholder="What should we call you?"
              />
            </label>
          </>
        ) : (
          <>
            {warning}
            <div className="options">
              {templates.map((t, i) => {
                const Icon = symbols[i]!
                return (
                  <button
                    type="button"
                    key={t}
                    aria-pressed={choice === i}
                    onClick={() => {
                      pick(i)
                      rename(i === 5 ? '' : t)
                    }}
                  >
                    <Icon aria-hidden size={20} />
                    {t}
                  </button>
                )
              })}
            </div>
            <label>
              Jar name
              <input
                required
                maxLength={48}
                value={name}
                onChange={(e) => rename(e.target.value)}
                placeholder="My savings"
              />
            </label>
            <label>
              Goal in pesos (optional)
              <input
                name="goal"
                inputMode="decimal"
                placeholder="Leave blank for an open-ended jar"
              />
            </label>
            <label>
              Opening balance in pesos (optional)
              <input name="opening" inputMode="decimal" placeholder="0.00" />
            </label>
            <div className="dates">
              <label>
                Opening date
                <input type="date" required name="opened" max={today()} defaultValue={today()} />
              </label>
              <label>
                Deadline (optional)
                <input type="date" name="deadline" />
              </label>
            </div>
          </>
        )}
        {alert}
        <button className="primary" disabled={busy}>
          {busy ? 'Saving…' : setup ? 'Continue' : 'Create jar'}
        </button>
      </form>
    </main>
  )
}
