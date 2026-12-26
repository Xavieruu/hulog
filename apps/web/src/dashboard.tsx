'use client'
import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Entry } from '../../../contracts/models'
import { formatMinor } from '../../../packages/core/src/money'
import { calendar, custom, localDay, manila, shift } from '../../../packages/core/src/period'
import { summarize } from '../../../packages/core/src/report'
import type { PersonalJar } from './guest'

export const cash = (n: number) => (n < 0 ? '−' : '') + formatMinor(Math.abs(n))
export function opening(j: PersonalJar): Entry {
  return {
    id: j.id,
    jarId: j.id,
    type: 'opening',
    amountMinor: String(j.opening),
    recordedAt: j.opened + 'T00:00:00+08:00',
    effectiveAt: j.opened + 'T00:00:00+08:00',
    recorderId: 'guest',
    revision: 1,
    status: 'POSTED',
  }
}
const palette = ['#b53771', '#336ca6', '#248673', '#c37a27', '#7757b2']
type Props = { entries: Entry[]; actor?: string; label?: (id: string) => string }
export function Stats({ entries, actor, label }: Props) {
  const [zone, setZone] = useState(manila),
    [week, setWeek] = useState(1)
  const today = localDay(Date.now(), zone)
  const [kind, setKind] = useState('month'),
    [anchor, setAnchor] = useState(''),
    [chart, setChart] = useState('Deposits')
  const [from, setFrom] = useState(today.slice(0, 8) + '01'),
    [last, setLast] = useState(today)
  const invalid =
    kind === 'custom' &&
    (!from ||
      !last ||
      from > last ||
      from.length !== 10 ||
      last.length !== 10 ||
      from < '1900-01-01' ||
      last > '2100-12-31')
  const range =
    kind === 'custom' && !invalid
      ? custom(from, last)
      : calendar(anchor || today, invalid ? 'month' : kind, week)
  const r = summarize(entries, { ...range, zone, local: !actor })
  const points = [...r.buckets].filter(([date, p]) => date <= today || p.gross || p.out),
    members = [...r.members]
  const series = points.map(([, p]) => (chart === 'Balance' ? p.balance : p.gross))
  const peak = Math.max(1, ...series)
  const coords = series.map((v, i) => [
    8 + (i * 304) / Math.max(1, series.length - 1),
    111 - (v * 100) / peak,
  ])
  const change = () => {
    if (kind === 'all' || kind === 'custom') return null
    const prev = calendar(shift(range.from, -1), kind, week)
    const elapsed = Math.floor((Date.parse(today) - Date.parse(range.from)) / 86400000) + 1
    const limit = shift(prev.from, Math.max(1, elapsed))
    const past = summarize(entries, {
      ...prev,
      to: today < range.to && limit < prev.to ? limit : prev.to,
      zone,
      local: !actor,
    })
    return (
      <small>
        {cash(r.gross - past.gross)} vs previous {kind}
        {today < range.to ? ' to date' : ''} in deposits
      </small>
    )
  }
  let angle = 0
  const stops = members
    .map(([id], i) => {
      const start = angle
      angle += r.shares.get(id) ?? 0
      return palette[i % palette.length] + ' ' + start + '% ' + angle + '%'
    })
    .join(',')
  return (
    <section className="report">
      <div className="tools">
        <h2>Stats</h2>
        <select
          aria-label="Reporting period"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value)
            setAnchor('')
          }}
        >
          {['day', 'week', 'month', 'year', 'all', 'custom'].map((k) => (
            <option key={k} value={k}>
              {k === 'all' ? 'All time' : k[0]!.toUpperCase() + k.slice(1)}
            </option>
          ))}
        </select>
        {actor ? (
          <small>{zone}</small>
        ) : (
          <select
            aria-label="Timezone"
            value={zone}
            onChange={(e) => {
              setZone(e.target.value)
              setAnchor('')
            }}
          >
            {[
              manila,
              'UTC',
              'America/New_York',
              'Europe/London',
              'Asia/Tokyo',
              'Australia/Sydney',
            ].map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        )}
        {kind === 'week' && (
          <select
            aria-label="Week starts"
            value={week}
            onChange={(e) => setWeek(Number(e.target.value))}
          >
            <option value={1}>Monday</option>
            <option value={0}>Sunday</option>
          </select>
        )}
      </div>
      {kind === 'custom' ? (
        <div className="dates">
          <label>
            From
            <input
              type="date"
              min="1900-01-01"
              max="2100-12-31"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            Through
            <input
              type="date"
              min="1900-01-01"
              max="2100-12-31"
              value={last}
              onChange={(e) => setLast(e.target.value)}
            />
          </label>
        </div>
      ) : (
        kind !== 'all' && (
          <div className="tools">
            <button aria-label="Earlier period" onClick={() => setAnchor(shift(range.from, -1))}>
              <ChevronLeft />
            </button>
            <strong>
              {kind === 'year'
                ? range.from.slice(0, 4)
                : kind === 'month'
                  ? new Date(range.from + 'T00:00:00Z').toLocaleDateString('en-PH', {
                      month: 'long',
                      year: 'numeric',
                      timeZone: 'UTC',
                    })
                  : kind === 'day'
                    ? range.from
                    : range.from + ' – ' + shift(range.to, -1)}
            </strong>
            <button
              aria-label="Later period"
              disabled={range.to > today}
              onClick={() => setAnchor(range.to)}
            >
              <ChevronRight />
            </button>
          </div>
        )
      )}
      {invalid ? (
        <p role="alert">Choose a valid date range.</p>
      ) : (
        <>
          <dl>
            {Object.entries({
              'Gross deposits': cash(r.gross),
              Withdrawals: cash(r.out),
              'Net flow': cash(r.net),
              'Deposit count': r.count,
              Average: cash(r.average),
              Largest: cash(r.largest),
              'Active days': r.days,
              ...(actor ? { 'My gross contributions': cash(r.members.get(actor) ?? 0) } : {}),
            }).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {change()}
          <div className="tools">
            {['Deposits', 'Balance', ...(actor ? ['Members'] : [])].map((c) => (
              <button key={c} aria-pressed={chart === c} onClick={() => setChart(c)}>
                {c}
              </button>
            ))}
          </div>
          {chart === 'Members' ? (
            <>
              {!r.gross ? (
                <p>No contributions in this period.</p>
              ) : (
                <>
                  <div
                    className="ring"
                    aria-hidden
                    style={{ background: 'conic-gradient(' + stops + ')' }}
                  />
                  <p>Share of gross deposits</p>
                  {members.map(([id, amount], i) => (
                    <div className="tools" key={id}>
                      <span>
                        <i style={{ background: palette[i % palette.length] }} />
                        {label?.(id)}
                      </span>
                      <strong>
                        {cash(amount)} · {r.shares.get(id)?.toFixed(1)}%
                      </strong>
                    </div>
                  ))}
                </>
              )}
            </>
          ) : !points.length ? (
            <p>No entries yet.</p>
          ) : (
            <>
              <svg
                role="img"
                aria-label={chart + ' by period. Exact values below.'}
                viewBox="0 0 320 120"
              >
                {chart === 'Balance' && (
                  <polyline
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    points={coords.map((c) => c.join(',')).join(' ')}
                  />
                )}
                {series.map((v, i) => {
                  const [x, y] = coords[i]!
                  const title = (
                    <title>
                      {points[i]![0]} · {cash(v)}
                    </title>
                  )
                  return chart === 'Balance' ? (
                    <circle key={i} cx={series.length === 1 ? 160 : x} cy={y} r="3">
                      {title}
                    </circle>
                  ) : (
                    <rect
                      key={i}
                      x={(i * 320) / series.length + 32 / series.length}
                      y={y}
                      rx="2"
                      width={256 / series.length}
                      height={111 - y!}
                    >
                      {title}
                    </rect>
                  )
                })}
              </svg>
              <div className="tools">
                <small>{points[0]![0]}</small>
                <small>{points.at(-1)![0]}</small>
              </div>
              <details>
                <summary>Exact values</summary>
                {points.map(([k, p]) => (
                  <p key={k}>
                    {k} · {cash(p.gross)} in · {cash(p.out)} out · {cash(p.balance)} balance
                  </p>
                ))}
              </details>
            </>
          )}
        </>
      )}
    </section>
  )
}

export function Dashboard({
  entries,
  jars,
  hidden,
  open,
}: {
  entries: Entry[]
  jars: PersonalJar[]
  hidden: boolean
  open: (j: PersonalJar) => void
}) {
  const [all, expand] = useState(false)
  const month = calendar(localDay(Date.now()), 'month')
  const report = summarize(entries, { ...month, local: true })
  return (
    <>
      {!hidden && <p>Net flow this month · {cash(report.net)}</p>}
      <div className="tools">
        {jars.slice(0, 3).map((j, i) => (
          <button key={j.id} className={i === 0 ? 'primary' : ''} onClick={() => open(j)}>
            {i === 0 ? 'Maghulog' : j.name}
          </button>
        ))}
      </div>
      {jars[0] && <small>Preferred jar · {jars[0].name}</small>}
      {entries.length > 0 && (
        <section className="recent">
          <div className="tools">
            <h2>Recent activity</h2>
            {entries.length > 5 && (
              <button onClick={() => expand(!all)}>{all ? 'Show less' : 'See all'}</button>
            )}
          </div>
          {entries.slice(0, all ? entries.length : 5).map((e) => (
            <div className="tools" key={e.id}>
              <span>
                {jars.find((j) => j.id === e.jarId)?.name ?? 'Archived jar'} ·{' '}
                {localDay(e.recordedAt)}
              </span>
              <strong>
                {hidden ? '••••' : cash(Number(e.amountMinor) * (e.type === 'withdrawal' ? -1 : 1))}
              </strong>
            </div>
          ))}
        </section>
      )}
    </>
  )
}
