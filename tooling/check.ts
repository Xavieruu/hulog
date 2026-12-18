import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export async function check(scope: string): Promise<number> {
  const compiler = fileURLToPath(import.meta.resolve('typescript/bin/tsc'))
  const child = spawn(process.execPath, [compiler, '--project', scope, '--noEmit'], {
    stdio: 'inherit',
  })
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', code => resolve(code === 0 ? 0 : 1))
  })
}

if (import.meta.main) process.exitCode = await check(process.argv[2] ?? '.')
