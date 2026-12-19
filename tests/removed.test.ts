import { test, expect } from 'vitest'
import { deliverShared } from '../packages/core/src/rotation'
test('removed', async () => {
  const saved: string[] = []
  let posts = 0
  const result = await deliverShared(
    { member: 'old', sealed: 'private' },
    'new',
    async () => {
      posts++
    },
    async (draft) => {
      saved.push(draft)
    },
  )
  expect([result, saved[0] === 'private', posts]).toEqual(['REJECTED', true, 0])
})
