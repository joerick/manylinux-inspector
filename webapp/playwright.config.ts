import { devices, type PlaywrightTestConfig } from '@playwright/test'

const ci = !!process.env.CI
const port = ci ? 4173 : 5173
const config: PlaywrightTestConfig = {
  testDir: './e2e',
  forbidOnly: ci,
  workers: 2,
  reporter: ci ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
    launchOptions: { timeout: 15_000 },
  },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
  webServer: {
    command: ci ? 'vite preview --strictPort' : 'vite dev --strictPort',
    port,
    reuseExistingServer: !ci,
  },
}

export default config
