// Compare membership IDs, since rejoining never authorizes a previous draft.
export async function deliverShared(
  draft: { member: string; sealed: string },
  active: string | undefined,
  send: () => Promise<void>,
  reject: (sealed: string) => Promise<void>,
) {
  if (active !== draft.member) {
    await reject(draft.sealed)
    return 'REJECTED'
  }
  await send()
  return 'POSTED'
}
