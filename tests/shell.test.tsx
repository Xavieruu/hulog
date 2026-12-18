// @vitest-environment jsdom
import { afterEach, expect, test } from 'vitest'
import {
  render,
  cleanup,
  screen,
  fireEvent,
  within,
} from '@testing-library/react'
import { Shell } from '../apps/web/src/shell'
// jsdom lacks native dialog visibility methods.
HTMLDialogElement.prototype.showModal ??= function () {
  this.open = true
}
HTMLDialogElement.prototype.close ??= function () {
  this.open = false
}
afterEach(() => {
  cleanup()
  localStorage.clear()
})
const home = { route: 'home', preview: true }
async function run(_name: 'shell') {
  render(<Shell ctx={home} />)
  return within(await screen.findByRole('navigation'))
    .getAllByRole('button')
    .slice(0, 4)
    .map((b) => b.textContent)
}
test('shell', async () =>
  expect(await run('shell')).toEqual(['Home', 'Spaces', 'Stats', 'Me']))
test.each([
  { ...home, preview: false },
  { ...home, route: 'jar/unknown' },
])('guards %o', async (ctx) => {
  render(<Shell ctx={ctx} />)
  expect(await screen.findByText('Preview unavailable')).toBeTruthy()
  expect(screen.queryByText('Personal balance')).toBeNull()
})
const tap = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }))
test('stack, confirm, restore focus and update balance', async () => {
  render(<Shell ctx={home} />)
  await screen.findByText('Personal balance')
  tap('Maghulog')
  tap('₱500')
  tap('₱100')
  tap('Confirm ₱600')
  expect(screen.getByText('₱25,100')).toBeTruthy()
  expect(document.activeElement?.textContent).toBe('Maghulog')
  tap('Hide amounts')
  expect(screen.queryByText('₱25,100')).toBeNull()
})
test('welcome and theme override', async () => {
  render(<Shell ctx={{ ...home, route: '' }} />)
  fireEvent.click(await screen.findByText('Get started'))
  tap('Me')
  tap('Dark')
  expect(localStorage.getItem('theme')).toBe('dark')
})
