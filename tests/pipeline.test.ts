import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { check } from '../tooling/check'

async function run(name: string) {
  const project = await mkdtemp(join(tmpdir(), name + '-'))
  const source = join(project, 'fixture.ts')
  try {
    await writeFile(
      join(project, 'tsconfig.json'),
      '{"compilerOptions":{"strict":true,"types":[]}}',
    )
    await writeFile(source, 'const amount: number = "wrong"')
    const failed = await check(project)
    await writeFile(source, 'const amount: number = 1')
    return [failed, await check(project)]
  } finally {
    await rm(project, { recursive: true, force: true })
  }
}

test('pipeline', async () => {
  expect(await run('pipeline')).toEqual([1, 0])
}, 30000)
