import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '*.e2e.ts',
  use: {
    baseURL: 'http://localhost:4173/network-map/',
    // Tests start as someone who has seen the guide and every explanation; tests/e2e/guide.e2e.ts starts fresh.
    storageState: { cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'network-map-guide', value: JSON.stringify({ skipped: true, steps: [], terms: ['strong', 'weak', 'dormant', 'secondDegree', 'bridge', 'referral'] }) }] }] },
  },
  webServer: { command: 'npm run build && npm run preview', url: 'http://localhost:4173/network-map/', reuseExistingServer: false },
  projects: [
    { name: 'mac', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'iphone', use: devices['iPhone 15'] },
    { name: 'ipad', use: devices['iPad (gen 7)'] },
  ],
})
