// @vitest-environment jsdom
import { render, fireEvent, screen, cleanup } from '@testing-library/react'
import { test, expect, vi, afterEach } from 'vitest'
import { Dashboard, Stats } from '../apps/web/src/dashboard'
import { project } from '../packages/core/src/ledger'
import rows from '../contracts/gross.json'
afterEach(cleanup)
test('home', () => {
  const entries = project(rows).value
  const jars = Array.from({ length: 4 }, (_, i) => ({
    id: String(i),
    goal: 0,
    opening: 0,
    opened: '2026-01-01',
    deadline: '',
    name: 'Jar ' + i,
  }))
  const open = vi.fn()
  const { container } = render(
    <Dashboard
      entries={[...entries, ...entries.map((e) => ({ ...e, id: 'x' + e.id }))]}
      jars={jars}
      hidden={false}
      open={open}
    />,
  )
  expect([
    container.querySelectorAll(':scope > .tools button').length,
    container.querySelectorAll('.recent strong').length,
    container.querySelectorAll('.primary').length,
  ]).toEqual([3, 5, 1])
  fireEvent.click(screen.getByText('Maghulog'))
  expect(open).toHaveBeenCalledWith(jars[0])
  fireEvent.click(screen.getByText('See all'))
  expect(container.querySelectorAll('.recent strong')).toHaveLength(6)
})
test('gross shares and exact chart values', () => {
  render(<Stats entries={project(rows).value} actor="former" label={(id) => id} />)
  fireEvent.change(screen.getByLabelText('Reporting period'), { target: { value: 'all' } })
  fireEvent.click(screen.getByText('Balance'))
  expect(screen.getByText(/₱7,000 balance/)).toBeTruthy()
  fireEvent.click(screen.getByText('Members'))
  expect(screen.getByText('₱6,000 · 60.0%')).toBeTruthy()
})
