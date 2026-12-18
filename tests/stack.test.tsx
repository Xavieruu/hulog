// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'
import { test, expect, vi } from 'vitest'
import { render, fireEvent, screen, waitFor, cleanup } from '@testing-library/react'
import { Deposit } from '../apps/web/src/deposit'
import { openGuestVault, readDrafts, saveProfile } from '../apps/web/src/vault'
import { newProfile, makeJar } from '../apps/web/src/guest'

test('stack', async () => {
  vi.stubGlobal('crypto', webcrypto)
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  const ctx = await openGuestVault()
  const guest = newProfile('Ana')
  const jar = makeJar('Trip', '', '200', '2026-01-01', '')
  guest.jars.push(jar)
  await saveProfile(ctx, guest)
  const done = vi.fn()
  render(
    <Deposit
      ctx={ctx}
      guest={guest}
      jar={jar}
      entries={[]}
      total={20000}
      onSave={done}
      onPresets={() => {}}
      close={() => {}}
    />,
  )
  const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  tap('₱20')
  tap('Undo')
  tap('₱50')
  tap('Reset')
  for (const name of ['₱100', '₱100', '₱100', '₱50', '₱50']) tap(name)
  const confirm = screen.getByText('Confirm ₱400')
  fireEvent.click(confirm)
  fireEvent.click(confirm)
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1))
  cleanup()
  ctx.db.close()
  const next = await openGuestVault()
  const rows = await readDrafts(next)
  expect([rows[0]?.amountMinor, rows.length, jar.opening + Number(rows[0]?.amountMinor)]).toEqual([
    '40000',
    1,
    60000,
  ])
  next.db.close()
  vi.unstubAllGlobals()
})
