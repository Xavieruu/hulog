// @vitest-environment jsdom
import { project as shared } from '../apps/web/src/shared'
import { test, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { History } from '../apps/web/src/history'
import rows from '../contracts/ledger.json'
import { project, type Row } from '../packages/core/src/ledger'
afterEach(cleanup)
const props = {
  ledger: project(rows.slice(0, 5)),
  actor: 'o',
  role: 'owner',
  label: (s: string) => s,
  online: true,
  managers: 2,
  send: vi.fn(),
  discard: vi.fn(),
}
test('conflict', () => {
  render(<History {...props} conflict={rows[5]!.data} />)
  expect(screen.getAllByText(/^(ORIGINAL|LOCAL|REMOTE)$/).map((e) => e.textContent)).toEqual([
    'ORIGINAL',
    'LOCAL',
    'REMOTE',
  ])
  expect(props.send).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Apply local edit'))
  expect(props.send).toHaveBeenCalledWith(
    expect.objectContaining({ previous: '2', amount: '85000' }),
    true,
  )
})
test('offline, denied and filtered history', () => {
  render(<History {...props} actor="other" role="member" online={false} />)
  expect(screen.getByText(/Offline/)).toBeTruthy()
  expect(screen.queryByText('Correct')).toBeNull()
  fireEvent.change(screen.getByLabelText('Search history'), { target: { value: 'Tickets' } })
  expect(screen.queryByText(/₱900/)).toBeNull()
  expect(screen.getByText(/₱800/)).toBeTruthy()
})
test('approval and reapproval do not debit pending changes', () => {
  const event = (kind: string, seq: number, actor = 'a', target = 'trip'): Row => ({
    id: String(seq),
    seq,
    actor,
    role: 'admin',
    policy: 1,
    data: { kind, at: String(seq * 100), jar: 'j', target },
  })
  const events: Row[] = [rows[0]!, event('dual', 2), { ...rows[1]!, seq: 3, policy: 1 }]
  expect(project(events).total).toBe(100000)
  expect(project([...events, event('approve', 4, 'o')]).error).toBe('DENIED')
  expect(project([...events, { ...event('approve', 4), policy: 2 }]).error).toBe('STALE')
  events.push(event('approve', 4), {
    ...rows[4]!,
    policy: 1,
    data: { ...rows[4]!.data, target: 'trip', amount: '60000' },
  })
  expect(project(events).total).toBe(20000)
  expect(project([...events, event('approve', 6, 'o', 'fix')]).total).toBe(40000)
})

test('shared jar balances and approval queue use the accepted revisions', () => {
  const events = [
    { id: 'j', seq: 0, actor: 'o', role: 'owner', data: { kind: 'jar', name: 'Trip' } },
    ...rows,
  ]
  const jar = shared(events, [{ id: 'm', joinedSeq: '0' }]).jars[0]!
  expect(jar.total).toBe(60000)
  expect(jar.ledger.versions.get('later')).toHaveLength(3)
  expect(jar.ledger.errors.race).toBe('CONFLICT')
})
test('history expands in stable sequence order and activity stays separate', () => {
  const events = Array.from({ length: 11 }, (_, i) => ({
    ...rows[0]!,
    id: String(i),
    seq: i + 1,
    data: { ...rows[0]!.data, amount: String((i + 1) * 100) },
  }))
  render(<History {...props} ledger={project(events)} />)
  expect(screen.getAllByText(/^deposit ·/)).toHaveLength(10)
  fireEvent.click(screen.getByText('Show more'))
  expect(screen.getAllByText(/^deposit ·/)).toHaveLength(11)
  expect(screen.getByText('Activity (0)')).toBeTruthy()
})
test('void and restore cannot misrepresent the amount', () => {
  for (const i of [6, 7]) {
    const row = rows[i]!
    const ledger = project([...rows.slice(0, i), { ...row, data: { ...row.data, amount: '1' } }])
    expect(ledger.errors[row.id]).toBe('INVALID_EVENT')
  }
})
