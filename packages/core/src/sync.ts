type Box = { event: string; baseHead: string; signature: string; ciphertext: string }
type Row<B> = { seq: string; box: B }
export type Snapshot<B = Box, R = Row<B>> = { rows: R[]; pending: B | null }
type Delivery<B, R> = {
  save: (s: Snapshot<B, R>) => Promise<void>
  send: (box: B) => Promise<{ seq: string; event: string } | null>
  pull: (after: number) => Promise<{ items: R[]; head: string }>
  verify: (row: R) => Promise<boolean>
}

// The durable cursor is the length of the verified, contiguous ciphertext log.
// A null receipt means a definite conflict. Transport errors leave pending intact.
export async function flush<B extends Box, R extends Row<B>>(
  ctx: Delivery<B, R>,
  disk: Snapshot<B, R>,
  next?: B,
) {
  const rows: R[] = [],
    seen = new Set<string>()
  async function append(row: R) {
    if (
      row.seq !== String(rows.length + 1) ||
      row.box.baseHead !== String(rows.length) ||
      seen.has(row.box.event) ||
      !(await ctx.verify(row))
    )
      throw Error('Invalid history')
    seen.add(row.box.event)
    rows.push(row)
  }
  for (const row of disk.rows) await append(row)
  const pending = disk.pending ?? next ?? null
  if (
    pending &&
    (pending.baseHead !== String(rows.length) || seen.has(pending.event) || (disk.pending && next))
  )
    throw Error('Stale draft')
  if (next) await ctx.save({ rows: [...rows], pending })
  const receipt = pending ? await ctx.send(pending) : null
  let head = rows.length
  do {
    const page = await ctx.pull(rows.length)
    const end = Number(page.head)
    if (
      !Number.isSafeInteger(end) ||
      end < head ||
      end < rows.length + page.items.length ||
      (!page.items.length && end > rows.length)
    )
      throw Error('Invalid cursor')
    head = end
    for (const row of page.items) await append(row)
  } while (rows.length < head)
  if (pending) {
    const row = rows[Number(pending.baseHead)]
    if (!receipt) {
      if (row && !seen.has(pending.event)) await ctx.save({ rows, pending: null })
      throw Error('Review changes before retrying')
    }
    if (
      !row ||
      row.seq !== receipt.seq ||
      receipt.event !== pending.event ||
      row.box.event !== pending.event ||
      row.box.signature !== pending.signature ||
      row.box.ciphertext !== pending.ciphertext
    )
      throw Error('Receipt mismatch')
  }
  const result = { rows, pending: null }
  await ctx.save(result)
  return result
}
