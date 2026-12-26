import sodium from 'libsodium-wrappers'
import { decode, encode, type Client, type Device } from './deviceKeys'
export type Recipient = {
  user: string
  member: string
  device: string
  signingPublic: string
  boxPublic: string
  rootPublic: string
  certificate: string
}
export function rotationBatch(space: string, epoch: number, targets: Recipient[], device: Device) {
  const key = sodium.randombytes_buf(32)
  const signer = sodium.crypto_sign_seed_keypair(decode(device.seed))
  try {
    if (
      !targets.some((t) => t.device === device.id && t.signingPublic === encode(signer.publicKey))
    )
      throw Error('Missing owner')
    return targets.map((t) => {
      const cert = JSON.stringify([
        'hulog-device-v1',
        t.user,
        t.device,
        t.signingPublic,
        t.boxPublic,
      ])
      if (!sodium.crypto_sign_verify_detached(decode(t.certificate), cert, decode(t.rootPublic)))
        throw Error('Uncertified device')
      const box = encode(sodium.crypto_box_seal(key, decode(t.boxPublic)))
      const data = JSON.stringify(['hulog-rotation-v1', space, epoch, t.member, t.device, box])
      return {
        device: t.device,
        box,
        signature: encode(sodium.crypto_sign_detached(data, signer.privateKey)),
      }
    })
  } finally {
    sodium.memzero(key)
    sodium.memzero(signer.privateKey)
  }
}
export async function rotate(client: Client, device: Device, space: string, alive: () => boolean) {
  const url = '/v1/spaces/' + space + '/rotation'
  const { epoch, items } = await client.call<{ epoch: number; items: Recipient[] }>(
    url,
    'GET',
    undefined,
    device,
  )
  if (!alive()) return
  await client.call(
    url,
    'POST',
    { epoch, items: rotationBatch(space, epoch, items, device) },
    device,
  )
}
