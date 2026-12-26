import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { build } from 'esbuild'
import { randomBytes } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { laboratory } from './journey'
import type { mount } from './browserJourney'

const execute = promisify(execFile)
const android = process.env.HULOG_ANDROID_ID
const sdk = process.env.FLUTTER_ROOT
async function mobile(step: string, dir: string, fixture: Record<string, string>) {
  if (!sdk) throw Error('Set FLUTTER_ROOT to the Flutter SDK directory')
  const config = join(dir, 'fixture.json')
  await writeFile(config, JSON.stringify({ ...fixture, STEP: step, LAB_DIR: dir }), { mode: 0o600 })
  const bin = join(sdk, 'bin', 'cache')
  const target = android
    ? ['-d', android, 'integration_test/journey_test.dart']
    : ['test/host_journey.dart']
  try {
    await execute(
      join(bin, 'dart-sdk', 'bin', process.platform === 'win32' ? 'dart.exe' : 'dart'),
      [
        join(bin, 'flutter_tools.snapshot'),
        'test',
        '--no-pub',
        '--reporter',
        'expanded',
        '--dart-define-from-file=' + config,
        ...target,
      ],
      {
        cwd: 'apps/mobile',
        timeout: 240000,
        env: { ...process.env, HULOG_JOURNEY: 'true' },
      },
    )
  } catch (error) {
    const out = error as { stdout?: string; stderr?: string }
    const reason = [out.stdout, out.stderr]
      .join('\n')
      .split('\n')
      .filter((l) => !/dart-define|LAB_|SESSION/.test(l))
      .slice(0, 14)
      .join(' ')
      .replace(/[a-zA-Z0-9_-]{24,}/g, '[redacted]')
      .slice(0, 900)
    throw Error('Flutter ' + step + ' failed. ' + (reason || 'Check Flutter configuration'))
  }
}
async function enter(page: Page, name: string | RegExp) {
  const button = page.getByRole('button', { name, exact: true }).first()
  await expect(button).toBeEnabled()
  await button.focus()
  await page.keyboard.press('Enter')
}

test('offline browser and Flutter exchange exactly one deposit each', async ({
  page,
  context,
  baseURL,
  browser,
}) => {
  const lab = await laboratory(baseURL)
  const dir = await mkdtemp(join(tmpdir(), 'hulog-synthetic-'))
  const port = 'tcp:' + new URL(lab.api).port
  const adb = process.env.HULOG_ADB ?? 'adb'
  let reversed = false
  const times: Record<string, number> = {}
  try {
    const owner = await lab.connect(true)
    const fixture = {
      RUN_ID: randomBytes(16).toString('hex'),
      LAB_DB_KEY: randomBytes(32).toString('hex'),
    }
    await mobile('save', dir, fixture)
    if (android) {
      await execute(adb, ['-s', android, 'reverse', '--no-rebind', port, port])
      reversed = true
    }
    const online = {
      ...fixture,
      LAB_API: lab.api,
      LAB_USER: lab.uid,
      LAB_SESSION: await lab.token(),
      LAB_CODE: lab.code,
    }
    await mobile('upload', dir, online)
    await page.goto('/')
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 })
    const manifest = await page.request.get('/manifest.webmanifest')
    expect(await manifest.json()).toMatchObject({ start_url: '/', display: 'standalone' })
    await context.setOffline(true)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await enter(page, 'Get started')
    await page.getByLabel('Nickname').fill('Synthetic')
    await enter(page, 'Continue')
    await enter(page, 'Travel')
    await enter(page, 'Create jar')
    await enter(page, 'Maghulog')
    await enter(page, '₱500')
    const start = performance.now()
    await enter(page, /^Confirm .*500/)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    times.browserConfirmMs = Math.round(performance.now() - start)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Hi, Synthetic')).toBeVisible()
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
          .toBe(true)
      }
    }
    const violations = (
      await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    ).violations
    expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
    await context.setOffline(false)
    // Bundle the production React merge panel only inside this clean browser context.
    const bundle = await build({
      entryPoints: ['tests/browserJourney.tsx'],
      write: false,
      bundle: true,
      jsx: 'automatic',
      globalName: 'labUI',
      define: { 'process.env.NODE_ENV': '"production"' },
    })
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const peer = performance.now()
    await page.evaluate(
      (f) => (window as unknown as { labUI: { mount: typeof mount } }).labUI.mount(f),
      { uid: lab.uid, api: lab.api, token: await lab.token(), code: lab.code },
    )
    await expect(page.locator('summary').filter({ hasText: /Android fixture.*500/ })).toHaveCount(1)
    times.browserRecoveryMs = Math.round(performance.now() - peer)
    await enter(page, 'Confirm merge')
    await expect(page.getByText('Guest copy verified')).toBeVisible()
    await enter(page, 'Sync now')
    await expect(page.locator('summary').filter({ hasText: /Travel.*500/ })).toHaveCount(1)
    await mobile('receive', dir, online)
    expect(await lab.revoke(owner)).toEqual({ staleSession: 401, revoked: 403 })
    console.log(
      JSON.stringify({
        environment: 'local',
        platform: android ? 'android-debug' : 'flutter-host',
        browser: browser.version(),
        ...times,
      }),
    )
  } finally {
    await lab.close()
    await rm(dir, { recursive: true, force: true })
    if (reversed && android) await execute(adb, ['-s', android, 'reverse', '--remove', port])
  }
})
