import type { Result } from '../../../contracts/models'

export type Minor = number

// Split the digits before converting so binary rounding never changes centavos.
export function parseMinor(text: string): Result<Minor> {
  const match = /^([0-9]{1,9})(?:\.([0-9]{1,2}))?$/.exec(text)
  if (match) {
    const value = Number(match[1] + (match[2] ?? '').padEnd(2, '0'))
    if (value > 0) return { ok: true, value }
  }
  return { ok: false, error: 'INVALID_INTEGER' }
}

export function isLarge(value: Minor): boolean {
  return value >= 10_000_000
}

export function formatMinor(value: Minor): string {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Invalid balance')
  const digits = String(value).padStart(3, '0')
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const fraction = digits.slice(-2)
  return '₱' + whole + (fraction === '00' ? '' : '.' + fraction)
}

export function sumMinor(deltas: Iterable<Minor>): Minor {
  let total = 0n
  for (const delta of deltas) {
    if (!Number.isSafeInteger(delta)) throw new RangeError('Invalid centavos')
    total += BigInt(delta)
    if (total < 0n || total > BigInt(Number.MAX_SAFE_INTEGER))
      throw new RangeError('Balance out of range')
  }
  return Number(total)
}
