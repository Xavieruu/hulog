import { parseMinor } from '../../../packages/core/src/money'

export const templates = ['Emergency fund', 'Travel', 'Gadget', 'Wedding', 'Christmas', 'Custom']
export const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
export type PersonalJar = ReturnType<typeof makeJar>
export type Guest = {
  archived?: boolean
  settings?: Record<string, { goal: number; deadline: string; archived: boolean }>
  nickname: string
  space: 'Personal'
  currency: 'PHP'
  jars: PersonalJar[]
  revision: number
  presets: number[]
}

export function newProfile(nickname: string): Guest {
  return {
    nickname: nickname.trim(),
    space: 'Personal',
    currency: 'PHP',
    jars: [],
    revision: 0,
    presets: [2000, 5000, 10000, 20000, 50000, 100000],
  }
}

function amount(text: string) {
  if (!text) return 0
  const result = parseMinor(text)
  if (!result.ok) throw new Error('Enter ₱0.01 to ₱999,999,999.99 or leave the amount blank.')
  return result.value
}

export function makeJar(
  name: string,
  goal: string,
  opening: string,
  opened: string,
  deadline: string,
) {
  if (!name.trim()) throw new Error('Give your jar a name.')
  if (!opened || opened > today()) throw new Error('Choose an opening date up to today.')
  if (deadline && deadline < opened)
    throw new Error('Choose a deadline on or after the opening date.')
  return {
    id: crypto.randomUUID(),
    name: name.trim(),
    goal: amount(goal),
    opening: /^0(\.00?)?$/.test(opening) ? 0 : amount(opening),
    opened,
    deadline,
  }
}
