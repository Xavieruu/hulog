import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  testMatch: 'web.spec.ts',
  workers: 1,
  timeout: 600000,
  use: {
    baseURL: 'http://127.0.0.1:3198',
    channel: process.env.HULOG_BROWSER ?? 'chrome',
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  },
  webServer: {
    command: 'corepack pnpm --dir apps/web exec next start --hostname 127.0.0.1 --port 3198',
    url: 'http://127.0.0.1:3198',
    reuseExistingServer: false,
    timeout: 90000,
  },
})
