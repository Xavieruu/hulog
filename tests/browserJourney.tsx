// Test-only entry bundled into an isolated Playwright context.
import { createRoot } from 'react-dom/client'
import { Client, enroll, unlock, type Account } from '../apps/web/src/deviceKeys'
import { openGuestVault, readProfile, readDrafts } from '../apps/web/src/vault'
import { Migration } from '../apps/web/src/migration'
export async function mount(f: { api: string; uid: string; token: string; code: string }) {
  const client = new Client(f.uid, async () => f.token, f.api)
  const account = await client.call<Account>('/v1/accounts/me')
  const secrets = await unlock(f.uid, f.code, account.recoveryBox)
  if (!secrets) throw Error('Fixture recovery failed')
  const device = await enroll(client, secrets, f.code, account)
  const vault = await openGuestVault()
  const profile = await readProfile(vault),
    entries = await readDrafts(vault)
  vault.db.close()
  if (!profile || entries.length !== 1 || entries[0]?.amountMinor !== '50000')
    throw Error('Missing offline deposit')
  const host = document.createElement('div')
  document.body.append(host)
  createRoot(host).render(
    <Migration
      active={{ client, device, secrets }}
      source={[...profile.jars, ...entries]}
      archive={async () => {}}
    />,
  )
}
