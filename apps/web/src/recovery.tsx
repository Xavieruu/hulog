'use client'
import { safeExit, download } from './settings'
import { Migration, type Source } from './migration'
import { Spaces } from './spaces'
import { useEffect, useState } from 'react'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import {
  ApiError,
  Client,
  createCode,
  createSecrets,
  rotateSecrets,
  enroll,
  unlock,
  wrap,
  type Account,
  type Device,
  type DeviceInfo,
} from './deviceKeys'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const api = process.env.NEXT_PUBLIC_HULOG_API
export const enabled = Boolean(url && publishable && api)
let auth: SupabaseClient | undefined
export type Unlocked = { client: Client; device: Device; secrets: Uint8Array }
export function Recovery({ back, ...source }: { back: () => void } & Source) {
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [client, setClient] = useState<Client>()
  const [account, setAccount] = useState<Account>()
  const [code, setCode] = useState('')
  const [input, setInput] = useState('')
  const [active, setActive] = useState<Unlocked>()
  const [devices, list] = useState<DeviceInfo[]>([])
  const [revoking, setRevoking] = useState<string>()
  function lock() {
    setRevoking(undefined)
    active?.secrets.fill(0)
    setActive(undefined)
    setCode('')
    setInput('')
    list([])
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true)
    fail('')
    try {
      await fn()
    } catch (e) {
      fail(
        e instanceof ApiError && [401, 403].includes(e.status)
          ? 'Sign out and sign in again to verify this device.'
          : e instanceof Error && e.message === 'BAD_KEY'
            ? 'Check the recovery key. Your records are unchanged.'
            : 'Could not complete this step. Check the code and connection, then retry.',
      )
    } finally {
      setBusy(false)
    }
  }
  async function load() {
    const session = (await auth!.auth.getSession()).data.session
    if (!session) return
    const c = new Client(
      session.user.id,
      async () => {
        const current = (await auth!.auth.getSession()).data.session
        if (current?.user.id !== session.user.id) throw new ApiError(401)
        return current.access_token
      },
      api!,
    )
    setClient(c)
    try {
      setAccount(await c.call<Account>('/v1/accounts/me'))
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e
      setAccount(undefined)
      setCode(await createCode())
    }
  }
  useEffect(() => {
    auth ??= createClient(url!, publishable!, {
      auth: { flowType: 'pkce', storageKey: 'hulog.session' },
    })
    void run(load)
    const { data } = auth.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setActive(undefined)
        setClient(undefined)
        setAccount(undefined)
        setInput('')
        setCode('')
      }
    })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (!active) return
    let timer: ReturnType<typeof setTimeout>
    const reset = () => {
      clearTimeout(timer)
      timer = setTimeout(lock, 300000)
    }
    reset()
    window.addEventListener('pointerdown', reset)
    window.addEventListener('keydown', reset)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pointerdown', reset)
      window.removeEventListener('keydown', reset)
      active.secrets.fill(0)
    }
  }, [active])
  async function submit() {
    if (!client) {
      if (!sent) {
        const { error } = await auth!.auth.signInWithOtp({ email: email.trim() })
        if (error) throw error
        setSent(true)
        return
      }
      const { error } = await auth!.auth.verifyOtp({
        email: email.trim(),
        token: otp.trim(),
        type: 'email',
      })
      if (error) throw error
      setOtp('')
      await load()
      return
    }
    if (!code && !account) {
      await load()
      return
    }
    if (code && input.trim() !== code) throw Error('BAD_KEY')
    if (active && account) {
      if (revoking) {
        const next = rotateSecrets(active.secrets)
        try {
          await client.call(
            '/v1/devices/' + revoking,
            'DELETE',
            { version: account.version, recoveryBox: await wrap(client.user, code, next) },
            active.device,
          )
        } finally {
          next.fill(0)
        }
        lock()
        await load()
        return
      }
      await client.call(
        '/v1/accounts/recovery',
        'POST',
        { version: account.version, recoveryBox: await wrap(client.user, code, active.secrets) },
        active.device,
      )
      setCode('')
      setInput('')
      await load()
      return
    }
    const secrets = account
      ? await unlock(client.user, input, account.recoveryBox)
      : await createSecrets()
    if (!secrets) throw Error('BAD_KEY')
    const device = await enroll(client, secrets, input.trim(), account)
    setCode('')
    setInput('')
    await load()
    list(
      (await client.call<{ items: DeviceInfo[] }>('/v1/devices', 'GET', undefined, device)).items,
    )
    setActive({ client, device, secrets })
  }
  return (
    <main className="personal narrow">
      <div className="tools">
        <button
          onClick={() => {
            lock()
            back()
          }}
        >
          Back to device
        </button>
        {client && (
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                await navigator.locks.request('hulog-sync', async () => {
                  if (
                    (await safeExit(client.user, async (file) => {
                      if (
                        !window.confirm(
                          'An upload is pending. Cancel to sync first, or export the encrypted queue for manual recovery.',
                        )
                      )
                        return false
                      download(file.data, 'hulog-pending.txt')
                      window.prompt('Store this separate recovery key securely.', file.key)
                      return window.confirm(
                        'Have you saved the file and key? Signing out removes this device’s account copy.',
                      )
                    })) !== 'LOCKED'
                  )
                    return
                  lock()
                  const { error } = await auth!.auth.signOut({ scope: 'local' })
                  if (error) throw error
                })
                setSent(false)
              })
            }
          >
            Sign out
          </button>
        )}
      </div>
      <h1>
        {code
          ? 'Save your recovery key'
          : active
            ? 'Your account'
            : client
              ? 'Savings locked'
              : 'Sign in to Hulog'}
      </h1>
      {error && <p role="alert">{error}</p>}
      {active && !code ? (
        <>
          <button onClick={lock}>Lock now</button>
          <Migration active={active} {...source} />
          <Spaces active={active} />
          <h2>Trusted devices</h2>
          {devices.map((d) => (
            <div className="tools" key={d.id}>
              <span>
                {d.id === active.device.id ? 'This device' : d.id.slice(0, 8)} ·{' '}
                {new Date(d.last_seen).toLocaleDateString()}
              </span>
              {d.revoked_at
                ? 'Revoked'
                : d.id !== active.device.id && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          if (
                            !window.confirm(
                              'Save and confirm a replacement recovery key to revoke this device. Other devices will need the new key.',
                            )
                          )
                            return
                          setRevoking(d.id)
                          setCode(await createCode())
                        })
                      }
                    >
                      Revoke
                    </button>
                  )}
            </div>
          ))}
          <button disabled={busy} onClick={() => run(async () => setCode(await createCode()))}>
            Replace recovery key
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void run(submit)
          }}
        >
          {!client ? (
            <>
              <p>Signing in leaves your device records here until you choose to import them.</p>
              <label>
                Email
                <input
                  type="email"
                  required
                  readOnly={sent}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {sent && (
                <>
                  <label>
                    Email code
                    <input
                      required
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setSent(false)
                      setOtp('')
                    }}
                  >
                    Change email or resend
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              {code ? (
                <>
                  <p>
                    Keep this key offline. Email access alone cannot restore your savings. Losing
                    the key and all unlocked devices may permanently lock your records.
                  </p>
                  <code className="localNote">{code}</code>
                </>
              ) : (
                <p>
                  Use your recovery key to authorize this device. Your email code cannot unlock
                  savings.
                </p>
              )}
              {(code || account) && (
                <label>
                  {code ? 'Enter the saved key to confirm' : 'Recovery key'}
                  <input
                    type="password"
                    autoComplete="off"
                    required
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                  />
                </label>
              )}
            </>
          )}
          <button className="primary" disabled={busy}>
            {busy
              ? 'Please wait…'
              : client
                ? code
                  ? 'Confirm key'
                  : account
                    ? 'Unlock'
                    : 'Retry'
                : sent
                  ? 'Verify code'
                  : 'Send email code'}
          </button>
          {!client && process.env.NEXT_PUBLIC_GOOGLE_AUTH === 'true' && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const { error } = await auth!.auth.signInWithOAuth({
                    provider: 'google',
                    options: { redirectTo: location.origin + '/' },
                  })
                  if (error) throw error
                })
              }
            >
              Continue with Google
            </button>
          )}
        </form>
      )}
    </main>
  )
}
