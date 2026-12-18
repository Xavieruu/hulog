'use client'
import { Welcome } from './welcome'
import { useEffect, useState, useRef, type CSSProperties } from 'react'
import {
  House,
  Layers,
  ChartNoAxesColumn,
  UserRound,
  PanelLeft,
  Eye,
  EyeOff,
  Plus,
  ShieldCheck,
  Plane,
  ArrowUpRight,
  ArrowLeft,
  ChevronRight,
  X,
  Undo2,
} from 'lucide-react'
import { formatMinor, isLarge } from '../../../packages/core/src/money'
import { tokens } from './tokens'

export type Context = { route: string; preview: boolean }
const tabs = ['Home', 'Spaces', 'Stats', 'Me']
const icons = [House, Layers, ChartNoAxesColumn, UserRound]
const jars =
  process.env.NODE_ENV === 'production'
    ? []
    : [
        {
          id: 'jar/emergency',
          name: 'Emergency fund',
          goal: 25000,
          icon: ShieldCheck,
        },
        { id: 'jar/travel', name: 'Japan trip', goal: 20000, icon: Plane },
      ]
const routes = [
  '',
  'welcome',
  'activity',
  ...tabs.map((t) => t.toLowerCase()),
  ...jars.map((j) => j.id),
]
const cash = (n: number) => formatMinor(n * 100)
function Brand() {
  return (
    <div className="brand">
      <i>H</i>Hulog
    </div>
  )
}
function Artwork() {
  return (
    <svg
      className="art"
      aria-hidden
      viewBox="0 0 220 200"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M38 184h144M66 86v11q-12 6-12 22v44q0 21 21 21h70q21 0 21-21v-44q0-16-12-22V86"
        fill="var(--soft)"
      />
      <rect x="61" y="74" width="98" height="12" rx="6" fill="var(--surface)" />
      <path d="M87 74h46M67 141v-20q0-9 7-13M31 95v18m-9-9h18m144-62v22m-11-11h22M71 35l-9-7m86 9 9-7M80 54l-8-2m68 2 8-2" />
      <g transform="rotate(-14 110 35)">
        <circle cx="110" cy="35" r="24" fill="var(--primary)" />
        <path
          d="M102 24v22m16-22v22m-16-11h16"
          stroke="var(--onPrimary)"
          strokeWidth="5"
        />
      </g>
      <g fill="var(--surface)">
        <circle cx="94" cy="159" r="16" />
        <circle cx="127" cy="159" r="16" />
        <circle cx="111" cy="131" r="16" />
      </g>
    </svg>
  )
}
export function Shell({ ctx }: { ctx: Context }) {
  const [theme, setTheme] = useState('system')
  const [dark, setDark] = useState(false)
  const [ready, setReady] = useState(false)
  const [hidden, hide] = useState(false)
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        console.warn('Offline shell unavailable')
      })
    }
    const query = window.matchMedia?.('(prefers-color-scheme: dark)')
    const update = () => setDark(!!query?.matches)
    update()
    query?.addEventListener('change', update)
    try {
      setTheme(localStorage.getItem('theme') || 'system')
      hide(localStorage.getItem('hidden') === 'true')
    } catch {}
    setReady(true)
    return () => query?.removeEventListener('change', update)
  }, [])
  const mode =
    theme === 'dark' || (theme === 'system' && dark) ? 'dark' : 'light'
  const style = Object.fromEntries(
    [...Object.entries(tokens[mode]), ...Object.entries(tokens.size)].map(
      ([k, v]) => ['--' + k, typeof v === 'number' ? v / 16 + 'rem' : v],
    ),
  ) as CSSProperties
  function save(key: string, value: string) {
    try {
      localStorage.setItem(key, value)
    } catch {}
  }
  return (
    <div className="shell" style={{ ...style, colorScheme: mode }}>
      {ready &&
        (ctx.route === '' || ctx.route === 'welcome' ? (
          <Welcome
            brand={<Brand />}
            art={<Artwork />}
            hidden={hidden}
            toggle={() => {
              hide(!hidden)
              save('hidden', String(!hidden))
            }}
            theme={theme}
            change={(v) => {
              setTheme(v)
              save('theme', v)
            }}
          />
        ) : process.env.NODE_ENV !== 'production' &&
          ctx.preview &&
          routes.includes(ctx.route) ? (
          <Preview
            key={ctx.route}
            route={ctx.route}
            theme={theme}
            change={(v) => {
              setTheme(v)
              save('theme', v)
            }}
            hidden={hidden}
            toggle={() => {
              hide(!hidden)
              save('hidden', String(!hidden))
            }}
          />
        ) : (
          <main className="welcome">
            <Brand />
            <h1>Preview unavailable</h1>
          </main>
        ))}
    </div>
  )
}
function Preview({
  route,
  theme,
  change,
  hidden,
  toggle,
}: {
  route: string
  theme: string
  change: (v: string) => void
  hidden: boolean
  toggle: () => void
}) {
  const [page, setPage] = useState(route)
  const [collapsed, collapse] = useState(false)
  const [balances, setBalances] = useState([16500, 8000])
  const [entries, setEntries] = useState([
    [0, 500, 'Dec 16'],
    [1, 1000, 'Dec 14'],
    [0, 200, 'Dec 12'],
    [1, 500, 'Dec 10'],
  ] as [number, number, string][])
  const [stack, setStack] = useState<number[]>([])
  const [dest, select] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const index = jars.findIndex((j) => j.id === page)
  const home = page === 'home'
  const sum = stack.reduce((a, b) => a + b, 0)
  const show = (n: number) => (hidden ? '••••' : cash(n))
  const added = entries
    .filter(([i]) => index < 0 || i === index)
    .reduce((n, [, v]) => n + v, 0)
  function go(p: string) {
    setPage(p)
    requestAnimationFrame(() => {
      heading.current?.focus()
      document.documentElement.scrollTop = 0
    })
  }
  function close() {
    dialog.current?.close()
    trigger.current?.focus()
  }
  function confirm() {
    if (!sum || !dialog.current?.open) return
    setBalances((b) => b.map((v, i) => (i === dest ? v + sum : v)))
    setEntries([[dest, sum, 'Just now'], ...entries])
    close()
  }
  const title =
    jars[index]?.name ??
    tabs.find((t) => t.toLowerCase() === page) ??
    'All activity'
  return (
    <div className={'frame ' + (collapsed ? 'compact' : '')}>
      <aside>
        <div className="row">
          <Brand />
          <button
            className="collapse"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => collapse(!collapsed)}
          >
            <PanelLeft />
          </button>
        </div>
        <nav aria-label="Main">
          {tabs.map((label, i) => {
            const Icon = icons[i]!
            const path = label.toLowerCase()
            return (
              <button
                key={path}
                aria-label={label}
                aria-current={page === path ? 'page' : undefined}
                onClick={() => go(path)}
              >
                <Icon />
                <span>{label}</span>
              </button>
            )
          })}
        </nav>
        <section>
          <small>Pinned jars</small>
          {jars.map((j) => (
            <button
              key={j.id}
              aria-current={j.id === page ? 'page' : undefined}
              onClick={() => go(j.id)}
            >
              <j.icon />
              {j.name}
            </button>
          ))}
        </section>
      </aside>
      <main>
        <header className="row">
          <Brand />
          <small>Preview</small>
          <button
            className="avatar"
            aria-label="AM, my preferences"
            onClick={() => go('me')}
          >
            AM
          </button>
        </header>
        <div className="title">
          {(index >= 0 || page === 'activity') && (
            <button aria-label="Back to Home" onClick={() => go('home')}>
              <ArrowLeft />
            </button>
          )}
          <h1 tabIndex={-1} ref={heading}>
            {title}
          </h1>
        </div>
        {(home || index >= 0) && (
          <section className="balance panel">
            <div>
              <div className="eye">
                <span>{home ? 'Personal balance' : 'Jar balance'}</span>
                <button
                  aria-label={hidden ? 'Show amounts' : 'Hide amounts'}
                  onClick={toggle}
                >
                  {hidden ? <EyeOff /> : <Eye />}
                </button>
              </div>
              <strong aria-live="polite">
                {show(balances[index] ?? balances[0]! + balances[1]!)}
              </strong>
              <div className="delta">
                <ArrowUpRight />
                {show(added)} <span>this month</span>
              </div>
            </div>
            <button
              ref={trigger}
              className="primary"
              onClick={() => {
                select(Math.max(0, index))
                setStack([])
                dialog.current?.showModal()
              }}
            >
              <Plus />
              Maghulog
            </button>
          </section>
        )}
        {index >= 0 && (
          <p>
            Goal {show(jars[index]!.goal)} ·{' '}
            {show(Math.max(0, jars[index]!.goal - balances[index]!))} remaining
          </p>
        )}
        {(home || page === 'spaces') && (
          <>
            <h2>{home ? 'Pinned jars' : 'Personal'}</h2>
            <div className="jars">
              {jars.map(({ id, name, goal, icon: Icon }, i) => {
                const percent = Math.floor((balances[i]! / goal) * 100)
                return (
                  <button className="jar panel" key={id} onClick={() => go(id)}>
                    <span className="row">
                      <i>
                        <Icon />
                      </i>
                      {name}
                      <ChevronRight />
                    </span>
                    <span className="row">
                      <b>{show(balances[i]!)}</b>
                      <small>of {show(goal)}</small>
                      <small>{hidden ? '' : percent + '%'}</small>
                    </span>
                    <span className="track">
                      <span
                        style={{
                          width: hidden ? '0%' : Math.min(percent, 100) + '%',
                        }}
                      />
                    </span>
                  </button>
                )
              })}
            </div>
          </>
        )}
        {page === 'stats' && <p>Added this month · {show(added)}</p>}
        {page === 'me' && (
          <>
            <h2>Appearance</h2>
            <div className="choices">
              {['System', 'Light', 'Dark'].map((t) => (
                <button
                  key={t}
                  aria-pressed={theme === t.toLowerCase()}
                  onClick={() => change(t.toLowerCase())}
                >
                  {t}
                </button>
              ))}
            </div>
            <button onClick={() => go('welcome')}>Back to welcome</button>
          </>
        )}
        {(home || index >= 0 || page === 'activity') && (
          <>
            {page !== 'activity' && (
              <div className="row">
                <h2>Recent activity</h2>
                {home && (
                  <button className="link" onClick={() => go('activity')}>
                    See all
                    <ChevronRight />
                  </button>
                )}
              </div>
            )}
            <ul className="panel">
              {entries
                .filter(([i]) => index < 0 || index === i)
                .slice(0, home ? 3 : undefined)
                .map(([i, value, date], k) => (
                  <li key={k} className="row">
                    <i>
                      <Plus />
                    </i>
                    <div>
                      {jars[i]!.name}
                      <small>Alex · {date}</small>
                    </div>
                    <b>+{show(value)}</b>
                  </li>
                ))}
            </ul>
          </>
        )}
      </main>
      <dialog
        aria-labelledby="deposit"
        ref={dialog}
        onCancel={() => trigger.current?.focus()}
      >
        <div className="row">
          <h2 id="deposit">Maghulog</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        <label>
          Ipon Jar
          <select
            disabled={index >= 0}
            value={dest}
            onChange={(e) => select(Number(e.target.value))}
          >
            {jars.map((j, i) => (
              <option key={i} value={i}>
                {j.name}
              </option>
            ))}
          </select>
        </label>
        <strong aria-live="polite">{cash(sum)}</strong>
        {isLarge(sum * 100) && (
          <p role="status">
            Large contribution. Check the amount before confirming.
          </p>
        )}
        <div className="choices">
          {[20, 50, 100, 200, 500, 1000].map((v) => (
            <button key={v} onClick={() => setStack([...stack, v])}>
              {cash(v)}
            </button>
          ))}
        </div>
        <div className="row">
          <button disabled={!sum} onClick={() => setStack(stack.slice(0, -1))}>
            <Undo2 />
            Undo
          </button>
          <button disabled={!sum} onClick={() => setStack([])}>
            Reset
          </button>
        </div>
        <button className="primary" disabled={!sum} onClick={confirm}>
          Confirm {cash(sum)}
        </button>
        <small>Sample data only. No money moves.</small>
      </dialog>
    </div>
  )
}
