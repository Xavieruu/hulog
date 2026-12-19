import { expect, test } from 'vitest'
import sodium from 'libsodium-wrappers'
import { rotationBatch } from '../apps/web/src/rotation'
import { encode, decode } from '../apps/web/src/deviceKeys'
test('only certified recipients receive a fresh, common shared key', async () => {
  await sodium.ready
  function recipient(id: string) {
    const root = sodium.crypto_sign_keypair(),
      seed = sodium.randombytes_buf(32)
    const signingPublic = encode(sodium.crypto_sign_seed_keypair(seed).publicKey)
    const box = sodium.crypto_box_keypair(),
      boxPublic = encode(box.publicKey)
    const certificate = encode(
      sodium.crypto_sign_detached(
        JSON.stringify(['hulog-device-v1', id, id, signingPublic, boxPublic]),
        root.privateKey,
      ),
    )
    return {
      device: { id, seed: encode(seed), box: '' },
      target: {
        user: id,
        device: id,
        member: id,
        rootPublic: encode(root.publicKey),
        certificate,
        boxPublic,
        signingPublic,
      },
      open: (value: string) =>
        sodium.crypto_box_seal_open(decode(value), box.publicKey, box.privateKey),
    }
  }
  const a = recipient('owner'),
    b = recipient('member'),
    former = recipient('removed')
  const batch = () => rotationBatch('space', 2, [a.target, b.target], a.device)
  const grants = batch()
  expect(a.open(grants[0]!.box)).toEqual(b.open(grants[1]!.box))
  expect(a.open(grants[0]!.box)).not.toEqual(a.open(batch()[0]!.box))
  expect(() => former.open(grants[0]!.box)).toThrow()
  expect(() =>
    rotationBatch(
      'space',
      2,
      [a.target, { ...b.target, boxPublic: former.target.boxPublic }],
      a.device,
    ),
  ).toThrow()
})
