import sodium from 'libsodium-wrappers'
type Purpose = 'guest' | 'pending'
type Archive = { key: string; data: string }
const label = (purpose: Purpose) => 'hulog-backup-v1:' + purpose
export async function backup(purpose: Purpose, value: unknown): Promise<Archive> {
  await sodium.ready
  const key = sodium.randombytes_buf(32),
    nonce = sodium.randombytes_buf(24)
  try {
    const cipher = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
      JSON.stringify(value),
      label(purpose),
      null,
      nonce,
      key,
    )
    return {
      key: sodium.to_base64(key),
      data: sodium.to_base64(new Uint8Array([...nonce, ...cipher])),
    }
  } finally {
    sodium.memzero(key)
  }
}
export async function unpack(purpose: Purpose, file: Archive) {
  await sodium.ready
  const bytes = sodium.from_base64(file.data.trim()),
    key = sodium.from_base64(file.key.trim())
  try {
    return JSON.parse(
      sodium.to_string(
        sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
          null,
          bytes.slice(24),
          label(purpose),
          bytes.slice(0, 24),
          key,
        ),
      ),
    )
  } finally {
    sodium.memzero(key)
  }
}
type Current<T> = {
  account: string
  space: string
  digest: string
  hidden: string[]
  grants: string[]
  suffix: T[]
  total: string
}
// Only live policy can grant access. Stage both prefix and suffix before publishing a view.
export async function restore<T, J extends { id: string }>(
  ctx: {
    account: string
    space: string
    live: () => Promise<Current<T>>
    verifyAndReplay: (rows: T[]) => Promise<{ jars: J[]; total: string }>
  },
  archive: string,
) {
  const live = await ctx.live()
  if (live.account !== ctx.account || live.space !== ctx.space) throw Error('ACCESS')
  await sodium.ready
  if (
    sodium.to_base64(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(archive))),
    ) !== live.digest
  )
    throw Error('BAD_DIGEST')
  const rows = JSON.parse(archive)
  if (!Array.isArray(rows)) throw Error('BAD_ARCHIVE')
  const staged = await ctx.verifyAndReplay([...rows, ...live.suffix])
  if (staged.total !== live.total) throw Error('BAD_TOTAL')
  return { jars: staged.jars.filter((j) => !live.hidden.includes(j.id)), grants: live.grants }
}
